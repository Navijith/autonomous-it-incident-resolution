# Autonomous IT Incident Resolution (OpsPilot)

> **REVA University - Center for Artificial Intelligence & Machine Learning**  
> **RIO Project Track:** Autonomous IT Incident Resolution  
> **Faculty Mentor:** Mr. Aditya Srijan | **Center Lead:** Dr. Nimrita Koul  
> **Milestone Target:** Full Requirements Completion (100% Scope) & Verification  

A safe, multi-agent operations assistant for investigating enterprise IT incidents and coordinating safe remediation. Built on a controlled 10-agent architecture with 4-source RAG evidence grounding, formal tool interfaces, declarative policy gating, human-in-the-loop approval, post-remediation validation with rollback/escalation, and 5-dimension evaluation.

> **NON-NEGOTIABLE SAFETY BOUNDARY:**  
> This prototype runs in a 100% safe, offline simulation mode. It uses seeded alerts, log streams, local approved runbooks, and simulated execution records (`mode: 'SIMULATED'`). It **never** executes destructive shell commands, modifies production infrastructure, or accesses external cloud accounts.

---

## 1. Implemented Features (Full RIO Requirements)

- **10-Agent Controlled Architecture:**
  1. `Agent 00: Orchestrator Agent` - Coordinates specialist agents, invokes governed tool interfaces, manages state transitions, and logs categorized audit events.
  2. `Agent 01: Alert Correlation Agent` - Clusters disconnected alerts and tickets into a unified incident context.
  3. `Agent 02: Log Analysis Agent` - Scans application logs to isolate errors, timeouts, and corroborating warnings.
  4. `Agent 03: Knowledge Retrieval Agent (RAG)` - Grounded BM25/TF-IDF retrieval across `data/runbooks.json`, `data/historical_tickets.json`, `data/system_docs.json`, and current incident telemetry.
  5. `Agent 04: Root Cause Analysis Agent` - Synthesizes evidence and RAG citations into a hypothesis with confidence score & references.
  6. `Agent 05: Remediation Planning Agent` - Plans bounded actions and expected recovery thresholds.
  7. `Agent 06: Risk & Policy Agent` - Evaluates declarative rules (`config/policy.json`); classifies read-only, low-risk, and high-impact actions.
  8. `Agent 07: Execution Agent` - Executes allowlisted automation scripts strictly in `SIMULATED` mode; records snapshots & rollbacks.
  9. `Agent 08: Validation Agent` - Verifies post-remediation health metrics and initiates rollback or escalation on failure.
  10. `Agent 09: Incident Documentation Agent` - Generates Shift Handovers, Post-Incident Reviews (PIRs), and full Auditable Incident Summaries.
- **Enterprise Tool Interfaces & Tool-Call Auditing:** `lib/tools.js` (`monitoring.queryTelemetry`, `ticketing.syncAndLookup`, `knowledge.searchCorpus`, `automation.runSafeScript`, `monitoring.verifyHealthChecks`) logs every invocation in `incident.toolCalls` and `audit`.
- **Alert & ITSM Ticket Intake:** Supports both Alertmanager webhooks (`POST /api/alerts/webhook`) and ITSM tickets (`POST /api/tickets`).
- **5-Dimension Evaluation Suite:** `lib/evaluation.js` (`GET /api/evaluation`, `POST /api/evaluation/run`) measures incident-triage accuracy, time-to-resolution, successful remediation rate, escalation quality, and unsafe-action prevention.
- **Human-in-the-Loop Approval Gate:** High-impact remediation (e.g. process restart) pauses execution until approved by an authorized operator.
- **Reject & Escalate Path:** Operator can reject risky actions; the incident escalates immediately with zero execution.
- **Post-Action Validation & Self-Healing Demo:** Before/after metric comparison. Supports failure simulation and audited rollback.
- **Traceable Audit Trail:** Full chronological event logging with actor attribution, timestamps, actions, and details.
- **State Machine Governance:** Rejects invalid transitions, blocks duplicate approvals (HTTP 409), and prevents marking incidents `Resolved` without passing health checks.
- **Optional Local LLM Adapter:** Configurable `LLM_PROVIDER=none|ollama` (default: `none`). Uses strict JSON schema validation and safe fallback to deterministic rules.
- **Zero Third-Party Dependencies:** Runs on Node.js 18+ built-in modules only (`node:http`, `node:fs`, `node:test`).

---

## 2. Quick Start Guide

### Prerequisites
- **Node.js 18.0.0 or higher** (`node --version`)
- Modern web browser (Chrome, Edge, Firefox)
- **Zero npm installation required!**

### Run Locally (Windows)
Option A: Double-click **`start-windows.bat`**. It opens the browser and boots the server.  
Option B: In your terminal, run:
```bash
npm start
```
Open **`http://localhost:3000`** in your browser.

### Run Automated Tests
```bash
npm test
```
Runs the full suite of **49 automated tests across 5 suites** (`agents.test.js`, `llm.test.js`, `operations.test.js`, `workflow.test.js`, `smoke.test.js`, `requirements.test.js`) in under 1 second.

---

## 3. Configuration & Optional LLM Adapter

OpsPilot is configured via standard environment variables:

| Variable | Default | Options | Purpose |
|---|---|---|---|
| `PORT` | `3000` | Any port number | HTTP server listen port |
| `LLM_PROVIDER` | `none` | `none`, `ollama` | Optional LLM assistance for root cause summarization |
| `OLLAMA_HOST` | `http://127.0.0.1:11434` | URL | Local Ollama API host |
| `OLLAMA_MODEL` | `llama3.2` | Model name | Local model for hypothesis drafting |
| `OLLAMA_TIMEOUT_MS` | `3000` | Milliseconds | Strict timeout before deterministic fallback |

> **Important:** When `LLM_PROVIDER=none` (the default), the entire system operates 100% offline with zero external network requests and no API keys. Even with Ollama enabled, risk policy and remediation planning remain strictly deterministic.

---

## 4. Suggested Viva / Review Demo Sequence

### Demo A: Low-Risk Policy-Permitted Remediation
1. Select **`INC-1003 - file-processing-worker filesystem /var/tmp usage above 90% (Staging)`**.
2. Click **Run 10-Agent Investigation**.
3. Point out:
   - Alert correlation and log analysis isolating `/var/tmp/cache` retention warning.
   - 4-source BM25 RAG retrieval (**`RB-STG-03`** + historical tickets + system docs + telemetry).
   - Root-cause hypothesis citing exact evidence and ToolRegistry calls.
   - Policy classification: **`LOW_RISK` (AUTO_EXECUTION_ALLOWED)**.
   - Simulated execution and passing before/after validation metrics.
   - Status transitions to **`Resolved`**.
4. Open the **Audit Log** tab to inspect categorized audit records.

### Demo B: High-Impact Action with Human Approval Gate & RBAC
1. Click **↺ Reset** if needed.
2. Select **`INC-1001 - checkout-api elevated HTTP 5xx error rate above 18% in us-east-1`**.
3. Click **Run 10-Agent Investigation**.
4. Point out that the proposed action (*Restart worker*) is classified as **`HIGH_IMPACT` (HUMAN_APPROVAL_REQUIRED)** under `config/policy.json`.
5. Note that execution is **paused** and status is **`Awaiting approval`**.
6. Switch role to **`L1 Operations Analyst`** and try approving to demonstrate **HTTP 403 Forbidden** RBAC protection, then switch back to **`Incident Commander`**.
7. Click **✓ Approve simulated action**: Operator approval is audited, simulated execution takes place, health checks pass (503 -> 200), and the ticket resolves.
8. Reset demo, re-run investigation on `INC-1001`, and click **✕ Reject & escalate**: Show that the action is halted and the ticket is marked **`Escalated`**.

### Demo C: Validation Failure, Rollback & 5-Metric Evaluation
1. On any resolved incident (`INC-1003` or approved `INC-1001`), click **⚠ Simulate Failure + Auto-Rollback** (or **⚠ Simulate Validation Failure** followed by **↶ Trigger Rollback**).
2. Status restores the pre-action snapshot (`SIMULATED_ROLLBACK`) and transitions safely to **`Escalated`**.
3. Open **Evaluation & Tools** and click **Run 6-Scenario Benchmark** to verify `100%` triage accuracy and `100%` unsafe-action prevention.

---

## 5. REST API Specification

| Method | Endpoint | Purpose | Status Codes |
|---|---|---|---|
| `GET` | `/api/health` | Health check & LLM provider status | 200 |
| `GET` | `/api/summary` | Dashboard operational KPI counters | 200 |
| `GET` | `/api/metrics` | Computed MTTA, MTTR & SLA compliance | 200 |
| `GET` | `/api/services` | Enterprise service tier catalogue | 200 |
| `GET` | `/api/runbooks` | Approved runbook catalogue | 200 |
| `GET` | `/api/incidents` | Filterable incident queue (status, sev, env, svc) | 200 |
| `GET` | `/api/incidents/:id` | Full incident detail workspace | 200, 404 |
| `POST` | `/api/incidents/:id/analyze` | Run 10-agent investigation workflow | 200, 404, 409 |
| `POST` | `/api/incidents/:id/approve` | Role-authorized approval (`Incident Commander`) | 200, 403, 404, 409 |
| `POST` | `/api/incidents/:id/reject` | Reject high-risk action and escalate | 200, 404, 409 |
| `POST` | `/api/incidents/:id/status` | Explicit NOC state transition | 200, 400, 404 |
| `POST` | `/api/incidents/:id/notes` | Append operator shift note | 200, 400, 404 |
| `GET` | `/api/incidents/:id/handover` | Structured markdown shift handover summary | 200, 404 |
| `GET` | `/api/incidents/:id/pir` | Post-Incident Review document | 200, 404 |
| `POST` | `/api/incidents/:id/simulate-validation-failure` | Simulate post-action health failure | 200, 404, 409 |
| `POST` | `/api/incidents/:id/rollback` | Trigger state-restoring rollback | 200, 404, 409 |
| `POST` | `/api/alerts/webhook` | Prometheus / Alertmanager ingestion webhook | 200, 201, 400 |
| `POST` | `/api/alerts/replay` | Ingest sample burst of correlated alerts | 200 |
| `GET` | `/api/audit` | Chronological audit trail | 200 |
| `POST` | `/api/reset` | Reset demo state to initial seed | 200 |

---

## 6. Screenshots Checklist for LMS / Submission Report

Capture the following 6 screenshots from your browser (`http://localhost:3000`) for the milestone submission:
- [ ] **Screenshot 1:** Incident Overview dashboard with metrics cards, active incident list, and simulation mode banner.
- [ ] **Screenshot 2:** Completed low-risk incident (`INC-1003`) showing specialist agent findings, retrieved runbook `RB-STG-03`, and passing validation checks.
- [ ] **Screenshot 3:** High-risk incident (`INC-1001`) showing the **Human Approval Gate** and HTTP 403 RBAC check for unauthorized roles.
- [ ] **Screenshot 4:** Escalated incident after clicking "Reject & escalate", proving execution was blocked.
- [ ] **Screenshot 5:** Validation failure banner and simulated rollback confirmation.
- [ ] **Screenshot 6:** Chronological **Audit Log** table showing categorized evidence, decisions, tool calls, approvals, and outcomes.
- [ ] **Screenshot 7:** **Evaluation & Tools** tab showing the 6-scenario benchmark and formal Tool Registry interfaces.
- [ ] **Screenshot 8:** Terminal output of `npm test` showing **49 tests passed**.

---

## 7. Phase-1 Completion Status vs Phase-2 Plan

| Area | Implemented (Phase-1 Complete — 100% RIO Brief Scope) | Phase-2 Plan (Enterprise Hardening) |
|---|---|---|
| **Agent Architecture** | 10 discrete modular agents (`Agent 00`–`Agent 09`) with Orchestrator control plane | Dynamic multi-agent planner with parallel task execution |
| **Knowledge Retrieval** | 4-source BM25 RAG (`runbooks.json`, `historical_tickets.json`, `system_docs.json`, telemetry) with precision guard | Hybrid dense vector embeddings (`pgvector` / `Qdrant`) + BM25 |
| **LLM Reasoning** | Optional local Ollama adapter with strict JSON schema validation | Fine-tuned SRE model with citation verification |
| **Risk Governance** | Declarative 3-tier policy rules (`config/policy.json`) + HTTP 403 RBAC & 409 idempotency | Enterprise OIDC/SAML SSO, multi-approver quorum |
| **Persistence** | Persistent atomic JSON store (`data/store.json`) with snapshot rollback | PostgreSQL with ACID transactions and audit triggers |
| **Remediation & Intake** | Verified `SIMULATED` scripts, Alertmanager webhook & ITSM ticket intake (`POST /api/tickets`) | Live read-only Prometheus/Jira connectors & sandboxed K8s/Ansible dry-run |
| **Verification & Eval** | `49` automated tests (`npm test`) & 6-scenario 5-KPI evaluation harness | Chaos engineering suite & synthetic fault injection |
