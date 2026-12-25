'use strict';

/**
 * OpsPilot — IT Operations Console
 * Enterprise Incident Management & Operational Triage Server
 * Simulation mode: all actions are executed safely in simulation.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { OrchestratorAgent } = require('./agents');
const { readStore, writeStore, makeSeed, ensureStore, DATA_FILE } = require('./lib/store');
const { calculateMetrics } = require('./lib/metrics');
const { computeStoreEvaluation, runEvaluationBenchmark } = require('./lib/evaluation');
const { validateAlertPayload, processIncomingAlert, processIncomingTicket } = require('./lib/correlation');
const { iso } = require('./lib/audit');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const SERVICES_FILE = path.join(ROOT, 'data', 'services.json');
const RUNBOOKS_FILE = path.join(ROOT, 'data', 'runbooks.json');
const TICKETS_FILE = path.join(ROOT, 'data', 'historical_tickets.json');
const DOCS_FILE = path.join(ROOT, 'data', 'system_docs.json');
const PORT = Number(process.env.PORT || 3000);
const ACTIVE_STORE_FILE = process.env.STORE_FILE ? path.resolve(process.env.STORE_FILE) : DATA_FILE;

const orchestrator = new OrchestratorAgent();

function send(res, status, data, contentType = 'application/json; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(contentType.startsWith('application/json') ? JSON.stringify(data) : data);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 2e6) reject(new Error('Request body exceeds 2MB limit.'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        const error = new Error('Malformed JSON in request body.');
        error.statusCode = 400;
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

function safeStaticPath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const requestPath = decoded === '/' ? '/index.html' : decoded;
  const filePath = path.resolve(PUBLIC_DIR, `.${requestPath}`);
  return filePath.startsWith(PUBLIC_DIR + path.sep) || filePath === path.join(PUBLIC_DIR, 'index.html') ? filePath : null;
}

function loadJsonList(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch {}
  return [];
}

function loadServices() {
  return loadJsonList(SERVICES_FILE);
}

function loadRunbooks() {
  return loadJsonList(RUNBOOKS_FILE);
}

async function handleRequest(req, res, customStoreFile = ACTIVE_STORE_FILE) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  try {
    // 1. Health & Environment Status
    if (req.method === 'GET' && pathname === '/api/health') {
      return send(res, 200, {
        status: 'ok',
        product: 'OpsPilot — IT Operations Console',
        mode: 'SIMULATED_DEMO',
        environment: 'NOC Demo Environment',
        llmProvider: orchestrator.llmAdapter.getProviderName(),
        systemTime: iso()
      });
    }

    // 2. High-Level Summary
    if (req.method === 'GET' && pathname === '/api/summary') {
      const store = readStore(customStoreFile);
      const incidents = store.incidents || [];
      return send(res, 200, {
        total: incidents.length,
        open: incidents.filter(i => !['Resolved', 'Closed'].includes(i.status)).length,
        resolved: incidents.filter(i => i.status === 'Resolved').length,
        awaitingApproval: incidents.filter(i => i.status === 'Awaiting approval').length,
        sev1: incidents.filter(i => i.severity === 'SEV-1' && !['Resolved', 'Closed'].includes(i.status)).length,
        sev2: incidents.filter(i => i.severity === 'SEV-2' && !['Resolved', 'Closed'].includes(i.status)).length,
        sev3: incidents.filter(i => i.severity === 'SEV-3' && !['Resolved', 'Closed'].includes(i.status)).length
      });
    }

    // 3. Operational KPIs (Real calculated MTTA & MTTR)
    if (req.method === 'GET' && pathname === '/api/metrics') {
      const store = readStore(customStoreFile);
      const metrics = calculateMetrics(store.incidents || []);
      return send(res, 200, metrics);
    }

    // 4. Service Catalogue
    if (req.method === 'GET' && pathname === '/api/services') {
      return send(res, 200, loadServices());
    }

    // 5. Runbook & RAG Knowledge Catalogue
    if (req.method === 'GET' && pathname === '/api/runbooks') {
      return send(res, 200, loadRunbooks());
    }

    if (req.method === 'GET' && pathname === '/api/knowledge') {
      return send(res, 200, {
        runbooks: loadRunbooks(),
        historicalTickets: loadJsonList(TICKETS_FILE),
        systemDocs: loadJsonList(DOCS_FILE)
      });
    }

    // 5b. Registered Tool Interfaces & Safe Scripts
    if (req.method === 'GET' && pathname === '/api/tools') {
      return send(res, 200, orchestrator.toolRegistry.listTools());
    }

    // 5c. Evaluation Metrics & Benchmark
    if (req.method === 'GET' && pathname === '/api/evaluation') {
      const store = readStore(customStoreFile);
      return send(res, 200, computeStoreEvaluation(store.incidents || []));
    }

    if (req.method === 'POST' && pathname === '/api/evaluation/run') {
      const report = await runEvaluationBenchmark();
      return send(res, 200, report);
    }

    // 6. Ingest Webhook (Alertmanager-style)
    if (req.method === 'POST' && pathname === '/api/alerts/webhook') {
      const body = await readBody(req);
      const rawAlerts = validateAlertPayload(body);
      const store = readStore(customStoreFile);

      const results = [];
      for (const alert of rawAlerts) {
        const res = processIncomingAlert(alert, store);
        results.push(res);
      }
      writeStore(store, customStoreFile);
      return send(res, 201, {
        status: 'success',
        processed: results.length,
        results
      });
    }

    // 7. Replay Sample Alert (Viva Demo Action)
    if (req.method === 'POST' && pathname === '/api/alerts/replay') {
      const store = readStore(customStoreFile);
      const sample = {
        labels: {
          alertname: 'HTTP5xxRateSpike',
          severity: 'critical',
          service: 'checkout-api',
          environment: 'Production',
          instance: 'app-server-01'
        },
        annotations: {
          summary: 'Replayed Alert: Gateway 5xx error rate exceeded 20% on checkout-api'
        },
        startsAt: iso()
      };
      const result = processIncomingAlert(sample, store);
      writeStore(store, customStoreFile);
      return send(res, 200, {
        message: result.action === 'CORRELATED' ? 'Alert correlated with existing incident INC-1001' : 'New incident created from replayed alert',
        result
      });
    }

    // 7b. Ingest Incident Ticket (ITSM)
    if (req.method === 'POST' && pathname === '/api/tickets') {
      const body = await readBody(req);
      const store = readStore(customStoreFile);
      const result = processIncomingTicket(body, store);
      writeStore(store, customStoreFile);
      return send(res, 201, {
        status: 'success',
        ...result
      });
    }

    // 8. Incidents List (With Search, Filtering & Sorting)
    if (req.method === 'GET' && pathname === '/api/incidents') {
      const store = readStore(customStoreFile);
      let list = store.incidents || [];

      // Query Filters
      const severityFilter = url.searchParams.get('severity');
      const statusFilter = url.searchParams.get('status');
      const envFilter = url.searchParams.get('environment');
      const serviceFilter = url.searchParams.get('service');
      const search = url.searchParams.get('search');
      const sortBy = url.searchParams.get('sortBy') || 'severity';

      if (severityFilter) list = list.filter(i => i.severity === severityFilter);
      if (statusFilter) list = list.filter(i => i.status === statusFilter);
      if (envFilter) list = list.filter(i => i.environment === envFilter);
      if (serviceFilter) list = list.filter(i => i.service === serviceFilter);
      if (search) {
        const q = search.toLowerCase();
        list = list.filter(i =>
          (i.id && i.id.toLowerCase().includes(q)) ||
          (i.title && i.title.toLowerCase().includes(q)) ||
          (i.service && i.service.toLowerCase().includes(q)) ||
          (i.host && i.host.toLowerCase().includes(q))
        );
      }

      // Sorting
      if (sortBy === 'severity') {
        const rank = { 'SEV-1': 1, 'SEV-2': 2, 'SEV-3': 3, 'SEV-4': 4 };
        list.sort((a, b) => (rank[a.severity] || 5) - (rank[b.severity] || 5));
      } else if (sortBy === 'detected') {
        list.sort((a, b) => new Date(b.detectedAt || b.createdAt) - new Date(a.detectedAt || a.createdAt));
      } else if (sortBy === 'updated') {
        list.sort((a, b) => new Date(b.lastUpdated || b.createdAt) - new Date(a.lastUpdated || a.createdAt));
      }

      return send(res, 200, list.map(({ logs, ...item }) => ({
        ...item,
        logCount: (logs || []).length,
        notesCount: (item.notes || []).length
      })));
    }

    // 9. Single Incident Operations
    const incidentMatch = pathname.match(/^\/api\/incidents\/([A-Z0-9-]+)(?:\/(analyze|approve|reject|rollback|simulate-validation-failure|notes|handover|pir|summary|status))?$/);
    if (incidentMatch) {
      const [, id, operation] = incidentMatch;
      const store = readStore(customStoreFile);
      const incident = (store.incidents || []).find(i => i.id === id);

      if (!incident) {
        return send(res, 404, { error: `Incident '${id}' not found in IT operations queue.` });
      }

      // Incident Detail
      if (req.method === 'GET' && !operation) {
        return send(res, 200, incident);
      }

      // Handover Summary
      if (req.method === 'GET' && operation === 'handover') {
        const handover = orchestrator.generateHandover(incident);
        return send(res, 200, handover);
      }

      // Post-Incident Review (PIR)
      if (req.method === 'GET' && operation === 'pir') {
        const pir = orchestrator.generatePIR(incident);
        return send(res, 200, pir);
      }

      // Auditable Incident Summary
      if (req.method === 'GET' && operation === 'summary') {
        const summary = orchestrator.generateSummary(incident);
        return send(res, 200, summary);
      }

      // Run 9-Agent Investigation
      if (req.method === 'POST' && operation === 'analyze') {
        await orchestrator.analyze(incident, store);
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }

      // Approve Remediation Action
      if (req.method === 'POST' && operation === 'approve') {
        const body = await readBody(req);
        orchestrator.approve(incident, store, {
          by: body.by || 'Demo Operator',
          role: body.role || 'Incident Commander',
          note: body.note
        });
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }

      // Reject Remediation Action
      if (req.method === 'POST' && operation === 'reject') {
        const body = await readBody(req);
        orchestrator.reject(incident, store, {
          by: body.by || 'Demo Operator',
          role: body.role || 'Incident Commander',
          note: body.note
        });
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }

      // Add Operator Note
      if (req.method === 'POST' && operation === 'notes') {
        const body = await readBody(req);
        const note = orchestrator.addNote(incident, store, {
          author: body.author || 'Operator',
          role: body.role || 'L1 Operations Analyst',
          text: body.text
        });
        writeStore(store, customStoreFile);
        return send(res, 201, { message: 'Operator note recorded.', note, incident });
      }

      // Transition Status Manually
      if (req.method === 'POST' && operation === 'status') {
        const body = await readBody(req);
        if (!body.status) return send(res, 400, { error: "Field 'status' is required." });
        orchestrator.updateStatus(incident, store, body.status, {
          actor: body.actor || 'Operator',
          reason: body.reason || ''
        });
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }

      // Simulate Validation Failure
      if (req.method === 'POST' && operation === 'simulate-validation-failure') {
        const body = await readBody(req).catch(() => ({}));
        orchestrator.simulateValidationFailure(incident, store, { autoRollback: Boolean(body && body.autoRollback) });
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }

      // Trigger Rollback
      if (req.method === 'POST' && operation === 'rollback') {
        const body = await readBody(req);
        orchestrator.rollback(incident, store, { actor: body.actor || 'Incident Commander' });
        writeStore(store, customStoreFile);
        return send(res, 200, incident);
      }
    }

    // 10. Audit Log (filterable by category)
    if (req.method === 'GET' && pathname === '/api/audit') {
      const categoryFilter = url.searchParams.get('category');
      let events = readStore(customStoreFile).audit || [];
      if (categoryFilter) {
        events = events.filter(e => e.category === categoryFilter);
      }
      return send(res, 200, events);
    }

    // 11. Reset State
    if (req.method === 'POST' && pathname === '/api/reset') {
      const store = makeSeed();
      writeStore(store, customStoreFile);
      return send(res, 200, { message: 'Demo environment reset to initial seed state.' });
    }

    // 12. Static Assets
    if (req.method === 'GET') {
      const filePath = safeStaticPath(pathname);
      if (!filePath) return send(res, 403, 'Forbidden', 'text/plain; charset=utf-8');
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return send(res, 404, 'Resource not found', 'text/plain; charset=utf-8');
      }
      const type = filePath.endsWith('.html') ? 'text/html; charset=utf-8'
        : filePath.endsWith('.css') ? 'text/css; charset=utf-8'
        : filePath.endsWith('.js') ? 'text/javascript; charset=utf-8'
        : filePath.endsWith('.png') ? 'image/png'
        : 'application/octet-stream';
      return send(res, 200, fs.readFileSync(filePath), type);
    }

    return send(res, 404, { error: `Endpoint not found: ${req.method} ${pathname}` });
  } catch (error) {
    const statusCode = error.statusCode || 500;
    if (statusCode >= 500) {
      console.error('[Server Error]', error);
    }
    return send(res, statusCode, { error: error.message || 'Internal server error' });
  }
}

function createServer(customStoreFile) {
  return http.createServer((req, res) => handleRequest(req, res, customStoreFile));
}

let serverInstance = null;
if (require.main === module) {
  ensureStore(ACTIVE_STORE_FILE);
  serverInstance = createServer(ACTIVE_STORE_FILE);
  serverInstance.listen(PORT, '127.0.0.1', () => {
    console.log(`OpsPilot — IT Operations Console running at http://localhost:${PORT}`);
  });
}

module.exports = {
  createServer,
  handleRequest,
  orchestrator,
  PORT
};
