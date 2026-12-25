'use strict';

const { STATES } = require('../lib/stateMachine');
const { iso } = require('../lib/audit');

/**
 * Agent 09: Incident Documentation Agent
 * Synthesizes Shift Handovers, Post-Incident Reviews (PIRs), and
 * complete Auditable Incident Summaries covering evidence, RAG citations,
 * tool calls, policy decisions, human approvals, and verified outcomes.
 */
class IncidentDocumentationAgent {
  constructor() {
    this.name = 'Incident Documentation Agent';
  }

  generateHandover(incident) {
    return {
      agent: this.name,
      generatedAt: iso(),
      incidentId: incident.id,
      title: incident.title,
      severity: incident.severity,
      status: incident.status,
      service: incident.service,
      environment: incident.environment,
      ownerTeam: incident.ownerTeam,
      detectedAt: incident.detectedAt,
      currentImpact: incident.impact || 'Service degradation active',
      evidenceSummary: `${(incident.alerts || []).length} correlated signal(s), ${(incident.logs || []).length} log line(s), ${(incident.analysis?.ragCitations || []).length} grounded citation(s)`,
      actionsTaken: incident.execution ? `${incident.execution.action} [${incident.execution.mode}]` : 'None executed',
      pendingApprovals: incident.status === STATES.AWAITING_APPROVAL ? incident.analysis?.action : 'None',
      recommendedNextStep: incident.status === STATES.RESOLVED
        ? 'Conduct Post-Incident Review and verify long-term SLO stability.'
        : incident.status === STATES.AWAITING_APPROVAL
        ? 'Review remediation plan with Incident Commander for approval sign-off.'
        : incident.status === STATES.ESCALATED
        ? 'Engage secondary SRE lead on bridge for architecture-level triage.'
        : 'Run multi-agent investigation to complete telemetry correlation.'
    };
  }

  generatePIR(incident) {
    if (incident.status !== STATES.RESOLVED && incident.status !== STATES.ESCALATED && incident.status !== STATES.CLOSED) {
      const error = new Error('Post-Incident Review is only available for Resolved, Escalated, or Closed incidents.');
      error.statusCode = 409;
      throw error;
    }

    const durationMinutes = Math.max(
      1,
      Math.round((new Date(incident.lastUpdated || Date.now()).getTime() - new Date(incident.detectedAt || incident.createdAt).getTime()) / 60000)
    );

    return {
      agent: this.name,
      generatedAt: iso(),
      incidentId: incident.id,
      title: incident.title,
      service: incident.service,
      environment: incident.environment,
      severity: incident.severity,
      detectedAt: incident.detectedAt,
      resolvedAt: incident.validation?.checkedAt || incident.lastUpdated,
      totalDurationMinutes: durationMinutes,
      customerImpact: incident.impact,
      rootCauseSummary: {
        confirmedFact: incident.logs?.find(l => l.includes('ERROR') || l.includes('WARN')) || 'Confirmed telemetry threshold breach',
        hypothesis: incident.analysis?.rootCause || 'Investigated anomalous telemetry pattern',
        confidenceScore: incident.analysis?.confidence || 0.85,
        groundedSources: (incident.analysis?.ragCitations || []).map(c => `${c.sourceType}:${c.id}`)
      },
      remediationExecuted: incident.execution ? {
        action: incident.execution.action,
        mode: incident.execution.mode,
        executedAt: incident.execution.executedAt,
        approver: incident.approval ? `${incident.approval.by} (${incident.approval.role})` : 'Policy Engine',
        rollback: incident.execution.rollback || null
      } : null,
      validationOutcome: incident.validation ? {
        passed: incident.validation.passed,
        checks: incident.validation.checks,
        summary: incident.validation.summary
      } : null,
      actionItems: [
        { id: 'ACT-1', task: `Update health check timeout thresholds for ${incident.service}`, owner: incident.ownerTeam, status: 'Open' },
        { id: 'ACT-2', task: 'Add automated circuit breaker on retry loop to prevent CPU spikes', owner: incident.ownerTeam, status: 'Open' }
      ]
    };
  }

  /**
   * Produces a complete auditable summary linking evidence, decisions, tool calls,
   * approvals, validation checks, and final outcome.
   */
  generateSummary(incident) {
    const toolCalls = incident.toolCalls || [];
    const auditTrail = incident.audit || [];
    const citations = incident.analysis?.ragCitations || [];

    const summary = {
      agent: this.name,
      generatedAt: iso(),
      incidentId: incident.id,
      title: incident.title,
      service: incident.service,
      environment: incident.environment,
      severity: incident.severity,
      status: incident.status,
      evidence: {
        correlatedAlerts: (incident.alerts || []).length,
        logLinesAnalyzed: (incident.logs || []).length,
        ragCitationsCount: citations.length,
        citations
      },
      decision: incident.analysis ? {
        rootCause: incident.analysis.rootCause,
        confidence: incident.analysis.confidence,
        confidenceBand: incident.analysis.confidenceBand,
        plannedAction: incident.analysis.action,
        riskTier: incident.analysis.risk,
        policyRule: incident.analysis.policy,
        rationale: incident.analysis.rationale
      } : null,
      toolCalls: toolCalls.map(tc => ({
        id: tc.id,
        tool: tc.tool,
        mode: tc.mode,
        callerAgent: tc.callerAgent,
        status: tc.status,
        durationMs: tc.durationMs,
        outputSummary: tc.outputSummary
      })),
      approval: incident.approval || { required: incident.analysis?.risk === 'HIGH_IMPACT', status: 'N/A' },
      outcome: {
        execution: incident.execution ? {
          action: incident.execution.action,
          mode: incident.execution.mode,
          result: incident.execution.result,
          rollback: incident.execution.rollback || null
        } : null,
        validation: incident.validation ? {
          passed: incident.validation.passed,
          summary: incident.validation.summary
        } : null,
        auditEntriesCount: auditTrail.length
      }
    };

    summary.markdown = [
      `# Auditable Incident Summary — ${incident.id}`,
      `**Title:** ${incident.title}`,
      `**Service / Env:** ${incident.service} (${incident.environment}) | **Severity:** ${incident.severity} | **Status:** ${incident.status}`,
      ``,
      `## 1. Evidence & Grounded Retrieval (${citations.length} citations)`,
      `- Correlated Alerts: ${(incident.alerts || []).length} | Logs Analyzed: ${(incident.logs || []).length}`,
      ...citations.slice(0, 6).map(c => `- [${c.sourceType}] **${c.id}**: ${c.title}`),
      ``,
      `## 2. Root Cause & Policy Decision`,
      incident.analysis
        ? `- **Hypothesis (${Math.round(incident.analysis.confidence * 100)}%):** ${incident.analysis.rootCause}\n- **Planned Action:** ${incident.analysis.action}\n- **Risk / Policy:** ${incident.analysis.risk} (${incident.analysis.policy})`
        : `- Investigation not yet executed.`,
      ``,
      `## 3. Tool Calls (${toolCalls.length})`,
      ...(toolCalls.length > 0
        ? toolCalls.map(tc => `- \`${tc.tool}\` (${tc.mode}, ${tc.status}) by ${tc.callerAgent}: ${tc.outputSummary}`)
        : ['- No tool calls recorded yet.']),
      ``,
      `## 4. Approval & Outcome`,
      `- **Approval:** ${incident.approval ? `${incident.approval.approved ? 'GRANTED' : 'DENIED'} by ${incident.approval.by} (${incident.approval.role})` : 'Not required / pending'}`,
      `- **Execution:** ${incident.execution ? `${incident.execution.action} [${incident.execution.mode}]` : 'None executed'}`,
      `- **Validation:** ${incident.validation ? `${incident.validation.passed ? 'PASSED' : 'FAILED'} — ${incident.validation.summary}` : 'Not validated'}`,
      `- **Rollback:** ${incident.execution?.rollback ? `${incident.execution.rollback.result} at ${incident.execution.rollback.at}` : 'None'}`
    ].join('\n');

    return summary;
  }
}

module.exports = { IncidentDocumentationAgent };
