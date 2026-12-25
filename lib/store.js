'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { iso } = require('./audit');

const ROOT = path.resolve(__dirname, '..');
const DATA_FILE = path.join(ROOT, 'data', 'store.json');

function makeSeed() {
  // Anchor seed timestamps relative to current clock so SLA clocks and 4-hour correlation windows stay valid
  const baseTime = new Date(Date.now() - 10 * 60000);

  const t1 = new Date(baseTime.getTime() + 4 * 60000).toISOString();
  const t2 = new Date(baseTime.getTime() - 8 * 60000).toISOString();
  const t3 = new Date(baseTime.getTime() - 88 * 60000).toISOString();

  return {
    incidents: [
      {
        id: 'INC-1001',
        fingerprint: 'checkout-api:production:app-server-01',
        title: 'checkout-api elevated HTTP 5xx error rate above 18% in us-east-1',
        service: 'checkout-api',
        environment: 'Production',
        region: 'us-east-1',
        host: 'app-server-01',
        severity: 'SEV-1',
        status: 'New',
        ownerTeam: 'Checkout SRE Team',
        assignedTo: 'sarah.chen@enterprise.internal',
        impact: 'Customers experiencing intermittent cart checkout failures; ~18.4% transaction drop in peak window.',
        detectedAt: t1,
        createdAt: t1,
        lastUpdated: t1,
        slaMinutes: 15,
        slaTargetTime: new Date(new Date(t1).getTime() + 15 * 60000).toISOString(),
        alerts: [
          {
            id: 'alt-1001-1',
            source: 'Prometheus Alertmanager',
            name: 'CPUUtilizationHigh',
            value: '96.2%',
            time: '21:04:12',
            timestamp: t1,
            service: 'checkout-api',
            instance: 'app-server-01',
            environment: 'Production',
            summary: 'Container invoice-worker on app-server-01 sustained CPU > 95% for 3m'
          },
          {
            id: 'alt-1001-2',
            source: 'Kong API Gateway',
            name: 'HTTP5xxRateSpike',
            value: '18.4%',
            time: '21:04:19',
            timestamp: t1,
            service: 'checkout-api',
            instance: 'app-server-01',
            environment: 'Production',
            summary: 'Upstream HTTP 503 response rate exceeds SLO error budget'
          },
          {
            id: 'alt-1001-3',
            source: 'Datadog Synthetic Monitor',
            name: 'CheckoutHealthCheckFailed',
            value: '3 consecutive failures',
            time: '21:05:02',
            timestamp: t1,
            service: 'checkout-api',
            instance: 'app-server-01',
            environment: 'Production',
            summary: 'Synthetic check /health/checkout timed out after 5000ms'
          }
        ],
        alertCount: 3,
        logs: [
          '21:03:54 WARN  [invoice-worker-3] queue consumer lag spiked to 4,200 messages (topic: orders.invoicing)',
          '21:04:12 ERROR [system] CPU utilization reached 96.2% on node app-server-01 [container: invoice-worker]',
          '21:04:20 ERROR [checkout-gateway] Upstream proxy request to invoice-worker timed out after 30000ms',
          '21:04:28 WARN  [invoice-worker-3] Infinite retry loop detected on poison-pill invoice payload ID #98214',
          '21:05:02 ERROR [health-agent] Probe GET /health/checkout returned HTTP 503 Service Unavailable'
        ],
        metrics: [
          { name: 'CPU Utilization', observed: '96.2%', threshold: '< 75.0%', time: '21:04:12', status: 'BREACH' },
          { name: 'Gateway 5xx Error Rate', observed: '18.4%', threshold: '< 1.0%', time: '21:04:19', status: 'BREACH' },
          { name: 'HTTP P95 Latency', observed: '1,850 ms', threshold: '< 250 ms', time: '21:04:30', status: 'BREACH' },
          { name: 'Worker Queue Lag', observed: '4,200 msgs', threshold: '< 500 msgs', time: '21:04:45', status: 'BREACH' }
        ],
        timeline: [
          {
            id: 'tl-1001-1',
            time: t1,
            type: 'INCIDENT_DETECTED',
            actor: 'Prometheus / Alertmanager',
            text: 'SEV-1 incident triggered by sustained CPU saturation and HTTP 5xx rate breach.'
          },
          {
            id: 'tl-1001-2',
            time: t1,
            type: 'SLA_TRACKING_STARTED',
            actor: 'NOC Automation',
            text: 'SEV-1 acknowledgement SLA clock initialized: 15 minutes to breach.'
          }
        ],
        notes: [
          {
            id: 'note-1',
            time: t1,
            author: 'Incident Commander Bot',
            text: 'Paging Checkout SRE primary on-call. Correlated 3 synthetic alerts.'
          }
        ],
        analysis: null,
        approval: null,
        execution: null,
        validation: null,
        audit: []
      },
      {
        id: 'INC-1002',
        fingerprint: 'orders-db:production:db-primary-01',
        title: 'orders-db connection pool exhausted (200/200 active connections in us-east-1)',
        service: 'orders-db',
        environment: 'Production',
        region: 'us-east-1',
        host: 'db-primary-01',
        severity: 'SEV-2',
        status: 'New',
        ownerTeam: 'Database Engineering Team',
        assignedTo: 'db-sre-oncall@enterprise.internal',
        impact: 'Order checkout requests delayed; application threads blocked waiting for free database connections.',
        detectedAt: t2,
        createdAt: t2,
        lastUpdated: t2,
        slaMinutes: 30,
        slaTargetTime: new Date(new Date(t2).getTime() + 30 * 60000).toISOString(),
        alerts: [
          {
            id: 'alt-1002-1',
            source: 'Postgres Exporter',
            name: 'DBConnectionPoolSaturated',
            value: '200 / 200 (100%)',
            time: '20:51:08',
            timestamp: t2,
            service: 'orders-db',
            instance: 'db-primary-01',
            environment: 'Production',
            summary: 'Active connections reached max_connections pool limit of 200'
          },
          {
            id: 'alt-1002-2',
            source: 'Datadog APM',
            name: 'DBConnectionWaitTimeHigh',
            value: '8.2 seconds',
            time: '20:51:21',
            timestamp: t2,
            service: 'orders-db',
            instance: 'db-primary-01',
            environment: 'Production',
            summary: 'Application connection acquisition latency p99 spiked to 8.2s'
          }
        ],
        alertCount: 2,
        logs: [
          '20:50:58 WARN  [pg_pooler] Connection pool utilization reached 100% (200/200 connections)',
          '20:51:08 ERROR [orders-api] Connection acquisition timed out after 8000ms waiting on pooler',
          '20:51:15 INFO  [db-auditor] Query inspection identified 37 sessions in state "idle" older than 30m',
          '20:51:21 WARN  [orders-api] Inbound checkout HTTP requests queuing; thread pool saturation risk'
        ],
        metrics: [
          { name: 'Pool Utilization', observed: '100% (200/200)', threshold: '< 80.0%', time: '20:51:08', status: 'BREACH' },
          { name: 'Connection Wait Time', observed: '8.2 s', threshold: '< 0.5 s', time: '20:51:21', status: 'BREACH' },
          { name: 'Query P95 Latency', observed: '2.8 s', threshold: '< 0.2 s', time: '20:51:45', status: 'BREACH' }
        ],
        timeline: [
          {
            id: 'tl-1002-1',
            time: t2,
            type: 'INCIDENT_DETECTED',
            actor: 'Postgres Exporter',
            text: 'SEV-2 incident created: orders-db connection pool reached 100% capacity.'
          }
        ],
        notes: [],
        analysis: null,
        approval: null,
        execution: null,
        validation: null,
        audit: []
      },
      {
        id: 'INC-1003',
        fingerprint: 'file-processing-worker:staging:worker-02',
        title: 'file-processing-worker filesystem /var/tmp usage above 90% (Staging)',
        service: 'file-processing-worker',
        environment: 'Staging',
        region: 'us-west-2',
        host: 'worker-02',
        severity: 'SEV-3',
        status: 'New',
        ownerTeam: 'Document Platform Team',
        assignedTo: 'batch-ops@enterprise.internal',
        impact: 'Non-critical staging file conversion pipeline space warning; no customer or production impact.',
        detectedAt: t3,
        createdAt: t3,
        lastUpdated: t3,
        slaMinutes: 60,
        slaTargetTime: new Date(new Date(t3).getTime() + 60 * 60000).toISOString(),
        alerts: [
          {
            id: 'alt-1003-1',
            source: 'Node Exporter',
            name: 'FilesystemDiskUsageHigh',
            value: '93.4%',
            time: '19:32:10',
            timestamp: t3,
            service: 'file-processing-worker',
            instance: 'worker-02',
            environment: 'Staging',
            summary: 'Disk partition /var/tmp reached 93.4% capacity'
          },
          {
            id: 'alt-1003-2',
            source: 'File Monitor',
            name: 'TempCacheGrowthWarning',
            value: '+14.2 GB in 2h',
            time: '19:32:26',
            timestamp: t3,
            service: 'file-processing-worker',
            instance: 'worker-02',
            environment: 'Staging',
            summary: 'Rapid accumulation of uncleaned temporary document rendering artifacts'
          }
        ],
        alertCount: 2,
        logs: [
          '19:30:05 INFO  [cache-cleaner] Directory /var/tmp/cache size measured at 14.2 GB',
          '19:31:18 WARN  [os-monitor] Volume /var/tmp crossed warning threshold (93.4% utilized)',
          '19:32:10 WARN  [file-worker] Processing queue operating normally but disk headroom is constrained',
          '19:32:26 INFO  [storage-inspector] Cache files older than 24h retention policy detected in /var/tmp/cache'
        ],
        metrics: [
          { name: 'Disk Utilization (/var/tmp)', observed: '93.4%', threshold: '< 80.0%', time: '19:32:10', status: 'BREACH' },
          { name: 'Cache Directory Size', observed: '14.2 GB', threshold: '< 5.0 GB', time: '19:32:26', status: 'BREACH' }
        ],
        timeline: [
          {
            id: 'tl-1003-1',
            time: t3,
            type: 'INCIDENT_DETECTED',
            actor: 'Node Exporter',
            text: 'SEV-3 warning: Staging worker filesystem crossed 90% threshold.'
          }
        ],
        notes: [],
        analysis: null,
        approval: null,
        execution: null,
        validation: null,
        audit: []
      }
    ],
    audit: []
  };
}

function ensureStore(filePath = DATA_FILE) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, JSON.stringify(makeSeed(), null, 2), 'utf8');
  }
}

function readStore(filePath = DATA_FILE) {
  ensureStore(filePath);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeStore(store, filePath = DATA_FILE) {
  ensureStore(filePath);
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf8');
}

module.exports = {
  DATA_FILE,
  makeSeed,
  ensureStore,
  readStore,
  writeStore
};
