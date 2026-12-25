'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { retrieveGroundedContext } = require('../lib/rag');

const DATA_DIR = path.resolve(__dirname, '..', 'data');
const DEFAULT_RUNBOOKS_PATH = path.join(DATA_DIR, 'runbooks.json');
const DEFAULT_TICKETS_PATH = path.join(DATA_DIR, 'historical_tickets.json');
const DEFAULT_DOCS_PATH = path.join(DATA_DIR, 'system_docs.json');

function readJsonArray(filePath, label) {
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
  } catch (err) {
    console.warn(`[KnowledgeRetrievalAgent] Failed to load ${label} file:`, err.message);
  }
  return [];
}

/**
 * Agent 03: Knowledge Retrieval Agent (RAG)
 * Retrieves grounded operational context across:
 *   1. Approved Runbooks (data/runbooks.json)
 *   2. Historical Tickets (data/historical_tickets.json)
 *   3. System Documentation (data/system_docs.json)
 *   4. Current Telemetry (incident alerts, metrics, logs)
 */
class KnowledgeRetrievalAgent {
  constructor(runbooksPath = DEFAULT_RUNBOOKS_PATH, ticketsPath = DEFAULT_TICKETS_PATH, docsPath = DEFAULT_DOCS_PATH) {
    this.name = 'Knowledge Retrieval Agent';
    this.runbooksPath = runbooksPath;
    this.ticketsPath = ticketsPath;
    this.docsPath = docsPath;
    this.runbooks = readJsonArray(this.runbooksPath, 'runbooks');
    this.historicalTickets = readJsonArray(this.ticketsPath, 'historical_tickets');
    this.systemDocs = readJsonArray(this.docsPath, 'system_docs');
  }

  retrieve(incident) {
    const rag = retrieveGroundedContext(incident, {
      runbooks: this.runbooks,
      historicalTickets: this.historicalTickets,
      systemDocs: this.systemDocs
    });

    const top = rag.topRunbook;

    if (!top) {
      return {
        name: this.name,
        runbook: null,
        score: 0,
        historicalTickets: rag.historicalTickets,
        systemDocs: rag.systemDocs,
        telemetrySignals: rag.telemetrySignals,
        citations: rag.citations,
        result: 'No matching approved runbook found in the local library for this incident class.',
        summary: `No runbook matched; retrieved ${rag.historicalTickets.length} historical ticket(s) and ${rag.systemDocs.length} system doc(s).`
      };
    }

    const steps = top.item.steps || top.item.diagnosticSteps || [];

    return {
      name: this.name,
      runbook: {
        ...top.item,
        steps
      },
      score: top.score,
      historicalTickets: rag.historicalTickets,
      systemDocs: rag.systemDocs,
      telemetrySignals: rag.telemetrySignals,
      citations: rag.citations,
      result: `Retrieved ${top.item.title} (${top.item.id}) plus ${rag.historicalTickets.length} historical ticket(s) and ${rag.systemDocs.length} system doc(s).`,
      summary: `Grounded in ${top.item.id}, ${rag.historicalTickets.length} historical ticket(s), ${rag.systemDocs.length} system doc(s), and ${rag.telemetrySignals.length} telemetry signal(s).`
    };
  }
}

module.exports = { KnowledgeRetrievalAgent };
