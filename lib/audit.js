'use strict';

const crypto = require('node:crypto');

const AUDIT_CATEGORIES = {
  EVIDENCE: 'evidence',
  DECISION: 'decision',
  TOOL_CALL: 'tool_call',
  APPROVAL: 'approval',
  OUTCOME: 'outcome',
  LIFECYCLE: 'lifecycle'
};

function inferCategory(action = '') {
  const a = String(action).toUpperCase();
  if (a.includes('TOOL_CALL')) return AUDIT_CATEGORIES.TOOL_CALL;
  if (a.includes('APPROVAL')) return AUDIT_CATEGORIES.APPROVAL;
  if (a.includes('CORRELATED') || a.includes('LOGS_ANALYZED') || a.includes('RUNBOOK') || a.includes('RAG')) {
    return AUDIT_CATEGORIES.EVIDENCE;
  }
  if (a.includes('ROOT_CAUSE') || a.includes('RISK') || a.includes('PLAN')) {
    return AUDIT_CATEGORIES.DECISION;
  }
  if (a.includes('EXECUTED') || a.includes('HEALTH_CHECK') || a.includes('RESOLVED') || a.includes('ROLLBACK') || a.includes('ESCALATED')) {
    return AUDIT_CATEGORIES.OUTCOME;
  }
  return AUDIT_CATEGORIES.LIFECYCLE;
}

function iso() {
  return new Date().toISOString();
}

function recordAudit(store, incident, actor, action, detail, options = {}) {
  const category = options.category || inferCategory(action);
  const item = {
    id: crypto.randomUUID ? crypto.randomUUID() : `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: iso(),
    incidentId: incident.id,
    actor: String(actor || 'System').slice(0, 100),
    category,
    action: String(action || 'ACTION').slice(0, 80),
    detail: String(detail || '').slice(0, 1000)
  };

  if (options.metadata && typeof options.metadata === 'object') {
    item.metadata = options.metadata;
  }

  incident.audit = incident.audit || [];
  incident.audit.unshift(item);

  if (store) {
    store.audit = store.audit || [];
    store.audit.unshift(item);
  }

  return item;
}

module.exports = {
  AUDIT_CATEGORIES,
  inferCategory,
  iso,
  recordAudit
};
