'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_POLICY_PATH = path.resolve(__dirname, '..', 'config', 'policy.json');

/**
 * Agent 06: Risk and Policy Gate Agent
 * Evaluates proposed remediation actions against enterprise policy rules,
 * environment criticality, and role-based permissions.
 */
class PolicyGateAgent {
  constructor(policyPath = DEFAULT_POLICY_PATH) {
    this.name = 'Risk & Policy Gate Agent';
    this.policyPath = policyPath;
    this.policyConfig = this.loadPolicy();
  }

  loadPolicy() {
    try {
      if (fs.existsSync(this.policyPath)) {
        return JSON.parse(fs.readFileSync(this.policyPath, 'utf8'));
      }
    } catch (err) {
      console.warn('[PolicyGateAgent] Failed to load policy configuration, using fallback:', err.message);
    }
    return {
      environments: {
        Production: { requireApprovalForHighRisk: true, allowedApproverRoles: ['Incident Commander', 'Platform Administrator'] },
        Staging: { requireApprovalForHighRisk: false, allowedApproverRoles: ['L1 Operations Analyst', 'Incident Commander', 'Platform Administrator'] }
      },
      actionRules: []
    };
  }

  evaluate(remediationPlan, incident) {
    const actionText = (remediationPlan?.action || '').toLowerCase();
    const env = incident?.environment || 'Production';
    const rules = this.policyConfig.actionRules || [];

    // Read-only diagnostic / escalation actions never mutate system state
    if (remediationPlan?.risk === 'READ_ONLY' || /read-only diagnostic|read-only inspection/.test(actionText)) {
      return {
        name: this.name,
        risk: 'READ_ONLY',
        policy: 'AUTO_ANALYSIS_ALLOWED',
        humanApprovalRequired: false,
        requiredRoles: ['L1 Operations Analyst', 'Incident Commander', 'Platform Administrator'],
        rationale: 'Read-only diagnostic inspection and SRE escalation; zero infrastructure state mutation.',
        ruleMatched: 'TIER_READ_ONLY',
        environment: env,
        result: `Classified as READ_ONLY (AUTO_ANALYSIS_ALLOWED) in ${env}.`
      };
    }

    // Find matching rule
    for (const rule of rules) {
      const regex = new RegExp(rule.pattern, 'i');
      const matchesEnv = !rule.environments || rule.environments.includes(env);

      if (regex.test(actionText) && matchesEnv) {
        const isHigh = rule.risk === 'HIGH_IMPACT';
        return {
          name: this.name,
          risk: rule.risk,
          policy: rule.policy || (isHigh ? 'HUMAN_APPROVAL_REQUIRED' : 'AUTO_EXECUTION_ALLOWED'),
          humanApprovalRequired: isHigh,
          requiredRoles: rule.requiredRole || ['Incident Commander', 'Platform Administrator'],
          rationale: rule.rationale,
          ruleMatched: rule.id,
          environment: env,
          result: `Classified as ${rule.risk} under rule ${rule.id} (${env}).`
        };
      }
    }

    // Default safety behavior: Production actions default to HIGH_IMPACT requiring approval
    const isProd = env === 'Production';
    return {
      name: this.name,
      risk: isProd ? 'HIGH_IMPACT' : 'LOW_RISK',
      policy: isProd ? 'HUMAN_APPROVAL_REQUIRED' : 'AUTO_EXECUTION_ALLOWED',
      humanApprovalRequired: isProd,
      requiredRoles: ['Incident Commander', 'Platform Administrator'],
      rationale: isProd
        ? 'Production environment action not allowlisted; defaulting to mandatory Incident Commander approval gate.'
        : 'Non-production action permitted under standard staging policy.',
      ruleMatched: 'DEFAULT_SAFETY_GATE',
      environment: env,
      result: `Classified as ${isProd ? 'HIGH_IMPACT' : 'LOW_RISK'} by default safety policy.`
    };
  }

  isAuthorizedToApprove(role, incident) {
    const env = incident?.environment || 'Production';
    const envConfig = this.policyConfig.environments?.[env] || this.policyConfig.environments?.Production;
    const allowedRoles = envConfig?.allowedApproverRoles || ['Incident Commander', 'Platform Administrator'];
    return allowedRoles.includes(role);
  }
}

module.exports = { PolicyGateAgent };
