'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const {
  AlertCorrelationAgent,
  LogAnalysisAgent,
  KnowledgeRetrievalAgent,
  RootCauseAnalysisAgent,
  RemediationPlanningAgent,
  PolicyGateAgent,
  ExecutionAgent,
  ValidationAgent,
  OrchestratorAgent
} = require('../agents');

const sampleIncident = {
  id: 'INC-TEST-01',
  title: 'orders-db connection pool exhausted',
  service: 'orders-db',
  environment: 'Production',
  host: 'db-primary-01',
  severity: 'SEV-2',
  status: 'New',
  description: 'Application requests are waiting for database connections.',
  alerts: [
    { source: 'Postgres Exporter', name: 'DBConnectionPoolSaturated', value: '200 / 200', time: '20:51:08' },
    { source: 'Datadog APM', name: 'DBConnectionWaitTimeHigh', value: '8.2 seconds', time: '20:51:21' }
  ],
  logs: [
    '20:50:58 WARN connection pool utilization 100%',
    '20:51:08 ERROR acquire connection timed out after 8000ms',
    '20:51:15 INFO 37 idle sessions exceed approved idle threshold'
  ],
  analysis: null,
  approval: null,
  execution: null,
  validation: null,
  audit: []
};

describe('Specialist Agents Unit Tests', () => {

  test('01. Alert Correlation Agent groups alerts into unified context', () => {
    const agent = new AlertCorrelationAgent();
    const result = agent.correlate(sampleIncident);

    assert.equal(result.name, 'Alert Correlation Agent');
    assert.equal(result.correlatedAlertCount, 2);
    assert.ok(result.sources.includes('Postgres Exporter'));
    assert.ok(result.sources.includes('Datadog APM'));
    assert.match(result.result, /Grouped 2 incoming alerts/);
  });

  test('02. Log Analysis Agent isolates error and warning signals', () => {
    const agent = new LogAnalysisAgent();
    const result = agent.analyze(sampleIncident);

    assert.equal(result.name, 'Log Analysis Agent');
    assert.equal(result.totalLogCount, 3);
    assert.equal(result.errorCount, 1);
    assert.equal(result.warnCount, 1);
    assert.equal(result.evidence.length, 3);
    assert.equal(result.evidence[1].level, 'ERROR');
  });

  test('03. Knowledge Retrieval Agent retrieves grounded runbook from catalog', () => {
    const agent = new KnowledgeRetrievalAgent();
    const result = agent.retrieve(sampleIncident);

    assert.equal(result.name, 'Knowledge Retrieval Agent');
    assert.ok(result.runbook);
    assert.equal(result.runbook.id, 'RB-DB-02');
    assert.ok(result.runbook.steps.length > 0);
    assert.match(result.result, /RB-DB-02/);
  });

  test('03b. Knowledge Retrieval Agent handles unmatched incident gracefully', () => {
    const agent = new KnowledgeRetrievalAgent();
    const oddIncident = { title: 'Unknown cosmic ray disturbance', description: 'Alien signal', logs: [], alerts: [] };
    const result = agent.retrieve(oddIncident);

    assert.equal(result.runbook, null);
    assert.equal(result.score, 0);
    assert.match(result.result, /No matching approved runbook/);
  });

  test('04. Root Cause Analysis Agent generates evidence-backed hypothesis', async () => {
    const logAgent = new LogAnalysisAgent();
    const knowledgeAgent = new KnowledgeRetrievalAgent();
    const rootAgent = new RootCauseAnalysisAgent();

    const logRes = logAgent.analyze(sampleIncident);
    const knowRes = knowledgeAgent.retrieve(sampleIncident);
    const result = await rootAgent.analyze(sampleIncident, logRes, knowRes);

    assert.equal(result.name, 'Root Cause Analysis Agent');
    assert.ok(result.hypothesis.length > 10);
    assert.ok(result.confidenceScore > 0.8);
    assert.ok(Array.isArray(result.evidenceFor));
    assert.ok(result.evidenceFor.length > 0);
    assert.equal(result.generatedBy, 'deterministic-rules');
  });

  test('05. Remediation Planning Agent creates bounded action plan', () => {
    const knowledgeAgent = new KnowledgeRetrievalAgent();
    const knowRes = knowledgeAgent.retrieve(sampleIncident);
    const planner = new RemediationPlanningAgent();

    const plan = planner.plan(sampleIncident, {}, knowRes);
    assert.equal(plan.name, 'Remediation Planning Agent');
    assert.ok(plan.action.includes('Terminate verified') || plan.action.includes('idle'));
    assert.ok(plan.expected.includes('Pool utilization') || plan.expected.includes('utilization'));
    assert.ok(plan.scope.includes('Bounded') || plan.scope.includes('Terminates'));
  });

  test('06. Policy Agent classifies risk and enforces human approval gate', () => {
    const policy = new PolicyGateAgent();

    // High risk action: worker restart in production
    const highRiskPlan = { action: 'Perform graceful restart of saturated invoice-worker process' };
    const highRes = policy.evaluate(highRiskPlan, { environment: 'Production' });
    assert.ok(highRes.risk === 'HIGH' || highRes.risk === 'HIGH_IMPACT');
    assert.equal(highRes.policy, 'HUMAN_APPROVAL_REQUIRED');
    assert.equal(highRes.humanApprovalRequired, true);

    // Low risk action in staging
    const lowRiskPlan = { action: 'Prune expired temporary files from allowlisted /var/tmp/cache directory' };
    const lowRes = policy.evaluate(lowRiskPlan, { environment: 'Staging' });
    assert.ok(lowRes.risk === 'LOW' || lowRes.risk === 'LOW_RISK');
    assert.equal(lowRes.policy, 'AUTO_EXECUTION_ALLOWED');
    assert.equal(lowRes.humanApprovalRequired, false);
  });

  test('07. Execution Agent records SIMULATED result and prevents unapproved high-risk execution', () => {
    const execAgent = new ExecutionAgent();
    const incident = JSON.parse(JSON.stringify(sampleIncident));
    incident.analysis = { action: 'Restart worker', risk: 'HIGH_IMPACT' };

    // Attempting unapproved execution must throw 403
    assert.throws(() => execAgent.execute(incident, false), /High-impact action requires verified human approval/);

    // Approved execution succeeds with SIMULATED tag
    const record = execAgent.execute(incident, true, 'Incident Commander');
    assert.equal(record.mode, 'SIMULATED');
    assert.equal(record.result, 'SUCCESS');
    assert.match(record.detail, /no host, database, or external environment was altered/i);
  });

  test('08. Validation Agent evaluates recovery checks and supports simulated failure', () => {
    const valAgent = new ValidationAgent();
    const passResult = valAgent.validate(sampleIncident);
    assert.equal(passResult.passed, true);
    assert.ok(passResult.checks.every(c => c.result === 'PASS'));

    const failResult = valAgent.simulateFailure(sampleIncident);
    assert.equal(failResult.passed, false);
    assert.ok(failResult.checks.some(c => c.result === 'FAIL'));
  });

  test('00. Orchestrator Agent coordinates full low-risk staging workflow', async () => {
    const orchestrator = new OrchestratorAgent();
    const stagingIncident = {
      ...sampleIncident,
      id: 'INC-1003',
      environment: 'Staging',
      service: 'file-processing-worker',
      title: 'file-processing-worker filesystem /var/tmp usage above 90%',
      logs: ['WARN filesystem /var/tmp at 93% utilization', 'INFO cache files older than 24h detected in /var/tmp/cache']
    };
    const store = { incidents: [stagingIncident], audit: [] };

    await orchestrator.analyze(stagingIncident, store);

    assert.equal(stagingIncident.status, 'Resolved');
    assert.ok(stagingIncident.analysis.risk === 'LOW' || stagingIncident.analysis.risk === 'LOW_RISK');
    assert.equal(stagingIncident.execution.mode, 'SIMULATED');
    assert.equal(stagingIncident.validation.passed, true);
    assert.ok(stagingIncident.audit.length >= 7);
  });
});
