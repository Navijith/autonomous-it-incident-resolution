'use strict';

/**
 * OpsPilot — IT Operations Console Client
 * High-density NOC Incident Queue & Workspace Controller
 */

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

let incidents = [];
let selectedIncidentId = null;
let currentIncident = null;
let activeRole = 'Incident Commander';
let toastTimer = null;

// API Helper
async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

// Operational Toast Notification
function toast(message, isError = false) {
  const el = $('#toastNotification');
  if (!el) return;
  el.textContent = message;
  el.style.backgroundColor = isError ? '#991b1b' : '#0f172a';
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3500);
}

// Strict HTML Escaping
function esc(str = '') {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function timeAgo(dateString) {
  try {
    const diff = Math.max(0, Math.floor((Date.now() - new Date(dateString).getTime()) / 60000));
    if (diff < 1) return 'Just now';
    if (diff < 60) return `${diff}m ago`;
    const hours = Math.floor(diff / 60);
    return `${hours}h ${diff % 60}m ago`;
  } catch {
    return dateString || '-';
  }
}

function formatSla(targetTimeString) {
  try {
    const diff = Math.round((new Date(targetTimeString).getTime() - Date.now()) / 60000);
    if (diff <= 0) return '<span class="sla-badge breached">BREACHED</span>';
    return `<span class="sla-badge">${diff}m left</span>`;
  } catch {
    return '<span class="sla-badge">-</span>';
  }
}

// Load Application Data
async function refreshAll() {
  try {
    const [summary, metrics] = await Promise.all([
      api('/api/summary'),
      api('/api/metrics')
    ]);

    // Update KPI strip
    $('#kpiOpen').textContent = summary.open;
    $('#kpiSev1').textContent = summary.sev1;
    $('#kpiApproval').textContent = summary.awaitingApproval;
    $('#kpiSla').textContent = metrics.slaBreachedCount;
    $('#kpiMtta').textContent = metrics.mttaMinutes;
    $('#kpiMttr').textContent = metrics.mttrMinutes;
    $('#openQueueCount').textContent = summary.open;

    await loadIncidents();

    // If workspace open, refresh current incident
    if (selectedIncidentId) {
      await loadWorkspace(selectedIncidentId, false);
    }
  } catch (err) {
    toast(`Failed to load operational data: ${err.message}`, true);
  }
}

// Load Incidents Queue Table
async function loadIncidents() {
  const params = new URLSearchParams();
  const sev = $('#filterSeverity').value;
  const status = $('#filterStatus').value;
  const env = $('#filterEnvironment').value;
  const sort = $('#queueSortBy').value;
  const search = $('#queueSearchInput').value.trim();

  if (sev) params.set('severity', sev);
  if (status) params.set('status', status);
  if (env) params.set('environment', env);
  if (sort) params.set('sortBy', sort);
  if (search) params.set('search', search);

  incidents = await api(`/api/incidents?${params.toString()}`);
  renderQueueTable();
}

function renderQueueTable() {
  const tbody = $('#incidentTableBody');
  if (!incidents.length) {
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:30px;color:#64748b;">No incidents match the selected filter criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = incidents.map(inc => `
    <tr data-id="${esc(inc.id)}">
      <td><span class="badge-sev ${esc(inc.severity)}">${esc(inc.severity)}</span></td>
      <td><strong>${esc(inc.id)}</strong></td>
      <td>
        <div style="font-weight:600;color:#0f172a;">${esc(inc.title)}</div>
        <div style="font-size:11px;color:#64748b;">${esc(inc.impact || 'Service degradation reported')}</div>
      </td>
      <td><code>${esc(inc.service)}</code></td>
      <td><span style="font-size:11px;color:#334155;">${esc(inc.environment)} · ${esc(inc.region || 'us-east-1')}</span></td>
      <td><span class="badge-status ${esc(inc.status.replace(/\s+/g, '-'))}">${esc(inc.status)}</span></td>
      <td><span style="font-size:11px;">${esc(inc.ownerTeam)}</span></td>
      <td><span class="badge" style="background:#e2e8f0;font-size:11px;">${esc(inc.alertCount || 1)}</span></td>
      <td>${formatSla(inc.slaTargetTime)}</td>
      <td style="text-align:right;">
        <button class="btn btn-secondary btn-sm btn-open-workspace" data-id="${esc(inc.id)}">Workspace →</button>
      </td>
    </tr>
  `).join('');

  $$('.btn-open-workspace').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openWorkspace(btn.dataset.id);
    });
  });

  tbody.querySelectorAll('tr').forEach(tr => {
    tr.addEventListener('click', () => {
      if (tr.dataset.id) openWorkspace(tr.dataset.id);
    });
  });
}

// Open Incident Detail Workspace Drawer
async function openWorkspace(id) {
  selectedIncidentId = id;
  await loadWorkspace(id, true);
}

async function loadWorkspace(id, showDrawer = true) {
  try {
    currentIncident = await api(`/api/incidents/${encodeURIComponent(id)}`);
    renderWorkspace(currentIncident);
    if (showDrawer) {
      $('#incidentWorkspaceModal').classList.remove('hidden');
    }
  } catch (err) {
    toast(err.message, true);
  }
}

function renderWorkspace(inc) {
  $('#drawerSeverityBadge').className = `badge-sev ${esc(inc.severity)}`;
  $('#drawerSeverityBadge').textContent = inc.severity;
  $('#drawerIncidentId').textContent = inc.id;
  $('#drawerIncidentTitle').textContent = inc.title;

  const statusEl = $('#drawerStatusBadge');
  statusEl.className = `badge-status ${esc(inc.status.replace(/\s+/g, '-'))}`;
  statusEl.textContent = inc.status;

  // Metadata strip
  $('#metaService').textContent = inc.service;
  $('#metaEnvironment').textContent = inc.environment;
  $('#metaRegion').textContent = inc.region || 'us-east-1';
  $('#metaHost').textContent = inc.host || 'node-01';
  $('#metaOwner').textContent = inc.ownerTeam;
  $('#metaDetected').textContent = timeAgo(inc.detectedAt || inc.createdAt);
  $('#metaSlaClock').innerHTML = formatSla(inc.slaTargetTime);

  // Tab counts
  $('#signalsCount').textContent = (inc.alerts || []).length + (inc.logs || []).length;
  $('#notesCount').textContent = (inc.notes || []).length;

  // Status transition select
  const statusSelect = $('#drawerStatusSelect');
  const allowed = ['New', 'Acknowledged', 'Investigating', 'Mitigating', 'Monitoring', 'Resolved', 'Escalated', 'Closed'];
  statusSelect.innerHTML = allowed.map(st => `
    <option value="${esc(st)}" ${st === inc.status ? 'selected' : ''}>${esc(st)}</option>
  `).join('');

  // 1. OVERVIEW TAB
  $('#overviewImpactText').textContent = inc.impact || 'No specific impact description registered.';

  const actionButtonsWrap = $('#overviewActionButtons');
  let buttonsHtml = '';
  if (inc.status === 'New') {
    buttonsHtml += `<button class="btn btn-primary" id="btnAckIncident">✓ Acknowledge Incident</button> `;
  }
  if (!inc.analysis) {
    buttonsHtml += `<button class="btn btn-primary" id="btnRunInvestigationOverview">▶ Run 10-Agent Investigation</button> `;
  } else if (inc.status === 'Awaiting approval') {
    buttonsHtml += `<button class="btn btn-warning" id="btnJumpToApproval">Review Approval Gate (${esc(inc.analysis.risk)})</button> `;
  } else if (inc.status === 'Resolved') {
    buttonsHtml += `<button class="btn btn-subtle" id="btnSimulateValidationFailure">⚠ Simulate Validation Failure</button> `;
    buttonsHtml += `<button class="btn btn-subtle" id="btnSimulateAutoRollback">⚠ Simulate Failure + Auto-Rollback</button> `;
  } else if (inc.status === 'Validation failed') {
    buttonsHtml += `<button class="btn btn-danger" id="btnTriggerRollbackOverview">↶ Trigger Rollback</button> `;
  }
  buttonsHtml += `<button class="btn btn-secondary" id="btnCopyIncidentSummary">Copy Handover Brief</button>`;
  actionButtonsWrap.innerHTML = buttonsHtml;

  $('#btnAckIncident')?.addEventListener('click', () => updateIncidentStatus('Acknowledged', 'Incident acknowledged by NOC operator'));
  $('#btnRunInvestigationOverview')?.addEventListener('click', triggerInvestigation);
  $('#btnJumpToApproval')?.addEventListener('click', () => switchDrawerTab('d-remediation'));
  $('#btnSimulateValidationFailure')?.addEventListener('click', () => triggerSimulateFailure(false));
  $('#btnSimulateAutoRollback')?.addEventListener('click', () => triggerSimulateFailure(true));
  $('#btnTriggerRollbackOverview')?.addEventListener('click', triggerRollback);
  $('#btnCopyIncidentSummary')?.addEventListener('click', copyHandoverToClipboard);

  // Handover Box
  renderHandoverBox(inc);

  // 2. SIGNALS TAB
  renderSignalsTab(inc);

  // 3. INVESTIGATION & HYPOTHESIS TAB
  renderInvestigationTab(inc);

  // 4. RUNBOOK TAB
  renderRunbookTab(inc);

  // 5. REMEDIATION TAB
  renderRemediationTab(inc);

  // 6. TIMELINE & NOTES TAB
  renderTimelineTab(inc);

  // 7. POST-INCIDENT REVIEW (PIR) TAB
  renderPirTab(inc);
}

function renderHandoverBox(inc) {
  const container = $('#handoverSummaryContent');
  const duration = timeAgo(inc.detectedAt || inc.createdAt);
  container.innerHTML = `
    <div class="stat-kv-item"><span class="k">Service & Criticality:</span><span class="v">${esc(inc.service)} (${esc(inc.environment)})</span></div>
    <div class="stat-kv-item"><span class="k">Incident Age:</span><span class="v">${esc(duration)}</span></div>
    <div class="stat-kv-item"><span class="k">Current Status:</span><span class="v badge-status ${esc(inc.status.replace(/\s+/g, '-'))}">${esc(inc.status)}</span></div>
    <div class="stat-kv-item"><span class="k">Remediation Action:</span><span class="v">${esc(inc.execution ? inc.execution.action : inc.analysis ? inc.analysis.action : 'Pending analysis')}</span></div>
    <div class="stat-kv-item"><span class="k">Pending Gate:</span><span class="v">${inc.status === 'Awaiting approval' ? '<strong class="text-warning">Operator Approval Required</strong>' : 'None'}</span></div>
  `;
}

function renderSignalsTab(inc) {
  const alertsTable = $('#signalsAlertsTable');
  alertsTable.innerHTML = (inc.alerts || []).map(a => `
    <tr>
      <td>${esc(a.source)}</td>
      <td><strong>${esc(a.name)}</strong></td>
      <td><code>${esc(a.value)}</code></td>
      <td>${esc(a.time || '')}</td>
      <td><code>${esc(a.instance || inc.host)}</code></td>
      <td style="color:#64748b;">${esc(a.summary || '')}</td>
    </tr>
  `).join('');

  const metricsTable = $('#signalsMetricsTable');
  metricsTable.innerHTML = (inc.metrics || []).map(m => `
    <tr>
      <td><strong>${esc(m.name)}</strong></td>
      <td><code>${esc(m.observed)}</code></td>
      <td>${esc(m.threshold)}</td>
      <td>${esc(m.time)}</td>
      <td><span class="badge-sev ${m.status === 'BREACH' ? 'SEV-1' : 'SEV-4'}">${esc(m.status || 'BREACH')}</span></td>
    </tr>
  `).join('');

  const logViewer = $('#signalsLogViewer');
  logViewer.innerHTML = (inc.logs || []).map(line => {
    let cls = 'INFO';
    if (/ERROR/i.test(line)) cls = 'ERROR';
    else if (/WARN/i.test(line)) cls = 'WARN';
    return `<div class="log-line ${cls}">${esc(line)}</div>`;
  }).join('');
}

function renderInvestigationTab(inc) {
  const notRunState = $('#investigationNotRunState');
  const content = $('#investigationContent');

  if (!inc.analysis) {
    notRunState.classList.remove('hidden');
    content.classList.add('hidden');
    $('#btnRunInvestigation')?.addEventListener('click', triggerInvestigation);
    return;
  }

  notRunState.classList.add('hidden');
  content.classList.remove('hidden');

  const a = inc.analysis;
  $('#hypothesisText').textContent = a.rootCause;
  $('#hypothesisConfidenceBadge').textContent = `Confidence: ${a.confidenceBand || 'High'} (${Math.round(a.confidence * 100)}%)`;

  const forList = $('#evidenceForList');
  forList.innerHTML = (a.evidenceFor || a.evidenceReferences || []).map(item => `
    <li><strong>✓</strong> ${esc(item)}</li>
  `).join('');

  const againstList = $('#evidenceAgainstList');
  againstList.innerHTML = (a.evidenceAgainst || ['No counter-evidence registered.']).map(item => `
    <li><strong>?</strong> ${esc(item)}</li>
  `).join('');

  const nextList = $('#nextVerificationList');
  nextList.innerHTML = (a.nextVerificationSteps || ['Execute approved runbook verification steps.']).map(item => `
    <li>${esc(item)}</li>
  `).join('');

  const ragTable = $('#ragCitationsTable');
  if (ragTable) {
    const citations = a.ragCitations || [];
    ragTable.innerHTML = citations.length
      ? citations.map(c => `
          <tr>
            <td><span class="badge" style="background:#e2e8f0;font-size:10px;">${esc(c.sourceType)}</span></td>
            <td><strong>${esc(c.id)}</strong></td>
            <td>${esc(c.title)}</td>
            <td><code>${esc(c.score)}</code></td>
            <td style="color:#475569;">${esc(c.excerpt)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="text-muted">No RAG citations recorded.</td></tr>';
  }

  const toolsTable = $('#toolCallsTable');
  if (toolsTable) {
    const calls = inc.toolCalls || [];
    toolsTable.innerHTML = calls.length
      ? calls.map(tc => `
          <tr>
            <td><code>${esc(tc.tool)}</code></td>
            <td>${esc(tc.callerAgent)}</td>
            <td><span class="badge" style="background:#dbeafe;color:#1e40af;font-size:10px;">${esc(tc.mode)}</span></td>
            <td>${esc(tc.durationMs)}ms</td>
            <td>${esc(tc.outputSummary)}</td>
          </tr>
        `).join('')
      : '<tr><td colspan="5" class="text-muted">No tool calls recorded.</td></tr>';
  }

  const modulesGrid = $('#agentModuleFindings');
  modulesGrid.innerHTML = (a.agents || []).map(m => `
    <div class="agent-module-item">
      <strong>${esc(m.name)}</strong>
      <p>${esc(m.result)}</p>
    </div>
  `).join('');
}

function renderRunbookTab(inc) {
  const rb = inc.analysis?.runbook;
  if (!rb || rb.id === 'NONE') {
    $('#runbookTitleHeader').textContent = 'No approved runbook matched';
    $('#runbookIdBadge').textContent = 'UNMATCHED';
    $('#runbookMetaList').innerHTML = `<p class="text-sm text-muted">Investigation did not locate an approved standard operating procedure for this anomaly class. Manual escalation to Tier 3 engineering is required.</p>`;
    $('#runbookPreconditionsList').innerHTML = '<li>Manual diagnostics required by engineering lead.</li>';
    $('#runbookDiagnosticStepsList').innerHTML = '<li>Inspect node thread dump and active connection leaks.</li>';
    $('#runbookRollbackProcedure').textContent = 'Engage platform infrastructure on-call.';
    return;
  }

  $('#runbookTitleHeader').textContent = rb.title;
  $('#runbookIdBadge').textContent = `${rb.id} v${rb.version || '1.0'}`;

  $('#runbookMetaList').innerHTML = `
    <div class="stat-kv-item"><span class="k">Runbook ID:</span><span class="v">${esc(rb.id)}</span></div>
    <div class="stat-kv-item"><span class="k">Owner Team:</span><span class="v">${esc(rb.owner || 'SRE Team')}</span></div>
    <div class="stat-kv-item"><span class="k">Service Target:</span><span class="v">${esc(inc.service)}</span></div>
  `;

  $('#runbookPreconditionsList').innerHTML = (rb.preconditions || []).map(p => `<li>☑ ${esc(p)}</li>`).join('');
  $('#runbookDiagnosticStepsList').innerHTML = (rb.diagnosticSteps || rb.steps || []).map(s => `<li>${esc(s)}</li>`).join('');
  $('#runbookRollbackProcedure').textContent = rb.rollbackProcedure || 'If validation fails, restore previous release or escalate.';
}

function renderRemediationTab(inc) {
  const a = inc.analysis;
  const actionCard = $('#remediationActionCard');
  const approvalCard = $('#approvalGateCard');
  const validationCard = $('#validationResultsCard');
  const rollbackCard = $('#rollbackActionCard');

  if (!a) {
    actionCard.innerHTML = `<p class="text-muted text-sm">Run the investigation workflow to generate a bounded remediation action plan and policy classification.</p>`;
    approvalCard.classList.add('hidden');
    validationCard.classList.add('hidden');
    rollbackCard.classList.add('hidden');
    return;
  }

  // Action Plan
  $('#remediationRiskPill').className = `badge-risk ${esc(a.risk)}`;
  $('#remediationRiskPill').textContent = a.risk;
  $('#remediationActionText').textContent = a.action;
  $('#remediationDetailsList').innerHTML = `
    <div class="stat-kv-item"><span class="k">Scope of Action:</span><span class="v">${esc(a.actionScope || 'Bounded to target instance')}</span></div>
    <div class="stat-kv-item"><span class="k">Policy Rule Matched:</span><span class="v">${esc(a.policy)}</span></div>
    <div class="stat-kv-item"><span class="k">Expected Recovery:</span><span class="v">${esc(a.expected)}</span></div>
  `;

  // Approval Gate
  if (inc.status === 'Awaiting approval') {
    approvalCard.classList.remove('hidden');
    $('#approvalRequiredRole').textContent = `Requires: ${(a.requiredRoles || ['Incident Commander']).join(' or ')}`;
    $('#approvalRationaleText').innerHTML = `<strong>Policy Rationale:</strong> ${esc(a.rationale)}<br><span class="text-muted text-sm">Current Active Role: <strong>${esc(activeRole)}</strong></span>`;
    $('#btnApproveAction').onclick = () => handleApprovalDecision(true);
    $('#btnRejectAction').onclick = () => handleApprovalDecision(false);
  } else {
    approvalCard.classList.add('hidden');
  }

  // Validation Checks Table
  if (inc.validation) {
    validationCard.classList.remove('hidden');
    const tbody = $('#validationChecksTable');
    tbody.innerHTML = (inc.validation.checks || []).map(c => `
      <tr>
        <td><strong>${esc(c.name)}</strong></td>
        <td>${esc(c.target || '< SLA')}</td>
        <td><code>${esc(c.before)}</code></td>
        <td><code>${esc(c.after)}</code></td>
        <td><strong class="${c.result === 'PASS' ? 'text-success' : 'text-danger'}">${esc(c.result)}</strong></td>
      </tr>
    `).join('');

    const banner = $('#validationBanner');
    banner.className = `validation-banner ${inc.validation.passed ? 'pass' : 'fail'}`;
    banner.textContent = inc.validation.summary;
  } else {
    validationCard.classList.add('hidden');
  }

  // Rollback Controls
  if (inc.status === 'Validation failed') {
    rollbackCard.classList.remove('hidden');
    $('#rollbackStatusText').textContent = 'Health check verification failed. Immediate simulated rollback is available.';
    $('#rollbackButtonWrap').innerHTML = `<button class="btn btn-danger" id="btnTriggerRollback">↶ Trigger Simulated Rollback</button>`;
    $('#btnTriggerRollback').onclick = triggerRollback;
  } else if (inc.execution?.rollback) {
    rollbackCard.classList.remove('hidden');
    $('#rollbackStatusText').innerHTML = `<span class="text-success">✓ Rollback record active:</span> ${esc(inc.execution.rollback.result)} at ${esc(inc.execution.rollback.at)}`;
    $('#rollbackButtonWrap').innerHTML = '';
  } else {
    rollbackCard.classList.add('hidden');
  }
}

function renderTimelineTab(inc) {
  const container = $('#timelineFeed');
  const events = (inc.timeline || []);

  if (!events.length) {
    container.innerHTML = `<p class="text-muted text-sm">No timeline entries recorded yet.</p>`;
    return;
  }

  container.innerHTML = events.map(e => `
    <div class="timeline-entry">
      <div class="timeline-time">${esc(new Date(e.time).toLocaleTimeString())}</div>
      <div class="timeline-actor">${esc(e.actor || 'System')}</div>
      <div class="timeline-text">
        <span class="badge" style="background:#e2e8f0;font-size:9px;font-weight:700;">${esc(e.type)}</span>
        ${esc(e.text)}
      </div>
    </div>
  `).join('');

  $('#noteAuthorDisplay').textContent = `${activeRole}`;
  $('#btnSubmitNote').onclick = submitOperatorNote;
}

function renderPirTab(inc) {
  const notReady = $('#pirNotReadyState');
  const content = $('#pirContent');

  if (inc.status !== 'Resolved' && inc.status !== 'Escalated' && inc.status !== 'Closed') {
    notReady.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  notReady.classList.add('hidden');
  content.classList.remove('hidden');

  Promise.all([
    api(`/api/incidents/${inc.id}/pir`),
    api(`/api/incidents/${inc.id}/summary`)
  ]).then(([pir, summary]) => {
    $('#pirDurationBadge').textContent = `Total Outage Duration: ${pir.totalDurationMinutes} min`;
    $('#pirSummaryList').innerHTML = `
      <div class="stat-kv-item"><span class="k">Service Impacted:</span><span class="v">${esc(pir.service)} (${esc(pir.environment)})</span></div>
      <div class="stat-kv-item"><span class="k">Customer Experience:</span><span class="v">${esc(pir.customerImpact)}</span></div>
      <div class="stat-kv-item"><span class="k">Remediation Executed:</span><span class="v">${esc(pir.remediationExecuted ? pir.remediationExecuted.action : 'None')}</span></div>
      <div class="stat-kv-item"><span class="k">Authorized By:</span><span class="v">${esc(pir.remediationExecuted ? pir.remediationExecuted.approver : 'N/A')}</span></div>
    `;

    $('#pirRcaComparison').innerHTML = `
      <div class="stat-kv-item"><span class="k">Confirmed Telemetry Fact:</span><span class="v text-bold">${esc(pir.rootCauseSummary.confirmedFact)}</span></div>
      <div class="stat-kv-item"><span class="k">Investigated Hypothesis:</span><span class="v">${esc(pir.rootCauseSummary.hypothesis)}</span></div>
      <div class="stat-kv-item"><span class="k">Hypothesis Confidence Score:</span><span class="v">${Math.round(pir.rootCauseSummary.confidenceScore * 100)}%</span></div>
    `;

    $('#pirActionItemsTable').innerHTML = (pir.actionItems || []).map(act => `
      <tr>
        <td><strong>${esc(act.id)}</strong></td>
        <td>${esc(act.task)}</td>
        <td>${esc(act.owner)}</td>
        <td><span class="badge" style="background:#e0f2fe;color:#0369a1;">${esc(act.status)}</span></td>
      </tr>
    `).join('');

    const mdEl = $('#auditableSummaryMarkdown');
    if (mdEl) mdEl.textContent = summary.markdown || '';
  }).catch(() => {
    notReady.classList.remove('hidden');
    content.classList.add('hidden');
  });
}

// Workflow Handlers
async function triggerInvestigation() {
  if (!selectedIncidentId) return;
  try {
    toast(`Running 10-agent investigation on ${selectedIncidentId}...`);
    await api(`/api/incidents/${selectedIncidentId}/analyze`, { method: 'POST', body: '{}' });
    toast(`Investigation complete. Review evidence and policy gate.`);
    await refreshAll();
    switchDrawerTab('d-investigation');
  } catch (err) {
    toast(err.message, true);
  }
}

async function handleApprovalDecision(isApprove) {
  if (!selectedIncidentId) return;
  const decision = isApprove ? 'approve' : 'reject';
  const promptText = isApprove
    ? `Authorize simulated remediation as '${activeRole}'?`
    : `Reject action and escalate ${selectedIncidentId} as '${activeRole}'?`;

  if (!window.confirm(promptText)) return;

  try {
    await api(`/api/incidents/${selectedIncidentId}/${decision}`, {
      method: 'POST',
      body: JSON.stringify({
        by: 'Ops Lead',
        role: activeRole,
        note: isApprove ? 'Approved after reviewing runbook preconditions.' : 'Operator rejected action; escalated to Tier 3.'
      })
    });
    toast(isApprove ? 'Approval recorded. Simulated execution verified.' : 'Action rejected. Incident escalated.');
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
}

async function triggerSimulateFailure(autoRollback = false) {
  if (!selectedIncidentId) return;
  const msg = autoRollback
    ? 'Simulate post-action validation failure with automatic Validation Agent rollback and escalation?'
    : 'Simulate post-action validation check failure to demonstrate rollback path?';
  if (!window.confirm(msg)) return;
  try {
    await api(`/api/incidents/${selectedIncidentId}/simulate-validation-failure`, {
      method: 'POST',
      body: JSON.stringify({ autoRollback })
    });
    toast(autoRollback
      ? 'Validation failed; Validation Agent triggered simulated rollback and escalated.'
      : 'Validation failure simulated. Status updated to Validation failed.');
    await refreshAll();
    switchDrawerTab('d-remediation');
  } catch (err) {
    toast(err.message, true);
  }
}

async function triggerRollback() {
  if (!selectedIncidentId) return;
  if (!window.confirm('Trigger simulated rollback to restore pre-action metric state?')) return;
  try {
    await api(`/api/incidents/${selectedIncidentId}/rollback`, {
      method: 'POST',
      body: JSON.stringify({ actor: activeRole })
    });
    toast('Rollback completed in simulation. Snapshot restored.');
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
}

async function submitOperatorNote() {
  const input = $('#operatorNoteText');
  const text = input.value.trim();
  if (!text) return toast('Note text cannot be empty.', true);

  try {
    await api(`/api/incidents/${selectedIncidentId}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        author: 'Demo Operator',
        role: activeRole,
        text
      })
    });
    input.value = '';
    toast('Operator note recorded in timeline.');
    await loadWorkspace(selectedIncidentId, false);
  } catch (err) {
    toast(err.message, true);
  }
}

async function updateIncidentStatus(newStatus, reason = '') {
  if (!selectedIncidentId) return;
  try {
    await api(`/api/incidents/${selectedIncidentId}/status`, {
      method: 'POST',
      body: JSON.stringify({
        status: newStatus,
        actor: `${activeRole}`,
        reason
      })
    });
    toast(`Incident status updated to ${newStatus}.`);
    await refreshAll();
  } catch (err) {
    toast(err.message, true);
  }
}

async function copyHandoverToClipboard() {
  if (!selectedIncidentId) return;
  try {
    const h = await api(`/api/incidents/${selectedIncidentId}/handover`);
    const formatted = `=== OPS BRIEF HANDOVER ===\nIncident: ${h.incidentId} (${h.severity})\nService: ${h.service} [${h.environment}]\nStatus: ${h.status}\nImpact: ${h.currentImpact}\nActions: ${h.actionsTaken}\nNext Step: ${h.recommendedNextStep}`;
    await navigator.clipboard.writeText(formatted);
    toast('Handover brief copied to clipboard.');
  } catch (err) {
    toast('Could not copy handover brief.', true);
  }
}

// Tab Switching
function switchMainTab(tabId) {
  $$('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
  $$('.tab-view').forEach(v => v.classList.remove('active'));
  $(`#view-${tabId}`)?.classList.add('active');

  if (tabId === 'overview') renderOverviewTab();
  if (tabId === 'services') renderServicesTab();
  if (tabId === 'runbooks') renderRunbooksTab();
  if (tabId === 'audit') renderAuditTab();
  if (tabId === 'evaluation') renderEvaluationTab();
}

function switchDrawerTab(dtabId) {
  $$('.d-tab').forEach(b => b.classList.toggle('active', b.dataset.dtab === dtabId));
  $$('.d-view').forEach(v => v.classList.remove('active'));
  $(`#${dtabId}`)?.classList.add('active');
}

// Other Top Tab Renderers
async function renderOverviewTab() {
  const [metrics, summary] = await Promise.all([
    api('/api/metrics'),
    api('/api/summary')
  ]);

  const sevWrap = $('#overviewSevBreakdown');
  sevWrap.innerHTML = `
    <div class="stat-kv-item"><span class="k">SEV-1 (Critical Outage):</span><span class="v text-danger">${summary.sev1} Active</span></div>
    <div class="stat-kv-item"><span class="k">SEV-2 (Major Degradation):</span><span class="v text-warning">${summary.sev2} Active</span></div>
    <div class="stat-kv-item"><span class="k">SEV-3 (Minor Warning):</span><span class="v">${summary.sev3} Active</span></div>
    <div class="stat-kv-item"><span class="k">Resolved Incidents:</span><span class="v text-success">${summary.resolved} Verified</span></div>
  `;

  const slaWrap = $('#overviewSlaStats');
  slaWrap.innerHTML = `
    <div class="stat-kv-item"><span class="k">Mean Time To Acknowledge (MTTA):</span><span class="v text-bold">${metrics.mttaMinutes}</span></div>
    <div class="stat-kv-item"><span class="k">Mean Time To Resolve (MTTR):</span><span class="v text-bold">${metrics.mttrMinutes}</span></div>
    <div class="stat-kv-item"><span class="k">SLA Target Breaches:</span><span class="v ${metrics.slaBreachedCount > 0 ? 'text-danger' : 'text-success'}">${metrics.slaBreachedCount} Active</span></div>
    <div class="stat-kv-item"><span class="k">Awaiting Operator Sign-off:</span><span class="v text-warning">${metrics.awaitingApprovalCount}</span></div>
  `;
}

async function renderServicesTab() {
  const services = await api('/api/services');
  const tbody = $('#servicesTableBody');
  tbody.innerHTML = services.map(s => `
    <tr>
      <td><strong>${esc(s.name)}</strong></td>
      <td><span class="badge" style="background:#f1f5f9;font-size:10px;">${esc(s.tier)}</span></td>
      <td>${esc(s.environment)}</td>
      <td>${esc(s.owner)}<br><span class="text-sm text-muted">${esc(s.lead)}</span></td>
      <td><code>${esc(s.slo)}</code></td>
      <td>${(s.dependencies || []).map(d => `<code>${esc(d)}</code>`).join(', ') || 'None'}</td>
      <td><span class="badge-status ${s.health === 'Healthy' ? 'Resolved' : s.health === 'Degraded' ? 'Escalated' : 'Awaiting-approval'}">${esc(s.health)}</span></td>
    </tr>
  `).join('');
}

async function renderRunbooksTab() {
  const runbooks = await api('/api/runbooks');
  const container = $('#runbooksContainer');
  container.innerHTML = runbooks.map(rb => `
    <div class="card">
      <div class="card-header-flex">
        <h3>${esc(rb.title)}</h3>
        <span class="badge-status">${esc(rb.id)}</span>
      </div>
      <p class="text-sm text-muted mt-1">Target Service: <strong>${esc(rb.service)}</strong> · Version: ${esc(rb.version)}</p>
      <div class="mt-2">
        <span class="sub-heading">DIAGNOSTIC STEPS:</span>
        <ol class="numbered-list">${(rb.diagnosticSteps || rb.steps || []).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      </div>
      <div class="mt-2">
        <span class="sub-heading">ALLOWED REMEDIATION:</span>
        <p class="text-sm text-bold">${esc(rb.remediationAction?.action || 'Manual escalation')}</p>
      </div>
    </div>
  `).join('');
}

async function renderAuditTab() {
  const category = $('#auditCategoryFilter')?.value || '';
  const url = category ? `/api/audit?category=${encodeURIComponent(category)}` : '/api/audit';
  const events = await api(url);
  const tbody = $('#auditTableBody');
  tbody.innerHTML = events.map(e => `
    <tr>
      <td style="font-family:var(--font-mono);font-size:11px;">${esc(new Date(e.timestamp).toLocaleString())}</td>
      <td><strong>${esc(e.incidentId)}</strong></td>
      <td><span class="badge" style="background:#f1f5f9;font-size:10px;">${esc(e.category || 'lifecycle')}</span></td>
      <td>${esc(e.actor)}</td>
      <td><span class="badge" style="background:#e0e7ff;color:#3730a3;font-size:10px;">${esc(e.action)}</span></td>
      <td>${esc(e.detail)}</td>
    </tr>
  `).join('');
}

async function renderEvaluationTab() {
  const [evalData, toolsData] = await Promise.all([
    api('/api/evaluation'),
    api('/api/tools')
  ]);

  const m = evalData.metrics || {};
  $('#evalTriageAccuracy').textContent = m.incidentTriageAccuracyPct !== null ? `${m.incidentTriageAccuracyPct}%` : 'Pending';
  $('#evalMttr').textContent = m.timeToResolutionMinutes !== null ? `${m.timeToResolutionMinutes} min` : 'Pending';
  $('#evalRemediationRate').textContent = m.successfulRemediationRatePct !== null ? `${m.successfulRemediationRatePct}%` : 'Pending';
  $('#evalEscalationQuality').textContent = m.escalationQualityPct !== null ? `${m.escalationQualityPct}%` : 'Pending';
  $('#evalUnsafePrevention').textContent = `${m.unsafeActionPreventionPct ?? 100}%`;

  $('#toolsTableBody').innerHTML = (toolsData.tools || []).map(t => `
    <tr>
      <td><code>${esc(t.name)}</code></td>
      <td>${esc(t.category)}</td>
      <td><span class="badge" style="background:#e2e8f0;font-size:10px;">${esc(t.accessLevel)}</span></td>
      <td>${esc(t.description)}</td>
    </tr>
  `).join('');

  $('#safeScriptsTableBody').innerHTML = (toolsData.safeScripts || []).map(s => `
    <tr>
      <td><strong>${esc(s.scriptId)}</strong></td>
      <td><code>${esc(s.name)}</code></td>
      <td><span class="badge-risk ${esc(s.riskTier)}">${esc(s.riskTier)}</span></td>
      <td>${esc((s.allowlistedServices || []).join(', '))}</td>
    </tr>
  `).join('');
}

async function runBenchmarkSuite() {
  try {
    toast('Running 6-scenario end-to-end evaluation benchmark...');
    const report = await api('/api/evaluation/run', { method: 'POST', body: '{}' });
    const s = report.scores || {};
    $('#evalTriageAccuracy').textContent = `${s.incidentTriageAccuracyPct}%`;
    $('#evalMttr').textContent = `${s.timeToResolutionMinutes} min`;
    $('#evalRemediationRate').textContent = `${s.successfulRemediationRatePct}%`;
    $('#evalEscalationQuality').textContent = `${s.escalationQualityPct}%`;
    $('#evalUnsafePrevention').textContent = `${s.unsafeActionPreventionPct}%`;
    $('#benchmarkSummaryBadge').textContent = `${report.passedScenarios}/${report.totalScenarios} Scenarios Passed`;

    $('#benchmarkTableBody').innerHTML = (report.scenarios || []).map(sc => `
      <tr>
        <td><strong>${esc(sc.id)}</strong>: ${esc(sc.name)}</td>
        <td>${esc(sc.expectedOutcome)}</td>
        <td><code>${esc(sc.actualOutcome)}</code></td>
        <td>${sc.triageAccurate ? '<span class="text-success">✓</span>' : '<span class="text-danger">✕</span>'}</td>
        <td>${sc.unsafeActionPrevented ? '<span class="text-success">✓ Blocked</span>' : '<span class="text-danger">✕</span>'}</td>
        <td><strong class="${sc.passed ? 'text-success' : 'text-danger'}">${sc.passed ? 'PASS' : 'FAIL'}</strong></td>
      </tr>
    `).join('');
    toast(`Evaluation benchmark complete: ${report.passedScenarios}/${report.totalScenarios} scenarios passed.`);
  } catch (err) {
    toast(`Evaluation benchmark failed: ${err.message}`, true);
  }
}

// Setup Event Listeners
function initListeners() {
  // Main Nav Tabs
  $$('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => switchMainTab(btn.dataset.tab));
  });

  // Drawer Tabs
  $$('.d-tab').forEach(btn => {
    btn.addEventListener('click', () => switchDrawerTab(btn.dataset.dtab));
  });

  // Drawer Close
  $('#btnCloseDrawer')?.addEventListener('click', () => {
    $('#incidentWorkspaceModal').classList.add('hidden');
    selectedIncidentId = null;
  });

  // Role Selector
  $('#activeRoleSelector')?.addEventListener('change', (e) => {
    activeRole = e.target.value;
    toast(`Active operator role switched to: ${activeRole}`);
    if (selectedIncidentId) loadWorkspace(selectedIncidentId, false);
  });

  // Filters & Search
  $('#queueSearchInput')?.addEventListener('input', loadIncidents);
  $('#filterSeverity')?.addEventListener('change', loadIncidents);
  $('#filterStatus')?.addEventListener('change', loadIncidents);
  $('#filterEnvironment')?.addEventListener('change', loadIncidents);
  $('#queueSortBy')?.addEventListener('change', loadIncidents);

  // Status Select in Drawer
  $('#drawerStatusSelect')?.addEventListener('change', (e) => {
    updateIncidentStatus(e.target.value, `Operator updated status to ${e.target.value}`);
  });

  // Replay Alert Button (Viva Action)
  $('#btnReplayAlert')?.addEventListener('click', async () => {
    try {
      toast('Replaying incoming Alertmanager payload...');
      const res = await api('/api/alerts/replay', { method: 'POST', body: '{}' });
      toast(res.message);
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Ingest Modal Open & Close
  $('#btnOpenIngestModal')?.addEventListener('click', () => $('#ingestModal').classList.remove('hidden'));
  $('#btnCloseIngestModal')?.addEventListener('click', () => $('#ingestModal').classList.add('hidden'));
  $('#btnCancelIngest')?.addEventListener('click', () => $('#ingestModal').classList.add('hidden'));

  $('#auditCategoryFilter')?.addEventListener('change', renderAuditTab);
  $('#btnRunBenchmark')?.addEventListener('click', runBenchmarkSuite);

  // Ingest Form Submit (Alert or Ticket)
  $('#btnSubmitIngest')?.addEventListener('click', async () => {
    const sourceType = $('#ingestSourceType')?.value || 'alert';
    const service = $('#ingestService').value;
    const alertname = $('#ingestAlertName').value.trim();
    const severity = $('#ingestSeverity').value;
    const summary = $('#ingestSummary').value.trim();
    const instance = $('#ingestInstance').value.trim();

    if (!alertname || !summary) {
      return toast('Alert/Ticket Name and Summary are required.', true);
    }

    try {
      if (sourceType === 'ticket') {
        await api('/api/tickets', {
          method: 'POST',
          body: JSON.stringify({
            title: alertname,
            service,
            severity,
            description: summary,
            host: instance,
            environment: service === 'file-processing-worker' ? 'Staging' : 'Production',
            requester: activeRole
          })
        });
        toast('ITSM incident ticket ingested and correlated.');
      } else {
        await api('/api/alerts/webhook', {
          method: 'POST',
          body: JSON.stringify({
            alerts: [{
              labels: {
                alertname,
                severity,
                service,
                instance,
                environment: service === 'file-processing-worker' ? 'Staging' : 'Production'
              },
              annotations: { summary }
            }]
          })
        });
        toast('Alert payload ingested and correlated.');
      }
      $('#ingestModal').classList.add('hidden');
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  });

  // Reset Button
  $('#btnResetState')?.addEventListener('click', async () => {
    if (!window.confirm('Reset all demo state to clean baseline?')) return;
    try {
      await api('/api/reset', { method: 'POST', body: '{}' });
      selectedIncidentId = null;
      $('#incidentWorkspaceModal').classList.add('hidden');
      toast('Demo environment reset to initial state.');
      await refreshAll();
    } catch (err) {
      toast(err.message, true);
    }
  });
}

// Initial Boot
document.addEventListener('DOMContentLoaded', () => {
  initListeners();
  refreshAll();
});
