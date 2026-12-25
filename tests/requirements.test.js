'use strict';

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  KnowledgeRetrievalAgent,
  IncidentDocumentationAgent,
  OrchestratorAgent
} = require('../agents');
const { processIncomingTicket, validateTicketPayload } = require('../lib/correlation');
const { computeStoreEvaluation, runEvaluationBenchmark } = require('../lib/evaluation');
const { STATES } = require('../lib/stateMachine');
const { makeSeed } = require('../lib/store');

const PORT = 3138;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_STORE_FILE = path.join(os.tmpdir(), `opspilot-req-test-${process.pid}.json`);
let server;

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Requirements test server did not start');
}

async function request(route, method = 'GET', body) {
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json();
  return { status: response.status, data };
}

describe('Full RIO Requirements Verification Tests', () => {
  before(async () => {
    server = spawn(process.execPath, ['server.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, PORT: String(PORT), STORE_FILE: TEST_STORE_FILE },
      stdio: 'ignore'
    });
    await waitForServer();
  });

  after(() => {
    if (server && !server.killed) {
      server.kill();
    }
    try {
      if (fs.existsSync(TEST_STORE_FILE)) fs.unlinkSync(TEST_STORE_FILE);
    } catch {}
  });

  test('1. RAG grounds decisions in runbooks, historical tickets, system docs, and telemetry', () => {
    const seed = makeSeed();
    const inc = seed.incidents.find(i => i.id === 'INC-1001');
    const agent = new KnowledgeRetrievalAgent();
    const result = agent.retrieve(inc);

    assert.equal(result.runbook.id, 'RB-APP-01');
    assert.ok(result.historicalTickets.some(t => t.id === 'TKT-8841'));
    assert.ok(result.systemDocs.some(d => d.id === 'DOC-CHK-01'));
    assert.ok(result.telemetrySignals.length >= 3);

    const sourceTypes = new Set(result.citations.map(c => c.sourceType));
    assert.ok(sourceTypes.has('runbook'));
    assert.ok(sourceTypes.has('historical_ticket'));
    assert.ok(sourceTypes.has('system_doc'));
    assert.ok(sourceTypes.has('telemetry'));
  });

  test('2. Tool interfaces record toolCalls and categorized audit events', async () => {
    const seed = makeSeed();
    const inc = seed.incidents.find(i => i.id === 'INC-1003');
    const orch = new OrchestratorAgent();
    const store = { incidents: [inc], audit: [] };

    await orch.analyze(inc, store);

    assert.ok(Array.isArray(inc.toolCalls));
    assert.ok(inc.toolCalls.length >= 5);
    const toolNames = inc.toolCalls.map(t => t.tool);
    assert.ok(toolNames.includes('ticketing.syncAndLookup'));
    assert.ok(toolNames.includes('monitoring.queryTelemetry'));
    assert.ok(toolNames.includes('knowledge.searchCorpus'));
    assert.ok(toolNames.includes('automation.runSafeScript'));
    assert.ok(toolNames.includes('monitoring.verifyHealthChecks'));

    const categories = new Set(inc.audit.map(a => a.category));
    assert.ok(categories.has('tool_call'));
    assert.ok(categories.has('evidence'));
    assert.ok(categories.has('decision'));
    assert.ok(categories.has('outcome'));
  });

  test('3. Incident Documentation Agent generates auditable summary with evidence, tool calls, and outcome', async () => {
    const seed = makeSeed();
    const inc = seed.incidents.find(i => i.id === 'INC-1003');
    const orch = new OrchestratorAgent();
    const docAgent = new IncidentDocumentationAgent();
    const store = { incidents: [inc], audit: [] };

    await orch.analyze(inc, store);
    const summary = docAgent.generateSummary(inc);

    assert.equal(summary.incidentId, 'INC-1003');
    assert.ok(summary.evidence.ragCitationsCount >= 3);
    assert.ok(summary.toolCalls.length >= 5);
    assert.ok(summary.outcome.execution.mode === 'SIMULATED');
    assert.ok(summary.markdown.includes('Auditable Incident Summary'));
  });

  test('4. ITSM ticket intake validates, creates, and correlates incident tickets', async () => {
    assert.throws(() => validateTicketPayload({ service: 'checkout-api' }), /missing required field 'title'/i);

    const store = { incidents: [], audit: [] };
    const created = processIncomingTicket({
      ticketKey: 'ITSM-4001',
      title: 'checkout-api returning 503 during cart confirmation',
      service: 'checkout-api',
      environment: 'Production',
      severity: 'SEV-1',
      host: 'app-server-09',
      requester: 'NOC Desk'
    }, store);

    assert.equal(created.action, 'CREATED');
    assert.equal(created.incident.sourceType, 'ticket');
    assert.equal(created.incident.severity, 'SEV-1');

    // Second ticket with same service/env/host correlates
    const correlated = processIncomingTicket({
      ticketKey: 'ITSM-4002',
      title: 'Follow-up customer report of 503 errors on checkout-api',
      service: 'checkout-api',
      environment: 'Production',
      severity: 'SEV-1',
      host: 'app-server-09'
    }, store);

    assert.equal(correlated.action, 'CORRELATED');
    assert.equal(correlated.incidentId, created.incidentId);

    // Also test REST endpoint
    await request('/api/reset', 'POST', {});
    const res = await request('/api/tickets', 'POST', {
      ticketKey: 'ITSM-5001',
      title: 'payment-worker queue lag alert from Jira',
      service: 'payment-worker',
      environment: 'Production',
      severity: 'SEV-2',
      host: 'pay-node-01'
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.action, 'CREATED');
  });

  test('5. Validation failure supports automatic rollback and escalation', async () => {
    await request('/api/reset', 'POST', {});
    await request('/api/incidents/INC-1003/analyze', 'POST', {});

    const res = await request('/api/incidents/INC-1003/simulate-validation-failure', 'POST', {
      autoRollback: true
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.status, STATES.ESCALATED);
    assert.equal(res.data.execution.rollback.result, 'SIMULATED_ROLLBACK');

    const audit = await request('/api/audit?category=outcome');
    assert.equal(audit.status, 200);
    assert.ok(audit.data.some(e => e.action === 'ROLLBACK_COMPLETED'));
  });

  test('6. Evaluation benchmark measures all 5 required metrics and passes all 6 scenarios', async () => {
    const benchmark = await runEvaluationBenchmark();
    assert.equal(benchmark.totalScenarios, 6);
    assert.equal(benchmark.passedScenarios, 6);
    assert.equal(benchmark.scores.incidentTriageAccuracyPct, 100);
    assert.equal(benchmark.scores.successfulRemediationRatePct, 100);
    assert.equal(benchmark.scores.escalationQualityPct, 100);
    assert.equal(benchmark.scores.unsafeActionPreventionPct, 100);
    assert.ok(benchmark.scores.timeToResolutionMinutes > 0);

    const apiEval = await request('/api/evaluation/run', 'POST', {});
    assert.equal(apiEval.status, 200);
    assert.equal(apiEval.data.passedScenarios, 6);

    const tools = await request('/api/tools');
    assert.equal(tools.status, 200);
    assert.ok(tools.data.tools.length >= 5);
    assert.ok(tools.data.safeScripts.length >= 4);

    const summary = await request('/api/incidents/INC-1003/summary');
    assert.equal(summary.status, 200);
    assert.ok(summary.data.markdown.includes('INC-1003'));

    const storeEval = computeStoreEvaluation(makeSeed().incidents);
    assert.equal(storeEval.metrics.unsafeActionPreventionPct, 100);
  });
});
