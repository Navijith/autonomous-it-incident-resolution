'use strict';

/**
 * Agent 02: Log Analysis Agent
 * Responsibility: Scans log lines for anomalies, timeouts, retries, and errors to isolate evidence.
 */
class LogAnalysisAgent {
  constructor() {
    this.name = 'Log Analysis Agent';
  }

  analyze(incident) {
    const rawLogs = incident.logs || [];
    let errorCount = 0;
    let warnCount = 0;

    const evidence = rawLogs.map((line, idx) => {
      let level = 'INFO';
      let relevance = 'Context';

      if (/error/i.test(line)) {
        level = 'ERROR';
        relevance = 'Primary failure signal';
        errorCount++;
      } else if (/warn/i.test(line)) {
        level = 'WARN';
        relevance = 'Corroborating evidence';
        warnCount++;
      } else if (idx === 0) {
        relevance = 'Context';
      }

      return {
        source: 'Application / telemetry log',
        line,
        level,
        relevance
      };
    });

    return {
      name: this.name,
      totalLogCount: rawLogs.length,
      errorCount,
      warnCount,
      evidence,
      result: `Reviewed ${rawLogs.length} log entries and highlighted ${errorCount} error(s) and ${warnCount} warning(s).`,
      summary: `Analyzed ${rawLogs.length} log lines: isolated ${errorCount} errors and ${warnCount} warnings.`
    };
  }
}

module.exports = { LogAnalysisAgent };
