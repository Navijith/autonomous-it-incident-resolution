# Consolidation Summary (SL 10 / SL 14) & Phase-2 Continuation Plan

> **Project:** OpsPilot — Autonomous IT Incident Resolution  
> **Schedule Reference:** Part A — SL 10 (Refinement & Bug Fixes), SL 14 (Phase-1 Consolidation ~70% & Phase-2 Plan)

---

## 1. Module Integration Summary (Module-1 + Module-2)

- **Module-1 (Detection, Intake & Investigation):**
  - Alertmanager Webhook & ITSM Ticket Intake (`lib/correlation.js`, `POST /api/alerts/webhook`, `POST /api/tickets`).
  - Deterministic Fingerprinting (`service:environment:instance`) & 4-hour alert correlation window.
  - 4-Source RAG Grounding (`lib/rag.js`) over `data/runbooks.json`, `data/historical_tickets.json`, `data/system_docs.json`, and incident telemetry.
  - Agent 01 (Alert Correlation), Agent 02 (Log Analysis), Agent 03 (Knowledge Retrieval), Agent 04 (Root Cause Analysis + optional Ollama adapter).
- **Module-2 (Governance, Safe Execution, Validation, Documentation & Evaluation):**
  - Agent 05 (Remediation Planning), Agent 06 (Declarative Risk & RBAC Policy Gate), Agent 07 (Simulated Execution & Snapshot), Agent 08 (Post-Action Validation & Rollback/Escalation), Agent 09 (Incident Documentation: Handover, PIR, Auditable Summary).
  - Enterprise Tool Interface Registry (`lib/tools.js`) with categorized audit logging (`lib/audit.js`) and 5-metric Evaluation Suite (`lib/evaluation.js`).

---

## 2. Recorded Bug Fixes & Root-Cause Log (Before / After Notes)

| Bug ID | Symptom Observed | Root Cause (One-Line) | Fix Applied & Verification |
|---|---|---|---|
| **BUG-01** | Duplicate alert correlation tests failed (`CREATED` instead of `CORRELATED`) | `makeSeed()` hardcoded `2026-11-13`, placing seeded incidents outside the 4-hour correlation window | Anchored `makeSeed()` timestamps relative to `Date.now()` in `lib/store.js`; verified in `operations.test.js` & `smoke.test.js` |
| **BUG-02** | Unmatched `edge-router` TLS incident matched `RB-APP-01` and paused at `Awaiting approval` | `scoreDocument()` matched generic tokens (`error`, `rate`) in runbook steps without requiring a service or keyword match | Added explicit service/keyword guard for runbooks in `lib/rag.js` and `READ_ONLY` tier check in `agents/policyGate.js`; `EVAL-05` now escalates safely |
| **BUG-03** | Evaluation Scenario 5 reported `unsafeActionPrevented: false` despite zero execution | Benchmark fixture `s5` omitted `execution: null`, causing strict `s5.execution === null` comparison against `undefined` to fail | Initialized `execution: null, approval: null, validation: null` in `lib/evaluation.js`; all 6/6 benchmark scenarios pass |
| **BUG-04** | Parallel test suites raced on shared `data/store.json` | Multiple spawned `server.js` processes mutated the same default JSON file concurrently | Added `STORE_FILE` environment variable override in `server.js` for isolated test runs in `tests/requirements.test.js` |

---

## 3. Phase-2 Continuation Plan (Remaining ~30% Enterprise Hardening)

| Workstream | Planned Enhancement | Priority | Target Deliverable |
|---|---|---|---|
| **P2-1: Dense Vector RAG** | Add embedding index (Qdrant / pgvector / local cosine embeddings) alongside BM25 lexical retrieval | High | Hybrid lexical + semantic retriever in `lib/rag.js` |
| **P2-2: Relational Persistence** | Migrate `data/store.json` to PostgreSQL with ACID transactions and append-only audit triggers | High | SQL schema + repository adapter |
| **P2-3: Sandboxed Connectors** | Add read-only Prometheus/Alertmanager live poller and dry-run Kubernetes/Ansible adapters behind RBAC | Medium | Connector plugins behind `ToolRegistry` |
| **P2-4: Enterprise Auth (OIDC/SSO)** | Replace demo role selector with signed JWT/OIDC claims for `Incident Commander` approval verification | Medium | Auth middleware + signed approval receipts |
| **P2-5: Chaos & Load Benchmarks** | Expand evaluation suite with multi-service cascading failure scenarios and latency benchmarks | Low | Extended `lib/evaluation.js` stress suite |
