'use strict';

const crypto = require('node:crypto');
const { iso } = require('./audit');

/**
 * Alert & Ticket Intake and Correlation Engine
 * Implements deterministic fingerprinting and time-window correlation
 * compatible with Alertmanager JSON payloads and ITSM incident tickets.
 */

function generateFingerprint(service, environment, instance) {
  const normService = String(service || '').trim().toLowerCase();
  const normEnv = String(environment || 'Production').trim().toLowerCase();
  const normInst = String(instance || 'primary').trim().toLowerCase();
  return `${normService}:${normEnv}:${normInst}`;
}

function mapAlertSeverity(rawSeverity) {
  const s = String(rawSeverity || '').toLowerCase();
  if (s === 'critical' || s === 'page' || s === 'sev1' || s === 'sev-1' || s === 'p1') return 'SEV-1';
  if (s === 'error' || s === 'high' || s === 'major' || s === 'sev2' || s === 'sev-2' || s === 'p2') return 'SEV-2';
  if (s === 'warning' || s === 'warn' || s === 'minor' || s === 'sev3' || s === 'sev-3' || s === 'p3') return 'SEV-3';
  return 'SEV-4';
}

function validateAlertPayload(body) {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a valid JSON object.');
  }
  const alerts = Array.isArray(body.alerts) ? body.alerts : [body];
  if (alerts.length === 0) {
    throw new Error('Payload contains no alert items.');
  }
  for (const a of alerts) {
    if (!a || typeof a !== 'object') {
      throw new Error('Alert item must be an object.');
    }
    const labels = a.labels || {};
    if (!labels.alertname && !a.name) {
      throw new Error("Alert missing required field 'labels.alertname'.");
    }
    if (!labels.service && !a.service) {
      throw new Error("Alert missing required field 'labels.service'.");
    }
  }
  return alerts;
}

function validateTicketPayload(body) {
  if (!body || typeof body !== 'object') {
    const err = new Error('Ticket payload must be a valid JSON object.');
    err.statusCode = 400;
    throw err;
  }
  if (!body.title || !String(body.title).trim()) {
    const err = new Error("Ticket missing required field 'title'.");
    err.statusCode = 400;
    throw err;
  }
  if (!body.service || !String(body.service).trim()) {
    const err = new Error("Ticket missing required field 'service'.");
    err.statusCode = 400;
    throw err;
  }
  return body;
}

function _upsertIncidentSignal({
  sourceType,
  sourceName,
  signalName,
  title,
  service,
  environment,
  instance,
  severity,
  summary,
  value,
  timestamp,
  region,
  extraLogs = [],
  ticketRef = null
}, store) {
  const fingerprint = generateFingerprint(service, environment, instance);
  const now = new Date(timestamp).getTime();

  // Group into an open incident with matching fingerprint within a 4-hour window
  const existingIncident = (store.incidents || []).find(i => {
    if (['Resolved', 'Closed'].includes(i.status)) return false;
    if (i.fingerprint !== fingerprint) return false;
    const incCreated = new Date(i.createdAt).getTime();
    return Math.abs(now - incCreated) < 4 * 60 * 60 * 1000;
  });

  const formattedTime = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const signalRecord = {
    id: `alt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    source: sourceName,
    name: signalName,
    value: value || 'threshold exceeded',
    time: formattedTime,
    timestamp,
    service,
    instance,
    environment,
    summary
  };

  if (existingIncident) {
    existingIncident.alerts = existingIncident.alerts || [];
    existingIncident.alerts.push(signalRecord);
    existingIncident.alertCount = existingIncident.alerts.length;
    existingIncident.lastUpdated = iso();
    if (ticketRef) {
      existingIncident.ticketRefs = existingIncident.ticketRefs || [];
      existingIncident.ticketRefs.push(ticketRef);
    }

    existingIncident.timeline = existingIncident.timeline || [];
    existingIncident.timeline.unshift({
      id: crypto.randomUUID ? crypto.randomUUID() : `tl-${Date.now()}`,
      time: iso(),
      type: sourceType === 'ticket' ? 'TICKET_CORRELATED' : 'ALERT_CORRELATED',
      actor: sourceType === 'ticket' ? 'ITSM Ticket Intake' : 'Alert Ingestion Engine',
      text: `Correlated incoming ${sourceType} '${signalName}' from ${sourceName} with existing incident (Fingerprint: ${fingerprint}).`
    });

    return {
      action: 'CORRELATED',
      incidentId: existingIncident.id,
      fingerprint,
      alertCount: existingIncident.alertCount,
      incident: existingIncident
    };
  }

  const nextNum = 1000 + (store.incidents?.length || 0) + 1;
  const newId = `INC-${nextNum}`;

  const slaMinutes = severity === 'SEV-1' ? 15 : severity === 'SEV-2' ? 30 : severity === 'SEV-3' ? 60 : 120;
  const slaTargetTime = new Date(new Date(timestamp).getTime() + slaMinutes * 60000).toISOString();

  const logs = extraLogs.length > 0
    ? extraLogs
    : [
        `${formattedTime} WARN  [${service}] ${sourceType === 'ticket' ? 'ITSM ticket' : 'Alert'} condition registered on ${instance}`,
        `${formattedTime} ERROR [${service}] ${summary}`
      ];

  const newIncident = {
    id: newId,
    sourceType,
    ticketRefs: ticketRef ? [ticketRef] : [],
    fingerprint,
    title: title || `${service}: ${signalName} detected on ${instance}`,
    service,
    environment,
    region: region || 'us-east-1',
    host: instance,
    severity,
    status: 'New',
    ownerTeam: `${service} Operations`,
    assignedTo: 'Unassigned',
    impact: summary,
    detectedAt: timestamp,
    createdAt: timestamp,
    lastUpdated: timestamp,
    slaMinutes,
    slaTargetTime,
    alerts: [signalRecord],
    alertCount: 1,
    logs,
    metrics: [
      { name: signalName, observed: signalRecord.value, threshold: 'SLA Limit', time: formattedTime, status: 'BREACH' }
    ],
    timeline: [
      {
        id: crypto.randomUUID ? crypto.randomUUID() : `tl-${Date.now()}`,
        time: timestamp,
        type: 'INCIDENT_CREATED',
        actor: sourceType === 'ticket' ? 'ITSM Ticket Intake' : 'Alert Ingestion Engine',
        text: `Incident automatically created from ${sourceType} '${signalName}' (${severity}) on ${service}.`
      }
    ],
    notes: [],
    analysis: null,
    approval: null,
    execution: null,
    validation: null,
    toolCalls: [],
    documentation: null,
    audit: []
  };

  store.incidents = store.incidents || [];
  store.incidents.unshift(newIncident);

  return {
    action: 'CREATED',
    incidentId: newId,
    fingerprint,
    alertCount: 1,
    incident: newIncident
  };
}

function processIncomingAlert(rawAlert, store) {
  const labels = rawAlert.labels || {};
  const annotations = rawAlert.annotations || {};
  const alertName = labels.alertname || rawAlert.name || 'UnknownAlert';
  const service = labels.service || rawAlert.service || 'infrastructure';
  const environment = labels.environment || rawAlert.environment || 'Production';
  const instance = labels.instance || rawAlert.instance || rawAlert.host || 'node-01';
  const severity = mapAlertSeverity(labels.severity || rawAlert.severity);
  const summary = annotations.summary || annotations.description || rawAlert.description || `${alertName} firing on ${service}`;
  const timestamp = rawAlert.startsAt || rawAlert.time || iso();

  return _upsertIncidentSignal({
    sourceType: 'alert',
    sourceName: labels.source || rawAlert.source || 'Prometheus / Alertmanager',
    signalName: alertName,
    title: `${service}: ${alertName} detected on ${instance}`,
    service,
    environment,
    instance,
    severity,
    summary,
    value: rawAlert.value || labels.value || 'threshold exceeded',
    timestamp,
    region: labels.region || 'us-east-1'
  }, store);
}

function processIncomingTicket(rawTicket, store) {
  const ticket = validateTicketPayload(rawTicket);
  const service = String(ticket.service).trim();
  const environment = ticket.environment || 'Production';
  const instance = ticket.host || ticket.instance || 'primary';
  const severity = mapAlertSeverity(ticket.severity || 'SEV-2');
  const ticketKey = ticket.ticketKey || `ITSM-${Math.floor(1000 + Math.random() * 9000)}`;
  const summary = ticket.description || ticket.title;
  const timestamp = ticket.createdAt || iso();

  return _upsertIncidentSignal({
    sourceType: 'ticket',
    sourceName: ticket.system || 'Enterprise ITSM (Jira / ServiceNow)',
    signalName: ticketKey,
    title: String(ticket.title).trim(),
    service,
    environment,
    instance,
    severity,
    summary,
    value: `Ticket ${ticketKey} (${ticket.requester || 'Operations'})`,
    timestamp,
    region: ticket.region || 'us-east-1',
    extraLogs: Array.isArray(ticket.logs) ? ticket.logs : [],
    ticketRef: {
      ticketKey,
      requester: ticket.requester || 'Operations Desk',
      receivedAt: timestamp
    }
  }, store);
}

module.exports = {
  generateFingerprint,
  mapAlertSeverity,
  validateAlertPayload,
  validateTicketPayload,
  processIncomingAlert,
  processIncomingTicket
};
