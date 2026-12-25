'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const PORT = 3137;
const BASE = `http://127.0.0.1:${PORT}`;
let server;

async function waitForServer() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const response = await fetch(`${BASE}/api/health`);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Test server did not start');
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

before(async () => {
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore'
  });
  await waitForServer();
});

after(() => {
  if (server && !server.killed) {
    server.kill();
  }
});

test('1. Health check returns OpsPilot IT Operations Console info', async () => {
  const res = await request('/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'ok');
  assert.match(res.data.product, /OpsPilot/i);
  assert.equal(res.data.mode, 'SIMULATED_DEMO');
});

test('2. Service and Runbook catalogues return registered enterprise assets', async () => {
  const services = await request('/api/services');
  assert.equal(services.status, 200);
  assert.ok(Array.isArray(services.data));
  assert.ok(services.data.some(s => s.name === 'checkout-api'));
  assert.ok(services.data.some(s => s.name === 'orders-db'));

  const runbooks = await request('/api/runbooks');
  assert.equal(runbooks.status, 200);
  assert.ok(Array.isArray(runbooks.data));
  assert.ok(runbooks.data.some(r => r.id === 'RB-APP-01'));
});

test('3. Incident filters, search and severity sorting work', async () => {
  await request('/api/reset', 'POST', {});

  // Severity filter
  const sev1 = await request('/api/incidents?severity=SEV-1');
  assert.equal(sev1.status, 200);
  assert.ok(sev1.data.every(i => i.severity === 'SEV-1'));

  // Environment filter
  const staging = await request('/api/incidents?environment=Staging');
  assert.equal(staging.status, 200);
  assert.ok(staging.data.every(i => i.environment === 'Staging'));

  // Search filter
  const search = await request('/api/incidents?search=checkout');
  assert.equal(search.status, 200);
  assert.ok(search.data.length >= 1);
  assert.match(search.data[0].service, /checkout/i);
});

test('4. Webhook alert ingestion accepts Alertmanager payload and creates/correlates', async () => {
  const payload = {
    alerts: [
      {
        labels: {
          alertname: 'HighNetworkLatency',
          severity: 'error',
          service: 'customer-portal',
          environment: 'Production',
          instance: 'portal-edge-01'
        },
        annotations: {
          summary: 'Edge CDN latency above 800ms'
        }
      }
    ]
  };

  const res = await request('/api/alerts/webhook', 'POST', payload);
  assert.equal(res.status, 201);
  assert.equal(res.data.status, 'success');
  assert.equal(res.data.results[0].action, 'CREATED');

  // Second delivery should correlate
  const res2 = await request('/api/alerts/webhook', 'POST', payload);
  assert.equal(res2.status, 201);
  assert.equal(res2.data.results[0].action, 'CORRELATED');
});

test('5. Replay alert endpoint correlates with existing INC-1001', async () => {
  await request('/api/reset', 'POST', {});
  const res = await request('/api/alerts/replay', 'POST', {});
  assert.equal(res.status, 200);
  assert.equal(res.data.result.action, 'CORRELATED');
  assert.equal(res.data.result.incidentId, 'INC-1001');
});

test('6. Staging low-risk action runs automatically under policy and resolves', async () => {
  await request('/api/reset', 'POST', {});
  const result = await request('/api/incidents/INC-1003/analyze', 'POST', {});
  assert.equal(result.status, 200);
  assert.equal(result.data.status, 'Resolved');
  assert.equal(result.data.analysis.risk, 'LOW_RISK');
  assert.equal(result.data.execution.mode, 'SIMULATED');
  assert.equal(result.data.validation.passed, true);
});

test('7. Production SEV-1 action pauses at Awaiting approval', async () => {
  await request('/api/reset', 'POST', {});
  const result = await request('/api/incidents/INC-1001/analyze', 'POST', {});
  assert.equal(result.status, 200);
  assert.equal(result.data.status, 'Awaiting approval');
  assert.equal(result.data.analysis.risk, 'HIGH_IMPACT');
  assert.equal(result.data.execution, null);
});

test('8. Unauthorized role cannot approve high-impact action (HTTP 403)', async () => {
  await request('/api/reset', 'POST', {});
  await request('/api/incidents/INC-1001/analyze', 'POST', {});

  const res = await request('/api/incidents/INC-1001/approve', 'POST', {
    by: 'Junior Analyst',
    role: 'L1 Operations Analyst'
  });
  assert.equal(res.status, 403);
  assert.match(res.data.error, /not authorized/i);
});

test('9. Authorized Incident Commander approval executes simulated remediation and validates', async () => {
  await request('/api/reset', 'POST', {});
  await request('/api/incidents/INC-1001/analyze', 'POST', {});

  const res = await request('/api/incidents/INC-1001/approve', 'POST', {
    by: 'Sarah Chen',
    role: 'Incident Commander',
    note: 'Approved for production execution'
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'Resolved');
  assert.equal(res.data.approval.approved, true);
  assert.equal(res.data.execution.mode, 'SIMULATED');
  assert.equal(res.data.validation.passed, true);
});

test('10. Operator rejection halts execution and escalates incident', async () => {
  await request('/api/reset', 'POST', {});
  await request('/api/incidents/INC-1001/analyze', 'POST', {});

  const res = await request('/api/incidents/INC-1001/reject', 'POST', {
    by: 'Sarah Chen',
    role: 'Incident Commander',
    note: 'Rejected due to change freeze'
  });
  assert.equal(res.status, 200);
  assert.equal(res.data.status, 'Escalated');
  assert.equal(res.data.approval.approved, false);
  assert.equal(res.data.execution, null);
});

test('11. Operator notes are recorded and persist in incident timeline', async () => {
  await request('/api/reset', 'POST', {});
  const res = await request('/api/incidents/INC-1001/notes', 'POST', {
    author: 'Commander Jane',
    role: 'Incident Commander',
    text: 'Conference bridge opened. On-call SRE paged.'
  });
  assert.equal(res.status, 201);
  assert.equal(res.data.note.text, 'Conference bridge opened. On-call SRE paged.');

  const inc = await request('/api/incidents/INC-1001');
  assert.equal(inc.data.notes.length, 2); // 1 seed note + 1 added
});

test('12. Validation failure simulation and rollback path work with full audit', async () => {
  await request('/api/reset', 'POST', {});
  await request('/api/incidents/INC-1003/analyze', 'POST', {});

  const failure = await request('/api/incidents/INC-1003/simulate-validation-failure', 'POST', {});
  assert.equal(failure.status, 200);
  assert.equal(failure.data.status, 'Validation failed');
  assert.equal(failure.data.validation.passed, false);

  const rollback = await request('/api/incidents/INC-1003/rollback', 'POST', { actor: 'Incident Commander' });
  assert.equal(rollback.status, 200);
  assert.equal(rollback.data.status, 'Escalated');
  assert.equal(rollback.data.execution.rollback.result, 'SIMULATED_ROLLBACK');

  const audit = await request('/api/audit');
  assert.ok(audit.data.some(event => event.action === 'ROLLBACK_COMPLETED'));
});

test('13. Handover and PIR endpoints return structured reports', async () => {
  await request('/api/reset', 'POST', {});
  await request('/api/incidents/INC-1003/analyze', 'POST', {});

  const handover = await request('/api/incidents/INC-1003/handover');
  assert.equal(handover.status, 200);
  assert.equal(handover.data.incidentId, 'INC-1003');
  assert.ok(handover.data.recommendedNextStep);

  const pir = await request('/api/incidents/INC-1003/pir');
  assert.equal(pir.status, 200);
  assert.equal(pir.data.incidentId, 'INC-1003');
  assert.ok(pir.data.rootCauseSummary);
  assert.ok(pir.data.actionItems.length >= 2);
});
