'use strict';

const { iso } = require('../lib/audit');
const { selectScriptForAction } = require('../lib/tools');

/**
 * Agent 07: Execution Agent
 * Executes authorized remediation actions strictly in SIMULATED mode.
 * Captures before/after state snapshots and supports state-restoring simulated rollback.
 */
class ExecutionAgent {
  constructor() {
    this.name = 'Execution Agent';
  }

  execute(incident, isApproved = false, approverRole = 'Incident Commander') {
    if (!incident.analysis) {
      const error = new Error('Cannot execute remediation without prior investigation analysis.');
      error.statusCode = 400;
      throw error;
    }

    const isHigh = incident.analysis.risk === 'HIGH' || incident.analysis.risk === 'HIGH_IMPACT';
    if (isHigh && !isApproved) {
      const error = new Error('Execution blocked: High-impact action requires verified human approval.');
      error.statusCode = 403;
      throw error;
    }

    if (incident.execution && !incident.execution.rollback) {
      const error = new Error('Execution record already exists for this incident.');
      error.statusCode = 409;
      throw error;
    }

    // Capture before snapshot from current metrics and resolve allowlisted automation script
    const beforeSnapshot = (incident.metrics || []).map(m => ({ ...m }));
    const script = selectScriptForAction(incident.analysis.action, incident.service);

    const record = {
      agent: this.name,
      executedAt: iso(),
      action: incident.analysis.action,
      scriptId: script.scriptId,
      scriptName: script.name,
      target: incident.analysis.targetComponent || incident.service,
      scope: incident.analysis.actionScope || 'Bounded remediation',
      mode: 'SIMULATED',
      result: 'SUCCESS',
      approverRole: isApproved ? approverRole : 'N/A (Auto-permitted by Policy)',
      beforeSnapshot,
      detail: `Simulated operational execution completed via allowlisted script ${script.name} (${script.scriptId}). State snapshot captured; no host, database, or external environment was altered.`
    };

    incident.execution = record;
    return record;
  }

  rollback(incident) {
    if (!incident.execution) {
      const error = new Error('No simulated action exists to roll back.');
      error.statusCode = 409;
      throw error;
    }

    if (!incident.validation || incident.validation.passed !== false) {
      const error = new Error('Rollback is available only after an explicit failed validation check.');
      error.statusCode = 409;
      throw error;
    }

    const rollbackRecord = {
      at: iso(),
      result: 'SIMULATED_ROLLBACK',
      restoredState: incident.execution.beforeSnapshot || [],
      detail: 'Simulated rollback completed. Pre-execution metrics snapshot restored in demo environment.'
    };

    incident.execution.rollback = rollbackRecord;
    return rollbackRecord;
  }
}

module.exports = { ExecutionAgent };
