'use strict';

const crypto = require('node:crypto');
const { STATES, assertTransition } = require('../lib/stateMachine');
const { recordAudit, AUDIT_CATEGORIES, iso } = require('../lib/audit');
const { ToolRegistry, selectScriptForAction } = require('../lib/tools');
const { AlertCorrelationAgent } = require('./alertCorrelation');
const { LogAnalysisAgent } = require('./logAnalysis');
const { KnowledgeRetrievalAgent } = require('./knowledgeRetrieval');
const { RootCauseAnalysisAgent } = require('./rootCause');
const { RemediationPlanningAgent } = require('./remediationPlanner');
const { PolicyGateAgent } = require('./policyGate');
const { ExecutionAgent } = require('./executionAgent');
const { ValidationAgent } = require('./validationAgent');
const { IncidentDocumentationAgent } = require('./incidentDocumentation');
const { LLMAdapter } = require('../llm/adapter');

/**
 * Agent 00: Orchestrator Agent
 * Enterprise Operations Control Plane. Coordinates specialist agents, invokes governed
 * tool interfaces, enforces NOC lifecycle & role-based approval gates, and maintains
 * immutable auditability and incident documentation.
 */
class OrchestratorAgent {
  constructor(options = {}) {
    this.name = 'Orchestrator Agent';
    this.toolRegistry = options.toolRegistry || new ToolRegistry();
    this.alertAgent = options.alertAgent || new AlertCorrelationAgent();
    this.logAgent = options.logAgent || new LogAnalysisAgent();
    this.knowledgeAgent = options.knowledgeAgent || new KnowledgeRetrievalAgent();
    this.llmAdapter = options.llmAdapter || new LLMAdapter();
    this.rootCauseAgent = options.rootCauseAgent || new RootCauseAnalysisAgent(this.llmAdapter);
    this.plannerAgent = options.plannerAgent || new RemediationPlanningAgent();
    this.policyAgent = options.policyAgent || new PolicyGateAgent();
    this.executionAgent = options.executionAgent || new ExecutionAgent();
    this.validationAgent = options.validationAgent || new ValidationAgent();
    this.documentationAgent = options.documentationAgent || new IncidentDocumentationAgent();
  }

  addTimelineEvent(incident, type, actor, text) {
    incident.timeline = incident.timeline || [];
    incident.timeline.unshift({
      id: crypto.randomUUID ? crypto.randomUUID() : `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      time: iso(),
      type,
      actor: String(actor || 'NOC Automation'),
      text: String(text || '')
    });
  }

  /**
   * Runs end-to-end investigation workflow
   */
  async analyze(incident, store) {
    if (incident.status === STATES.RESOLVED || incident.status === STATES.CLOSED) {
      const error = new Error(`Incident '${incident.id}' is already ${incident.status}. Reset demo state or create a new incident to investigate.`);
      error.statusCode = 409;
      throw error;
    }

    assertTransition(incident.status, STATES.INVESTIGATING);
    incident.status = STATES.INVESTIGATING;
    incident.lastUpdated = iso();
    incident.toolCalls = incident.toolCalls || [];

    this.addTimelineEvent(incident, 'INVESTIGATION_STARTED', 'Orchestrator', 'Initiated evidence collection across alerts, telemetry logs, historical tickets, system docs, and approved runbooks.');
    recordAudit(store, incident, 'Orchestrator', 'INVESTIGATION_STARTED', 'Incident triage workflow initiated.', { category: AUDIT_CATEGORIES.LIFECYCLE });

    // 1. Alert Correlation (via ticketing/monitoring tool interface)
    const alertResult = this.toolRegistry.invoke(
      'ticketing.syncAndLookup',
      { incident, store, callerAgent: this.alertAgent.name, params: { incidentId: incident.id, service: incident.service } },
      () => {
        const res = this.alertAgent.correlate(incident);
        return { ...res, toolSummary: `${res.correlatedAlertCount} alert/ticket signal(s) correlated.` };
      }
    );
    recordAudit(store, incident, alertResult.name, 'ALERTS_CORRELATED', `${alertResult.correlatedAlertCount} alert events grouped.`, { category: AUDIT_CATEGORIES.EVIDENCE });

    // 2. Log & Telemetry Analysis (via monitoring tool interface)
    const logResult = this.toolRegistry.invoke(
      'monitoring.queryTelemetry',
      { incident, store, callerAgent: this.logAgent.name, params: { service: incident.service, host: incident.host } },
      () => {
        const res = this.logAgent.analyze(incident);
        return { ...res, toolSummary: `Scanned ${(incident.logs || []).length} logs (${res.errorCount} ERROR, ${res.warnCount} WARN).` };
      }
    );
    recordAudit(store, incident, logResult.name, 'LOGS_ANALYZED', `${(incident.logs || []).length} telemetry log lines reviewed.`, { category: AUDIT_CATEGORIES.EVIDENCE });

    // 3. RAG Knowledge Retrieval across Runbooks, Historical Tickets, System Docs, Telemetry
    const knowledgeResult = this.toolRegistry.invoke(
      'knowledge.searchCorpus',
      { incident, store, callerAgent: this.knowledgeAgent.name, params: { service: incident.service } },
      () => {
        const res = this.knowledgeAgent.retrieve(incident);
        return { ...res, toolSummary: res.summary };
      }
    );
    if (knowledgeResult.runbook) {
      recordAudit(store, incident, knowledgeResult.name, 'RUNBOOK_RETRIEVED', `Matched runbook ${knowledgeResult.runbook.id} v${knowledgeResult.runbook.version || '1.0'} + ${(knowledgeResult.historicalTickets || []).length} ticket(s) + ${(knowledgeResult.systemDocs || []).length} system doc(s).`, { category: AUDIT_CATEGORIES.EVIDENCE });
    } else {
      recordAudit(store, incident, knowledgeResult.name, 'RUNBOOK_NOT_FOUND', 'No approved runbook matched incident symptoms.', { category: AUDIT_CATEGORIES.EVIDENCE });
    }

    // 4. Root Cause Analysis
    const rootCauseResult = await this.rootCauseAgent.analyze(incident, logResult, knowledgeResult);
    recordAudit(store, incident, rootCauseResult.name, 'ROOT_CAUSE_GENERATED', rootCauseResult.hypothesis, { category: AUDIT_CATEGORIES.DECISION });

    // 5. Remediation Planning
    const planResult = this.plannerAgent.plan(incident, rootCauseResult, knowledgeResult);

    // 6. Policy & Risk Evaluation
    const policyResult = this.policyAgent.evaluate(planResult, incident);
    recordAudit(store, incident, policyResult.name, 'RISK_CLASSIFIED', `Action classified as ${policyResult.risk} (${policyResult.policy}) for ${incident.environment}.`, { category: AUDIT_CATEGORIES.DECISION });

    // Compile shared analysis object
    incident.analysis = {
      completedAt: iso(),
      agents: [
        { name: alertResult.name, result: alertResult.result },
        { name: logResult.name, result: logResult.result },
        { name: knowledgeResult.name, result: knowledgeResult.result },
        { name: rootCauseResult.name, result: rootCauseResult.result },
        { name: planResult.name, result: planResult.result },
        { name: this.documentationAgent.name, result: 'Prepared auditable evidence, tool-call trace, and handover documentation.' }
      ],
      correlatedAlertCount: alertResult.correlatedAlertCount,
      evidence: logResult.evidence.slice(0, 5).map(e => ({
        source: e.source,
        line: e.line,
        level: e.level,
        relevance: e.relevance
      })),
      runbook: knowledgeResult.runbook ? {
        id: knowledgeResult.runbook.id,
        version: knowledgeResult.runbook.version || '1.0',
        title: knowledgeResult.runbook.title,
        owner: knowledgeResult.runbook.owner || 'SRE Team',
        steps: knowledgeResult.runbook.steps || knowledgeResult.runbook.diagnosticSteps || [],
        diagnosticSteps: knowledgeResult.runbook.diagnosticSteps || [],
        preconditions: knowledgeResult.runbook.preconditions || [],
        rollbackProcedure: knowledgeResult.runbook.rollbackProcedure || 'Escalate to Tier 3 engineering.'
      } : {
        id: 'NONE',
        version: 'N/A',
        title: 'No approved runbook found',
        owner: 'NOC Engineering',
        steps: ['No approved automated steps available. Escalate to primary on-call SRE.'],
        diagnosticSteps: ['Collect verbose heap and network diagnostics'],
        preconditions: ['Manual verification required'],
        rollbackProcedure: 'Engage platform engineering.'
      },
      historicalTickets: knowledgeResult.historicalTickets || [],
      systemDocs: knowledgeResult.systemDocs || [],
      telemetrySignals: knowledgeResult.telemetrySignals || [],
      ragCitations: knowledgeResult.citations || [],
      rootCause: rootCauseResult.hypothesis,
      confidence: rootCauseResult.confidenceScore,
      confidenceBand: rootCauseResult.confidenceBand,
      evidenceFor: rootCauseResult.evidenceFor || [],
      evidenceAgainst: rootCauseResult.evidenceAgainst || [],
      nextVerificationSteps: rootCauseResult.nextVerificationSteps || [],
      evidenceReferences: rootCauseResult.evidenceFor || [],
      action: planResult.action,
      actionScope: planResult.scope,
      preconditions: planResult.preconditions || [],
      risk: policyResult.risk,
      rationale: policyResult.rationale,
      expected: planResult.expected,
      policy: policyResult.policy,
      requiredRoles: policyResult.requiredRoles || ['Incident Commander'],
      llmProvider: this.llmAdapter.getProviderName(),
      note: 'Operational decision-support prototype. Evidence and remediation actions are grounded in local telemetry, historical tickets, system docs, and approved runbooks.'
    };

    const isHigh = policyResult.risk === 'HIGH' || policyResult.risk === 'HIGH_IMPACT';
    const isReadOnly = policyResult.risk === 'READ_ONLY' || (knowledgeResult.runbook === null && policyResult.risk !== 'LOW_RISK');

    if (isHigh) {
      assertTransition(incident.status, STATES.AWAITING_APPROVAL);
      incident.status = STATES.AWAITING_APPROVAL;
      incident.approval = null;
      this.addTimelineEvent(
        incident,
        'APPROVAL_REQUIRED',
        'Risk & Policy Gate',
        `High-impact action '${planResult.action}' requires operator approval from: ${(policyResult.requiredRoles || []).join(', ')}.`
      );
      recordAudit(store, incident, policyResult.name, 'HUMAN_APPROVAL_REQUIRED', 'High-impact remediation blocked until explicit human operator authorization.', { category: AUDIT_CATEGORIES.APPROVAL });
    } else if (isReadOnly && !knowledgeResult.runbook) {
      // Unmatched incident with read-only diagnostics: escalate safely without fabricating automated remediation
      assertTransition(incident.status, STATES.ESCALATED);
      incident.status = STATES.ESCALATED;
      this.addTimelineEvent(
        incident,
        'ESCALATED_UNMATCHED',
        'Risk & Policy Gate',
        'No approved runbook matched; executed read-only diagnostics and escalated to on-call SRE.'
      );
      recordAudit(store, incident, 'Orchestrator', 'INCIDENT_ESCALATED', 'No approved runbook found; escalated safely after read-only triage.', { category: AUDIT_CATEGORIES.OUTCOME });
    } else {
      // Low risk: proceed with policy-permitted simulated execution & validation
      this.addTimelineEvent(
        incident,
        'AUTO_REMEDIATION_ALLOWED',
        'Risk & Policy Gate',
        `Action '${planResult.action}' permitted for simulated execution under policy allowlist (${incident.environment}).`
      );
      this._executeAndValidate(incident, store, false, 'Policy Engine');
    }

    incident.documentation = this.documentationAgent.generateSummary(incident);
    return incident;
  }

  /**
   * Approves a high-impact action with role-based permission verification
   */
  approve(incident, store, { by = 'Demo Operator', role = 'Incident Commander', note = 'Approved for controlled demo execution.' } = {}) {
    if (!incident.analysis || (incident.analysis.risk !== 'HIGH' && incident.analysis.risk !== 'HIGH_IMPACT') || incident.status !== STATES.AWAITING_APPROVAL) {
      const error = new Error('This incident is not awaiting high-impact operational approval.');
      error.statusCode = 409;
      throw error;
    }

    if (!this.policyAgent.isAuthorizedToApprove(role, incident)) {
      const error = new Error(`Role '${role}' is not authorized to approve high-impact actions in ${incident.environment}. Requires: ${incident.analysis.requiredRoles?.join(' or ') || 'Incident Commander'}.`);
      error.statusCode = 403;
      throw error;
    }

    if (incident.approval && incident.approval.approved) {
      const error = new Error('Approval has already been executed for this incident.');
      error.statusCode = 409;
      throw error;
    }

    assertTransition(incident.status, STATES.MITIGATING);
    incident.status = STATES.MITIGATING;
    incident.lastUpdated = iso();

    incident.approval = {
      approved: true,
      by: String(by).slice(0, 80),
      role: String(role).slice(0, 50),
      at: iso(),
      note: String(note).slice(0, 300)
    };

    this.addTimelineEvent(
      incident,
      'APPROVAL_GRANTED',
      `${incident.approval.by} (${incident.approval.role})`,
      `Remediation approved: ${incident.approval.note}`
    );
    recordAudit(store, incident, `${incident.approval.by} (${incident.approval.role})`, 'HUMAN_APPROVAL_GRANTED', incident.approval.note, { category: AUDIT_CATEGORIES.APPROVAL });

    this._executeAndValidate(incident, store, true, incident.approval.role);
    incident.documentation = this.documentationAgent.generateSummary(incident);
    return incident;
  }

  /**
   * Rejects high-impact action and escalates incident without execution
   */
  reject(incident, store, { by = 'Demo Operator', role = 'Incident Commander', note = 'Action rejected by operator; escalating.' } = {}) {
    if (!incident.analysis || incident.status !== STATES.AWAITING_APPROVAL) {
      const error = new Error('This incident is not awaiting approval.');
      error.statusCode = 409;
      throw error;
    }

    assertTransition(incident.status, STATES.ESCALATED);
    incident.status = STATES.ESCALATED;
    incident.lastUpdated = iso();

    incident.approval = {
      approved: false,
      by: String(by).slice(0, 80),
      role: String(role).slice(0, 50),
      at: iso(),
      note: String(note).slice(0, 300)
    };

    this.addTimelineEvent(
      incident,
      'APPROVAL_DENIED',
      `${incident.approval.by} (${incident.approval.role})`,
      `Remediation denied: ${incident.approval.note}. Escalated to Tier 3 on-call.`
    );
    recordAudit(store, incident, `${incident.approval.by} (${incident.approval.role})`, 'HUMAN_APPROVAL_DENIED', incident.approval.note, { category: AUDIT_CATEGORIES.APPROVAL });
    recordAudit(store, incident, 'Orchestrator', 'INCIDENT_ESCALATED', 'Remediation aborted. Ticket escalated with handover summary.', { category: AUDIT_CATEGORIES.OUTCOME });

    incident.documentation = this.documentationAgent.generateSummary(incident);
    return incident;
  }

  addNote(incident, store, { author = 'Operator', role = 'L1 Operations Analyst', text = '' } = {}) {
    if (!text || !text.trim()) {
      const error = new Error('Note text cannot be empty.');
      error.statusCode = 400;
      throw error;
    }

    incident.notes = incident.notes || [];
    const noteRecord = {
      id: crypto.randomUUID ? crypto.randomUUID() : `note-${Date.now()}`,
      time: iso(),
      author: String(author).slice(0, 80),
      role: String(role).slice(0, 50),
      text: String(text).trim().slice(0, 1000)
    };
    incident.notes.push(noteRecord);
    incident.lastUpdated = iso();

    this.addTimelineEvent(incident, 'OPERATOR_NOTE_ADDED', `${noteRecord.author} (${noteRecord.role})`, noteRecord.text);
    recordAudit(store, incident, `${noteRecord.author} (${noteRecord.role})`, 'NOTE_ADDED', noteRecord.text, { category: AUDIT_CATEGORIES.LIFECYCLE });

    return noteRecord;
  }

  generateHandover(incident) {
    return this.documentationAgent.generateHandover(incident);
  }

  generatePIR(incident) {
    return this.documentationAgent.generatePIR(incident);
  }

  generateSummary(incident) {
    return this.documentationAgent.generateSummary(incident);
  }

  updateStatus(incident, store, newStatus, { actor = 'Operator', reason = '' } = {}) {
    assertTransition(incident.status, newStatus);
    const oldStatus = incident.status;
    incident.status = newStatus;
    incident.lastUpdated = iso();

    this.addTimelineEvent(incident, 'STATUS_CHANGED', actor, `Incident status changed from '${oldStatus}' to '${newStatus}'. ${reason ? 'Reason: ' + reason : ''}`);
    recordAudit(store, incident, actor, 'STATUS_TRANSITION', `${oldStatus} -> ${newStatus}`, { category: AUDIT_CATEGORIES.LIFECYCLE });
    return incident;
  }

  /**
   * Simulates a validation failure; optionally auto-initiates rollback + escalation via ValidationAgent policy.
   */
  simulateValidationFailure(incident, store, { autoRollback = false } = {}) {
    if (!incident.execution) {
      const error = new Error('Execute a remediation action before testing validation failure.');
      error.statusCode = 409;
      throw error;
    }

    assertTransition(incident.status, STATES.VALIDATION_FAILED);
    incident.validation = this.validationAgent.simulateFailure(incident);
    incident.status = STATES.VALIDATION_FAILED;
    incident.lastUpdated = iso();

    this.addTimelineEvent(incident, 'VALIDATION_FAILED', 'Validation Agent', incident.validation.summary);
    recordAudit(store, incident, 'Validation Agent', 'HEALTH_CHECK_FAILED', incident.validation.summary, { category: AUDIT_CATEGORIES.OUTCOME });

    if (autoRollback) {
      const recommendation = this.validationAgent.recommendFailureAction(incident);
      if (recommendation.decision === 'ROLLBACK_AND_ESCALATE') {
        this.rollback(incident, store, { actor: 'Validation Agent (Auto-Rollback)' });
      } else {
        assertTransition(incident.status, STATES.ESCALATED);
        incident.status = STATES.ESCALATED;
        recordAudit(store, incident, 'Validation Agent', 'INCIDENT_ESCALATED', recommendation.reason, { category: AUDIT_CATEGORIES.OUTCOME });
      }
    }

    incident.documentation = this.documentationAgent.generateSummary(incident);
    return incident;
  }

  /**
   * Triggers simulated rollback after failed validation
   */
  rollback(incident, store, { actor = 'Incident Commander' } = {}) {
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

    assertTransition(incident.status, STATES.ESCALATED);
    const rollbackRecord = this.toolRegistry.invoke(
      'automation.runSafeScript',
      { incident, store, callerAgent: actor, params: { mode: 'ROLLBACK', target: incident.service } },
      () => {
        const rb = this.executionAgent.rollback(incident);
        return { ...rb, toolSummary: `Rollback executed in SIMULATED mode (${rb.result}).` };
      }
    );

    incident.status = STATES.ESCALATED;
    incident.lastUpdated = iso();

    this.addTimelineEvent(incident, 'ROLLBACK_TRIGGERED', actor, `Simulated rollback completed. Pre-action metrics restored: ${rollbackRecord.detail}`);
    recordAudit(store, incident, actor, 'ROLLBACK_COMPLETED', rollbackRecord.detail, { category: AUDIT_CATEGORIES.OUTCOME });
    incident.documentation = this.documentationAgent.generateSummary(incident);
    return incident;
  }

  _executeAndValidate(incident, store, isApproved, approverRole, options = {}) {
    assertTransition(incident.status, STATES.MITIGATING);
    incident.status = STATES.MITIGATING;

    const script = selectScriptForAction(incident.analysis?.action, incident.service);

    // Execution Agent via safe automation script tool interface
    const execRecord = this.toolRegistry.invoke(
      'automation.runSafeScript',
      { incident, store, callerAgent: this.executionAgent.name, params: { script: script.name, target: incident.service } },
      () => {
        const rec = this.executionAgent.execute(incident, isApproved, approverRole);
        return { ...rec, toolSummary: `Executed ${rec.scriptName} in SIMULATED mode.` };
      }
    );
    this.addTimelineEvent(incident, 'ACTION_EXECUTED', this.executionAgent.name, `Executed (SIMULATED): ${execRecord.action}`);
    recordAudit(store, incident, this.executionAgent.name, 'ACTION_EXECUTED', execRecord.detail, { category: AUDIT_CATEGORIES.OUTCOME });

    // Validation Agent via monitoring health probe tool interface
    assertTransition(incident.status, STATES.MONITORING);
    incident.status = STATES.MONITORING;

    const valRecord = this.toolRegistry.invoke(
      'monitoring.verifyHealthChecks',
      { incident, store, callerAgent: this.validationAgent.name, params: { service: incident.service } },
      () => {
        const res = this.validationAgent.validate(incident);
        return { ...res, toolSummary: `Health verification ${res.passed ? 'PASSED' : 'FAILED'} (${(res.checks || []).length} checks).` };
      }
    );
    incident.validation = valRecord;
    incident.lastUpdated = iso();

    if (valRecord.passed) {
      this.addTimelineEvent(incident, 'VALIDATION_PASSED', this.validationAgent.name, valRecord.summary);
      recordAudit(store, incident, this.validationAgent.name, 'HEALTH_CHECK_PASSED', valRecord.summary, { category: AUDIT_CATEGORIES.OUTCOME });

      assertTransition(incident.status, STATES.RESOLVED);
      incident.status = STATES.RESOLVED;
      this.addTimelineEvent(incident, 'INCIDENT_RESOLVED', 'Orchestrator', 'Incident recovery verified across all health check criteria. Status set to Resolved.');
      recordAudit(store, incident, 'Orchestrator', 'INCIDENT_RESOLVED', 'Remediation and simulated validation completed successfully.', { category: AUDIT_CATEGORIES.OUTCOME });
    } else {
      this.addTimelineEvent(incident, 'VALIDATION_FAILED', this.validationAgent.name, valRecord.summary);
      recordAudit(store, incident, this.validationAgent.name, 'HEALTH_CHECK_FAILED', valRecord.summary, { category: AUDIT_CATEGORIES.OUTCOME });

      assertTransition(incident.status, STATES.VALIDATION_FAILED);
      incident.status = STATES.VALIDATION_FAILED;

      if (options.autoRecoverOnFailure) {
        const rec = this.validationAgent.recommendFailureAction(incident);
        if (rec.decision === 'ROLLBACK_AND_ESCALATE' && incident.execution) {
          this.rollback(incident, store, { actor: 'Validation Agent (Auto-Rollback)' });
        } else {
          assertTransition(incident.status, STATES.ESCALATED);
          incident.status = STATES.ESCALATED;
          recordAudit(store, incident, 'Validation Agent', 'INCIDENT_ESCALATED', rec.reason, { category: AUDIT_CATEGORIES.OUTCOME });
        }
      }
    }
  }
}

module.exports = { OrchestratorAgent };
