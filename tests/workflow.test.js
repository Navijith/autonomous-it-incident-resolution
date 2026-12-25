'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { OrchestratorAgent } = require('../agents');
const { STATES, canTransition, assertTransition } = require('../lib/stateMachine');
const { makeSeed } = require('../lib/store');

function makeIncident(overrides = {}) {
  return {
    id: 'INC-WORKFLOW-TEST',
    title: 'checkout-api elevated HTTP 5xx errors in production',
    service: 'checkout-api',
    environment: 'Production',
    region: 'us-east-1',
    host: 'app-server-01',
    severity: 'SEV-1',
    status: STATES.NEW,
    ownerTeam: 'Checkout SRE Team',
    impact: 'Elevated 503 response rates during peak traffic.',
    alerts: [
      { source: 'Prometheus', name: 'CPUUtilizationHigh', value: '96.2%', time: '21:04:12' }
    ],
    logs: [
      '21:04:12 ERROR [system] CPU utilization reached 96.2% on node app-server-01',
      '21:04:28 WARN  [invoice-worker-3] Infinite retry loop detected on invoice payload'
    ],
    metrics: [
      { name: 'CPU Utilization', observed: '96.2%', threshold: '< 75.0%', time: '21:04:12', status: 'BREACH' }
    ],
    timeline: [],
    notes: [],
    analysis: null,
    approval: null,
    execution: null,
    validation: null,
    audit: [],
    ...overrides
  };
}

describe('State Machine & Enterprise Governance Tests', () => {

  test('1. Explicit state transition validation rules', () => {
    assert.equal(canTransition(STATES.NEW, STATES.INVESTIGATING), true);
    assert.equal(canTransition(STATES.NEW, STATES.ACKNOWLEDGED), true);
    assert.equal(canTransition(STATES.NEW, STATES.RESOLVED), false);
    assert.equal(canTransition(STATES.AWAITING_APPROVAL, STATES.MITIGATING), true);
    assert.equal(canTransition(STATES.AWAITING_APPROVAL, STATES.RESOLVED), false);
    assert.equal(canTransition(STATES.CLOSED, STATES.INVESTIGATING), false);

    assert.throws(() => {
      assertTransition(STATES.NEW, STATES.RESOLVED);
    }, /Invalid state transition/);
  });

  test('2. Production high-impact action remains blocked before human approval', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);

    assert.equal(incident.status, STATES.AWAITING_APPROVAL);
    assert.equal(incident.analysis.risk, 'HIGH_IMPACT');
    assert.equal(incident.execution, null);
    assert.equal(incident.validation, null);
    assert.ok(incident.timeline.some(t => t.type === 'APPROVAL_REQUIRED'));
  });

  test('3. Unauthorized role cannot approve high-impact action (throws 403)', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);
    assert.equal(incident.status, STATES.AWAITING_APPROVAL);

    // L1 Analyst attempting to approve production restart must fail with 403
    assert.throws(() => {
      orchestrator.approve(incident, store, {
        by: 'Junior Analyst',
        role: 'L1 Operations Analyst',
        note: 'Attempting unauthorized approval'
      });
    }, (err) => err.statusCode === 403);

    // Verify status remained Awaiting approval
    assert.equal(incident.status, STATES.AWAITING_APPROVAL);
    assert.equal(incident.execution, null);
  });

  test('4. Authorized Incident Commander approval executes simulated action and validates', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);
    orchestrator.approve(incident, store, {
      by: 'Sarah Chen',
      role: 'Incident Commander',
      note: 'Authorized after reviewing runbook preconditions.'
    });

    assert.equal(incident.status, STATES.RESOLVED);
    assert.equal(incident.approval.approved, true);
    assert.equal(incident.approval.role, 'Incident Commander');
    assert.equal(incident.execution.mode, 'SIMULATED');
    assert.equal(incident.validation.passed, true);
    assert.ok(incident.timeline.some(t => t.type === 'APPROVAL_GRANTED'));
  });

  test('5. Duplicate approval is strictly rejected (idempotency 409)', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);
    orchestrator.approve(incident, store, { by: 'Commander A', role: 'Incident Commander' });

    assert.throws(() => {
      orchestrator.approve(incident, store, { by: 'Commander B', role: 'Incident Commander' });
    }, (err) => err.statusCode === 409);
  });

  test('6. Operator rejection escalates without executing action', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);
    orchestrator.reject(incident, store, {
      by: 'Commander A',
      role: 'Incident Commander',
      note: 'Too close to critical batch window; hold for manual inspection.'
    });

    assert.equal(incident.status, STATES.ESCALATED);
    assert.equal(incident.approval.approved, false);
    assert.equal(incident.execution, null);
    assert.equal(incident.validation, null);

    const deniedAudit = incident.audit.find(a => a.action === 'HUMAN_APPROVAL_DENIED');
    assert.ok(deniedAudit);
    assert.ok(incident.timeline.some(t => t.type === 'APPROVAL_DENIED'));
  });

  test('7. Incident cannot be marked Resolved without successful validation', () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident({
      status: STATES.MITIGATING,
      analysis: { action: 'Test Action', risk: 'LOW_RISK' }
    });
    const store = { incidents: [incident], audit: [] };

    // Mock failing validation
    orchestrator.validationAgent.validate = () => ({
      agent: 'Validation Agent',
      checkedAt: new Date().toISOString(),
      passed: false,
      checks: [{ name: 'Service Probe', target: '200', before: '503', after: '503', result: 'FAIL' }],
      summary: 'Service probe failed.'
    });

    orchestrator._executeAndValidate(incident, store, false, 'Policy Engine');
    assert.notEqual(incident.status, STATES.RESOLVED);
    assert.equal(incident.status, STATES.VALIDATION_FAILED);
  });

  test('8. Rollback restores simulated before-snapshot and logs audit event', () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident({
      status: STATES.RESOLVED,
      execution: {
        mode: 'SIMULATED',
        action: 'Restart container',
        beforeSnapshot: [{ name: 'CPU', observed: '96.2%' }]
      },
      validation: { passed: true }
    });
    const store = { incidents: [incident], audit: [] };

    // Cannot rollback while validation is passing
    assert.throws(() => {
      orchestrator.rollback(incident, store);
    }, (err) => err.statusCode === 409);

    // Simulate validation failure
    orchestrator.simulateValidationFailure(incident, store);
    assert.equal(incident.status, STATES.VALIDATION_FAILED);

    // Now trigger rollback
    orchestrator.rollback(incident, store, { actor: 'Platform Administrator' });
    assert.equal(incident.status, STATES.ESCALATED);
    assert.equal(incident.execution.rollback.result, 'SIMULATED_ROLLBACK');
    assert.ok(incident.execution.rollback.restoredState.length > 0);
  });

  test('9. Operator notes and timeline entries persist', () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    const note = orchestrator.addNote(incident, store, {
      author: 'Operator John',
      role: 'L1 Operations Analyst',
      text: 'Bridge opened on conference line. Notified database team.'
    });

    assert.equal(note.author, 'Operator John');
    assert.equal(incident.notes.length, 1);
    assert.equal(incident.timeline[0].type, 'OPERATOR_NOTE_ADDED');
  });

  test('10. Shift Handover and Post-Incident Review (PIR) reports generate accurately', async () => {
    const orchestrator = new OrchestratorAgent();
    const incident = makeIncident();
    const store = { incidents: [incident], audit: [] };

    await orchestrator.analyze(incident, store);
    orchestrator.approve(incident, store, { role: 'Incident Commander' });

    // Handover summary
    const handover = orchestrator.generateHandover(incident);
    assert.equal(handover.incidentId, 'INC-WORKFLOW-TEST');
    assert.equal(handover.status, STATES.RESOLVED);
    assert.ok(handover.actionsTaken.toLowerCase().includes('restart'));

    // Post-Incident Review
    const pir = orchestrator.generatePIR(incident);
    assert.equal(pir.incidentId, 'INC-WORKFLOW-TEST');
    assert.ok(pir.rootCauseSummary.hypothesis);
    assert.equal(pir.remediationExecuted.approver, 'Demo Operator (Incident Commander)');
    assert.ok(pir.actionItems.length >= 2);
  });
});
