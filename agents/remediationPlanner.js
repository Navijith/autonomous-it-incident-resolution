'use strict';

/**
 * Agent 05: Remediation Planning Agent
 * Prepares a bounded, non-destructive remediation action plan with explicit scope,
 * preconditions check, and expected recovery thresholds.
 */
class RemediationPlanningAgent {
  constructor() {
    this.name = 'Remediation Planning Agent';
  }

  plan(incident, rootCauseResult, knowledgeResult) {
    const runbookAction = knowledgeResult?.runbook?.remediationAction;

    if (runbookAction) {
      return {
        name: this.name,
        action: runbookAction.action,
        target: runbookAction.target,
        scope: runbookAction.scope || 'Bounded strictly to affected component in accordance with runbook guidelines.',
        rationale: runbookAction.rationale,
        expected: runbookAction.expectedOutcome,
        preconditions: knowledgeResult.runbook.preconditions || [],
        risk: runbookAction.risk || 'HIGH_IMPACT',
        result: `Remediation action prepared: ${runbookAction.action}.`
      };
    }

    // Default fallback if no runbook matched
    const isStaging = incident.environment === 'Staging';
    const text = (incident.title || '').toLowerCase();

    let action, target, scope, rationale, expected, risk;

    if (text.includes('disk') || text.includes('tmp') || text.includes('cache')) {
      action = 'Prune expired temporary files from allowlisted /var/tmp/cache directory';
      target = `${incident.service} /var/tmp/cache`;
      scope = 'Deletes only expired cached rendering artifacts older than 24 hours in allowlisted staging directory; zero production files or application code touched.';
      rationale = 'Standard automated maintenance within staging policy allowlist. Reversible and bounded.';
      expected = 'Filesystem usage on `/var/tmp` falls below 60%, and temporary directory usage drops by at least 8 GB.';
      risk = isStaging ? 'LOW_RISK' : 'HIGH_IMPACT';
    } else if (text.includes('database') || text.includes('connection')) {
      action = 'Terminate verified stale idle database sessions exceeding 30-minute idle threshold';
      target = `${incident.service} idle connection pool`;
      scope = 'Terminates exclusively idle sessions with state "idle" older than 30m; active transactions and replica connections are untouched.';
      rationale = 'Closing database connections in production can affect pool stability if client reconnect logic is unthrottled. Requires Incident Commander approval.';
      expected = 'Pool utilization decreases below 80%, connection acquisition latency falls below 1.0s, and order queries resume normal latency.';
      risk = 'HIGH_IMPACT';
    } else {
      action = `Initiate read-only diagnostics and page on-call SRE for ${incident.service}`;
      target = incident.service;
      scope = 'Read-only diagnostic inspection; zero system state mutation.';
      rationale = 'No approved runbook found for automated remediation; manual SRE intervention required.';
      expected = 'Triage completed and incident handed over to primary engineering team.';
      risk = 'READ_ONLY';
    }

    return {
      name: this.name,
      action,
      target,
      scope,
      rationale,
      expected,
      preconditions: ['Confirm monitoring signals are active', 'Verify operator permissions'],
      risk,
      result: `Remediation action prepared under default policy bounds: ${action}.`
    };
  }
}

module.exports = { RemediationPlanningAgent };
