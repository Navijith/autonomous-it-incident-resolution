'use strict';

const crypto = require('node:crypto');
const { recordAudit, AUDIT_CATEGORIES, iso } = require('./audit');

/**
 * Enterprise Tool Interface Registry
 * Connects agents to:
 *   1. Monitoring platforms (metrics, logs, health probes)
 *   2. Ticketing systems (ITSM incident & historical ticket sync)
 *   3. Knowledge bases (RAG corpus over runbooks, tickets, system docs)
 *   4. Safe automation scripts (strictly allowlisted, SIMULATED execution)
 *
 * Every tool call is recorded on incident.toolCalls and logged to the immutable audit trail.
 */

const SAFE_AUTOMATION_SCRIPTS = {
  restart_worker_graceful: {
    scriptId: 'SCRIPT-APP-RESTART-01',
    name: 'restart_worker_graceful.sh',
    description: 'Gracefully drains and restarts a single saturated worker container behind the load balancer.',
    riskTier: 'HIGH_IMPACT',
    allowlistedServices: ['checkout-api', 'payment-worker'],
    reversible: true
  },
  terminate_idle_db_sessions: {
    scriptId: 'SCRIPT-DB-IDLE-02',
    name: 'terminate_idle_db_sessions.sql',
    description: 'Terminates verified idle PostgreSQL sessions older than 30 minutes without touching active transactions.',
    riskTier: 'HIGH_IMPACT',
    allowlistedServices: ['orders-db'],
    reversible: false
  },
  prune_staging_tmp_cache: {
    scriptId: 'SCRIPT-DISK-PRUNE-03',
    name: 'prune_staging_tmp_cache.sh',
    description: 'Deletes temporary artifacts older than 24h inside allowlisted non-production /var/tmp/cache.',
    riskTier: 'LOW_RISK',
    allowlistedServices: ['file-processing-worker'],
    reversible: true
  },
  collect_readonly_diagnostics: {
    scriptId: 'SCRIPT-DIAG-RO-00',
    name: 'collect_readonly_diagnostics.sh',
    description: 'Collects read-only thread dumps, queue depth, and health endpoint status without mutating state.',
    riskTier: 'READ_ONLY',
    allowlistedServices: ['*'],
    reversible: true
  }
};

function selectScriptForAction(actionText = '', service = '') {
  const lower = String(actionText).toLowerCase();
  if (/restart.*worker|container|process|service/.test(lower)) return SAFE_AUTOMATION_SCRIPTS.restart_worker_graceful;
  if (/terminate.*session|idle.*session|close.*connection/.test(lower)) return SAFE_AUTOMATION_SCRIPTS.terminate_idle_db_sessions;
  if (/prune.*cache|clean.*tmp|var\/tmp\/cache/.test(lower)) return SAFE_AUTOMATION_SCRIPTS.prune_staging_tmp_cache;
  return { ...SAFE_AUTOMATION_SCRIPTS.collect_readonly_diagnostics, targetService: service };
}

class ToolRegistry {
  constructor() {
    this.definitions = [
      {
        name: 'monitoring.queryTelemetry',
        category: 'monitoring',
        accessLevel: 'READ_ONLY',
        description: 'Queries Prometheus / Datadog / application telemetry logs and metric breaches for an incident.'
      },
      {
        name: 'ticketing.syncAndLookup',
        category: 'ticketing',
        accessLevel: 'READ_ONLY',
        description: 'Connects to ITSM ticketing catalog to inspect correlated alerts/tickets and record triage status.'
      },
      {
        name: 'knowledge.searchCorpus',
        category: 'knowledge_base',
        accessLevel: 'READ_ONLY',
        description: 'Runs grounded RAG retrieval over approved runbooks, historical tickets, system docs, and telemetry.'
      },
      {
        name: 'automation.runSafeScript',
        category: 'safe_automation',
        accessLevel: 'GOVERNED_SIMULATED',
        description: 'Executes an allowlisted, policy-governed automation script strictly in SIMULATED mode.'
      },
      {
        name: 'monitoring.verifyHealthChecks',
        category: 'monitoring',
        accessLevel: 'READ_ONLY',
        description: 'Polls post-remediation health endpoints and SLO thresholds to verify service recovery.'
      }
    ];
  }

  listTools() {
    return {
      tools: this.definitions,
      safeScripts: Object.values(SAFE_AUTOMATION_SCRIPTS)
    };
  }

  /**
   * Invokes a named tool handler and records an auditable tool-call record.
   */
  invoke(toolName, { incident, store, callerAgent = 'Orchestrator', params = {} }, handler) {
    const def = this.definitions.find(d => d.name === toolName) || {
      name: toolName,
      category: 'custom',
      accessLevel: 'READ_ONLY'
    };

    const start = Date.now();
    let result;
    let status = 'SUCCESS';
    let errorMessage = null;

    try {
      result = handler();
    } catch (err) {
      status = 'FAILED';
      errorMessage = err.message;
      throw err;
    } finally {
      const durationMs = Math.max(1, Date.now() - start);
      const outputSummary = status === 'SUCCESS'
        ? (result && result.toolSummary) || `${toolName} completed successfully.`
        : `Failed: ${errorMessage}`;

      const record = {
        id: crypto.randomUUID ? crypto.randomUUID() : `tc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: iso(),
        tool: def.name,
        category: def.category,
        accessLevel: def.accessLevel,
        mode: def.accessLevel === 'GOVERNED_SIMULATED' ? 'SIMULATED' : 'READ_ONLY',
        callerAgent,
        params,
        status,
        durationMs,
        outputSummary
      };

      if (incident) {
        incident.toolCalls = incident.toolCalls || [];
        incident.toolCalls.push(record);
        recordAudit(
          store,
          incident,
          callerAgent,
          `TOOL_CALL:${def.name}`,
          `${outputSummary} [mode=${record.mode}, duration=${durationMs}ms]`,
          { category: AUDIT_CATEGORIES.TOOL_CALL, metadata: { tool: def.name, status, mode: record.mode } }
        );
      }
    }

    return result;
  }
}

module.exports = {
  ToolRegistry,
  SAFE_AUTOMATION_SCRIPTS,
  selectScriptForAction
};
