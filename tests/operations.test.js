'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { processIncomingAlert, validateAlertPayload, generateFingerprint } = require('../lib/correlation');
const { calculateMetrics } = require('../lib/metrics');
const { makeSeed } = require('../lib/store');

describe('Enterprise Operations & Alert Ingestion Tests', () => {

  test('1. Valid Alertmanager payload creates a new incident', () => {
    const store = { incidents: [], audit: [] };
    const alert = {
      labels: {
        alertname: 'HighErrorRateDetected',
        severity: 'critical',
        service: 'payment-worker',
        environment: 'Production',
        instance: 'pay-node-02'
      },
      annotations: {
        summary: 'Error rate exceeds 15% on payment queue'
      },
      startsAt: '2026-11-13T21:20:00.000Z'
    };

    const result = processIncomingAlert(alert, store);
    assert.equal(result.action, 'CREATED');
    assert.ok(result.incidentId.startsWith('INC-'));
    assert.equal(store.incidents.length, 1);
    assert.equal(store.incidents[0].service, 'payment-worker');
    assert.equal(store.incidents[0].severity, 'SEV-1');
    assert.equal(store.incidents[0].alertCount, 1);
  });

  test('2. Duplicate alert within time window is correlated and retained as an event', () => {
    const store = makeSeed();
    const initialAlertCount = store.incidents[0].alertCount || store.incidents[0].alerts.length;

    // Send an alert matching INC-1001 fingerprint (checkout-api, Production, app-server-01)
    const duplicateAlert = {
      labels: {
        alertname: 'CPUUtilizationHigh',
        severity: 'critical',
        service: 'checkout-api',
        environment: 'Production',
        instance: 'app-server-01'
      },
      annotations: {
        summary: 'Recurring CPU spike on app-server-01'
      },
      startsAt: new Date().toISOString()
    };

    const result = processIncomingAlert(duplicateAlert, store);
    assert.equal(result.action, 'CORRELATED');
    assert.equal(result.incidentId, 'INC-1001');

    const updatedInc = store.incidents.find(i => i.id === 'INC-1001');
    assert.equal(updatedInc.alertCount, initialAlertCount + 1);
    assert.ok(updatedInc.timeline.some(t => t.type === 'ALERT_CORRELATED'));
  });

  test('3. Malformed alert payload is rejected with descriptive error', () => {
    assert.throws(() => {
      validateAlertPayload(null);
    }, /Request body must be a valid JSON object/);

    assert.throws(() => {
      validateAlertPayload({ alerts: [] });
    }, /Payload contains no alert items/);

    assert.throws(() => {
      validateAlertPayload({ alerts: [{ name: 'Test' }] });
    }, /missing required field 'labels\.service'/);
  });

  test('4. Fingerprint generation is deterministic and normalized', () => {
    const fp1 = generateFingerprint('Checkout-API', 'PRODUCTION', 'APP-SERVER-01');
    const fp2 = generateFingerprint('checkout-api ', 'production', 'app-server-01');
    assert.equal(fp1, fp2);
    assert.equal(fp1, 'checkout-api:production:app-server-01');
  });

  test('5. Operational metrics calculated strictly from stored records', () => {
    const store = makeSeed();
    const metrics = calculateMetrics(store.incidents);

    assert.ok(metrics.totalIncidents >= 3);
    assert.ok(metrics.openIncidents >= 1);
    assert.ok(metrics.mttaMinutes.includes('min'));
    assert.ok(metrics.mttrMinutes.includes('min'));
    assert.equal(metrics.severityDistribution['SEV-1'], 1);
  });
});
