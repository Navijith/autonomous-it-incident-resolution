'use strict';

/**
 * Retrieval-Augmented Generation (RAG) Grounding Engine
 * Deterministic, zero-dependency BM25-inspired lexical + service-weighted retriever
 * over 4 enterprise sources:
 *   1. Approved Runbooks (data/runbooks.json)
 *   2. Historical Tickets (data/historical_tickets.json)
 *   3. System Documentation (data/system_docs.json)
 *   4. Current Telemetry (incident alerts, metrics, logs)
 */

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'is', 'are',
  'was', 'were', 'by', 'from', 'at', 'as', 'that', 'this', 'it', 'be', 'has', 'have'
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_./:-]+/g, ' ')
    .split(/\s+/)
    .filter(tok => tok.length >= 2 && !STOPWORDS.has(tok));
}

function buildIncidentQuery(incident = {}) {
  const parts = [
    incident.title || '',
    incident.service || '',
    incident.environment || '',
    incident.description || '',
    incident.impact || '',
    ...(incident.logs || []),
    ...(incident.alerts || []).map(a => `${a.name || ''} ${a.summary || ''} ${a.source || ''}`),
    ...(incident.metrics || []).map(m => `${m.name || ''} ${m.observed || ''}`)
  ];
  return parts.join(' ');
}

function scoreDocument(queryTokens, queryLower, docText, docService, incidentService, explicitKeywords = []) {
  const docTokens = tokenize(docText);
  if (docTokens.length === 0) return 0;

  const freq = new Map();
  for (const t of docTokens) {
    freq.set(t, (freq.get(t) || 0) + 1);
  }

  let score = 0;
  const seenQuery = new Set();
  for (const qt of queryTokens) {
    if (seenQuery.has(qt)) continue;
    seenQuery.add(qt);
    const tf = freq.get(qt) || 0;
    if (tf > 0) {
      // BM25-style saturating term frequency weight
      score += (tf * 2.2) / (tf + 1.2);
    }
  }

  // Explicit keyword/symptom phrase matches carry high precision
  for (const kw of explicitKeywords) {
    const kwLower = String(kw || '').toLowerCase();
    if (kwLower && queryLower.includes(kwLower)) {
      score += 1.5;
    }
  }

  // Exact service alignment bonus
  if (incidentService && docService && docService.toLowerCase() === incidentService.toLowerCase()) {
    score += 3.0;
  }

  return Number(score.toFixed(3));
}

function retrieveGroundedContext(incident, { runbooks = [], historicalTickets = [], systemDocs = [] } = {}) {
  const queryText = buildIncidentQuery(incident);
  const queryLower = queryText.toLowerCase();
  const queryTokens = tokenize(queryText);
  const service = incident?.service || '';

  // 1. Score Approved Runbooks (require explicit symptom/keyword or service match so unrelated incidents don't trigger wrong remediation)
  const rankedRunbooks = runbooks.map(book => {
    const text = [
      book.id,
      book.title,
      book.service,
      ...(book.symptoms || []),
      ...(book.match || []),
      ...(book.steps || book.diagnosticSteps || []),
      book.remediationAction?.action || ''
    ].join(' ');
    const explicitKeywordHit = (book.match || []).some(kw => kw && queryLower.includes(String(kw).toLowerCase()));
    const sameService = Boolean(service && book.service && book.service.toLowerCase() === service.toLowerCase());
    if (!explicitKeywordHit && !sameService) {
      return { item: book, score: 0 };
    }
    const score = scoreDocument(queryTokens, queryLower, text, book.service, service, book.match || []);
    return { item: book, score };
  }).filter(r => r.score >= 1.5).sort((a, b) => b.score - a.score);

  // 2. Score Historical Tickets
  const rankedTickets = historicalTickets.map(tkt => {
    const text = [
      tkt.id,
      tkt.title,
      tkt.service,
      tkt.rootCause,
      tkt.resolution,
      ...(tkt.symptoms || [])
    ].join(' ');
    const score = scoreDocument(queryTokens, queryLower, text, tkt.service, service, tkt.symptoms || []);
    return { item: tkt, score };
  }).filter(r => r.score >= 1.5).sort((a, b) => b.score - a.score).slice(0, 3);

  // 3. Score System Documentation
  const rankedDocs = systemDocs.map(doc => {
    const text = `${doc.id} ${doc.service} ${doc.title} ${doc.section} ${doc.content}`;
    const score = scoreDocument(queryTokens, queryLower, text, doc.service, service);
    return { item: doc, score };
  }).filter(r => r.score >= 1.5).sort((a, b) => b.score - a.score).slice(0, 3);

  // 4. Current Telemetry Signals (breached metrics + error/warn logs + alerts)
  const telemetrySignals = [
    ...(incident?.alerts || []).map(a => ({
      sourceType: 'telemetry_alert',
      id: a.id || a.name,
      title: `${a.name} (${a.source || 'Monitoring'})`,
      excerpt: `${a.value || ''} — ${a.summary || ''}`.trim()
    })),
    ...(incident?.metrics || []).filter(m => m.status === 'BREACH').map(m => ({
      sourceType: 'telemetry_metric',
      id: m.name,
      title: `${m.name} threshold breach`,
      excerpt: `Observed ${m.observed} (threshold ${m.threshold})`
    })),
    ...(incident?.logs || []).filter(l => /error|warn/i.test(l)).slice(0, 4).map((line, i) => ({
      sourceType: 'telemetry_log',
      id: `LOG-${i + 1}`,
      title: 'Telemetry Log Signal',
      excerpt: line
    }))
  ];

  // Unified RAG citations list across all 4 enterprise sources
  const citations = [
    ...rankedRunbooks.slice(0, 2).map(r => ({
      id: r.item.id,
      sourceType: 'runbook',
      title: r.item.title,
      service: r.item.service,
      score: r.score,
      excerpt: `v${r.item.version || '1.0'} — ${r.item.remediationAction?.action || 'Diagnostic SOP'}`
    })),
    ...rankedTickets.map(r => ({
      id: r.item.id,
      sourceType: 'historical_ticket',
      title: r.item.title,
      service: r.item.service,
      score: r.score,
      excerpt: `${r.item.outcome} (${r.item.durationMinutes}m): ${r.item.resolution}`
    })),
    ...rankedDocs.map(r => ({
      id: r.item.id,
      sourceType: 'system_doc',
      title: `${r.item.title} — ${r.item.section}`,
      service: r.item.service,
      score: r.score,
      excerpt: r.item.content
    })),
    ...telemetrySignals.slice(0, 4).map(t => ({
      id: t.id,
      sourceType: 'telemetry',
      title: t.title,
      service,
      score: 1.0,
      excerpt: t.excerpt
    }))
  ];

  return {
    topRunbook: rankedRunbooks[0] || null,
    historicalTickets: rankedTickets.map(r => ({ ...r.item, relevanceScore: r.score })),
    systemDocs: rankedDocs.map(r => ({ ...r.item, relevanceScore: r.score })),
    telemetrySignals,
    citations
  };
}

module.exports = {
  tokenize,
  buildIncidentQuery,
  retrieveGroundedContext
};
