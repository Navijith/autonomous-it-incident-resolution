'use strict';

/**
 * Enterprise IT Operations Incident State Machine
 * Defines valid NOC/ITIL lifecycle states and state transition validation rules.
 */
const STATES = {
  NEW: 'New',
  ACKNOWLEDGED: 'Acknowledged',
  INVESTIGATING: 'Investigating',
  AWAITING_APPROVAL: 'Awaiting approval',
  MITIGATING: 'Mitigating',
  MONITORING: 'Monitoring',
  RESOLVED: 'Resolved',
  VALIDATION_FAILED: 'Validation failed',
  ESCALATED: 'Escalated',
  CLOSED: 'Closed'
};

const ALLOWED_TRANSITIONS = {
  [STATES.NEW]: [STATES.ACKNOWLEDGED, STATES.INVESTIGATING, STATES.ESCALATED],
  [STATES.ACKNOWLEDGED]: [STATES.INVESTIGATING, STATES.ESCALATED],
  [STATES.INVESTIGATING]: [STATES.AWAITING_APPROVAL, STATES.MITIGATING, STATES.RESOLVED, STATES.ESCALATED],
  [STATES.AWAITING_APPROVAL]: [STATES.MITIGATING, STATES.ESCALATED],
  [STATES.MITIGATING]: [STATES.MONITORING, STATES.RESOLVED, STATES.VALIDATION_FAILED, STATES.ESCALATED],
  [STATES.MONITORING]: [STATES.RESOLVED, STATES.VALIDATION_FAILED, STATES.ESCALATED],
  [STATES.RESOLVED]: [STATES.VALIDATION_FAILED, STATES.CLOSED, STATES.INVESTIGATING],
  [STATES.VALIDATION_FAILED]: [STATES.ESCALATED, STATES.MITIGATING],
  [STATES.ESCALATED]: [STATES.INVESTIGATING, STATES.MITIGATING, STATES.CLOSED],
  [STATES.CLOSED]: []
};

function canTransition(currentStatus, targetStatus) {
  if (currentStatus === targetStatus) return true;
  const allowed = ALLOWED_TRANSITIONS[currentStatus];
  if (!allowed) return false;
  return allowed.includes(targetStatus);
}

function assertTransition(currentStatus, targetStatus, message) {
  if (!canTransition(currentStatus, targetStatus)) {
    const error = new Error(message || `Invalid state transition from '${currentStatus}' to '${targetStatus}'. Allowed: ${(ALLOWED_TRANSITIONS[currentStatus] || []).join(', ')}`);
    error.statusCode = 409;
    throw error;
  }
}

module.exports = {
  STATES,
  ALLOWED_TRANSITIONS,
  canTransition,
  assertTransition
};
