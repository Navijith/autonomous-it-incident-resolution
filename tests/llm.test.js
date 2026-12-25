'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { LLMAdapter, validateHypothesisSchema } = require('../llm/adapter');
const { PolicyGateAgent } = require('../agents/policyGate');

describe('Optional LLM Adapter & Safety Tests', () => {

  test('Default provider is none (deterministic, zero external calls)', () => {
    const adapter = new LLMAdapter('none');
    assert.equal(adapter.isAvailable(), false);
    assert.match(adapter.getProviderName(), /none/i);
  });

  test('Provider returns null when none, allowing deterministic fallback', async () => {
    const adapter = new LLMAdapter('none');
    const result = await adapter.draftHypothesis({ title: 'Test' }, [], null);
    assert.equal(result, null);
  });

  test('Strict schema validator accepts compliant hypothesis objects', () => {
    const valid = {
      hypothesis: 'A runaway worker process is causing CPU starvation.',
      confidence: 0.92,
      evidenceReferences: ['CPU 96%', '503 error in checkout']
    };
    assert.equal(validateHypothesisSchema(valid), true);
  });

  test('Strict schema validator rejects malformed outputs', () => {
    assert.equal(validateHypothesisSchema(null), false);
    assert.equal(validateHypothesisSchema({}), false);
    assert.equal(validateHypothesisSchema({ hypothesis: 'too short', confidence: 0.5, evidenceReferences: [] }), false);
    assert.equal(validateHypothesisSchema({ hypothesis: 'Valid length hypothesis text here.', confidence: 1.5, evidenceReferences: [] }), false); // confidence > 1
    assert.equal(validateHypothesisSchema({ hypothesis: 'Valid length hypothesis text here.', confidence: 0.8, evidenceReferences: 'not-an-array' }), false);
  });

  test('Policy Gate remains strictly deterministic and independent of LLM', () => {
    const policy = new PolicyGateAgent();

    // Even if an LLM produced a plan with "restart", policy strictly assigns HIGH_IMPACT requiring human approval
    const plan = { action: 'Perform restart of the payment worker process' };
    const decision = policy.evaluate(plan, { environment: 'Production' });

    assert.ok(decision.risk === 'HIGH' || decision.risk === 'HIGH_IMPACT');
    assert.equal(decision.policy, 'HUMAN_APPROVAL_REQUIRED');
    assert.equal(decision.humanApprovalRequired, true);
  });
});
