'use strict';

/**
 * Optional LLM Adapter
 * Configured via LLM_PROVIDER = none | ollama (default: 'none').
 * Strictly restricted to drafting a root-cause hypothesis from pre-retrieved evidence.
 * Policy decisions, risk classification, and remediation planning are NEVER delegated to the LLM.
 */

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 3000);

function validateHypothesisSchema(data) {
  if (!data || typeof data !== 'object') return false;
  if (typeof data.hypothesis !== 'string' || data.hypothesis.trim().length < 10) return false;
  if (typeof data.confidence !== 'number' || data.confidence < 0 || data.confidence > 1) return false;
  if (!Array.isArray(data.evidenceReferences)) return false;
  return true;
}

class LLMAdapter {
  constructor(provider = process.env.LLM_PROVIDER || 'none') {
    this.provider = provider.toLowerCase();
  }

  getProviderName() {
    return this.provider === 'ollama' ? 'ollama (Local)' : 'none (Deterministic)';
  }

  isAvailable() {
    return this.provider === 'ollama';
  }

  /**
   * Drafts a hypothesis based ONLY on provided incident alerts, logs, runbook, historical tickets, and system docs.
   * Returns { hypothesis, confidence, evidenceReferences, generatedBy } or null on fallback.
   */
  async draftHypothesis(incident, evidenceLines, runbook, historicalTickets = [], systemDocs = []) {
    if (this.provider !== 'ollama') {
      return null;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), OLLAMA_TIMEOUT_MS);

    const prompt = `You are an IT incident investigation assistant.
Analyze ONLY this grounded evidence:
Incident: ${incident.title} (${incident.service})
Correlated Alerts: ${(incident.alerts || []).map(a => `${a.name}: ${a.value}`).join(', ')}
Key Log Evidence:
${evidenceLines.map(e => `- ${e}`).join('\n')}
Matched Runbook: ${runbook ? `${runbook.id} - ${runbook.title}` : 'None'}
Historical Tickets: ${historicalTickets.slice(0, 2).map(t => `${t.id}: ${t.rootCause} -> ${t.resolution}`).join(' | ') || 'None'}
System Documentation: ${systemDocs.slice(0, 2).map(d => `${d.id}: ${d.content}`).join(' | ') || 'None'}

Produce a concise root-cause hypothesis and confidence rating.
Output MUST be strict JSON in this format and nothing else:
{
  "hypothesis": "One clear sentence explaining the likely cause",
  "confidence": 0.85,
  "evidenceReferences": ["relevant log line or alert"]
}`;

    try {
      const response = await fetch(`${OLLAMA_HOST}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          prompt,
          stream: false,
          format: 'json'
        }),
        signal: controller.signal
      });

      clearTimeout(timeout);

      if (!response.ok) {
        console.warn(`[LLM Adapter] Ollama returned status ${response.status}. Falling back to deterministic agent.`);
        return null;
      }

      const body = await response.json();
      const rawText = body.response || '';
      const parsed = JSON.parse(rawText);

      if (!validateHypothesisSchema(parsed)) {
        console.warn('[LLM Adapter] Model output failed strict schema validation. Falling back to deterministic agent.');
        return null;
      }

      return {
        hypothesis: parsed.hypothesis.trim(),
        confidence: Math.min(1, Math.max(0, Number(parsed.confidence))),
        evidenceReferences: parsed.evidenceReferences.slice(0, 5),
        generatedBy: 'ollama'
      };
    } catch (err) {
      clearTimeout(timeout);
      // Graceful fallback on connection refused, network timeout, or aborted fetch
      return null;
    }
  }
}

module.exports = {
  LLMAdapter,
  validateHypothesisSchema
};
