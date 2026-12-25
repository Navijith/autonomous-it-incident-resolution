'use strict';

/**
 * Agent 01: Alert Correlation Agent
 * Responsibility: Consolidates disconnected alerts into a unified incident context.
 */
class AlertCorrelationAgent {
  constructor() {
    this.name = 'Alert Correlation Agent';
  }

  correlate(incident) {
    const rawAlerts = incident.alerts || [];
    const count = rawAlerts.length;

    // Cluster alerts by source
    const sources = [...new Set(rawAlerts.map(a => a.source))];

    return {
      name: this.name,
      correlatedAlertCount: count,
      sources,
      alerts: rawAlerts.map(a => ({
        ...a,
        service: incident.service,
        host: incident.host
      })),
      result: `Grouped ${count} incoming alerts from ${sources.join(', ')} into one incident context.`,
      summary: `${count} alerts correlated across ${sources.length} monitoring source(s).`
    };
  }
}

module.exports = { AlertCorrelationAgent };
