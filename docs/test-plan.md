# Test Plan & Verification Suite — OpsPilot IT Operations Console

## 1. Test Environment & Prerequisites
- **Runtime:** Node.js 18.0.0 or higher (Native `node:test` runner).
- **Dependencies:** 0 third-party npm packages required.
- **Port:** Configurable (default `3000` for app, `3137` for integration tests).
- **Execution Mode:** 100% offline, safe simulation. Zero production credentials or external connections.

---

## 2. Test Architecture & Structure
The automated test suite is organized into **five** test specifications (**49 tests total**):

1. **`tests/agents.test.js` (Specialist Unit Suite - 10 Tests):**
   - Verifies each of the 9 specialist agents individually with isolated inputs.
   - Tests runbook keyword retrieval and unmatched runbook graceful degradation.
   - Tests policy classification against declared rules in `config/policy.json`.
   - Tests execution guard preventing unauthorized high-risk execution.

2. **`tests/llm.test.js` (Adapter & Safety Suite - 5 Tests):**
   - Verifies default `LLM_PROVIDER=none` operation (deterministic, 0 network).
   - Validates strict JSON schema parsing and rejection of malformed outputs.
   - Verifies that policy gating and risk decisions remain 100% deterministic outside the LLM.

3. **`tests/operations.test.js` (Enterprise Operations & Alert Ingestion Suite - 5 Tests):**
   - Verifies Alertmanager-style webhook ingestion (`POST /api/alerts/webhook`).
   - Verifies deterministic alert fingerprinting and deduplication within time windows.
   - Verifies rejection of malformed payloads with descriptive error codes.
   - Verifies operational KPI calculations (MTTA, MTTR) derived strictly from stored records.

4. **`tests/smoke.test.js` (End-to-End API Suite - 13 Tests):**
   - Spawns test HTTP server and tests end-to-end REST API endpoints.
   - Incident queue filtering by severity, environment, service, and search queries.
   - Low-risk automated remediation flow (`INC-1003`).
   - High-impact approval-gated flow (`INC-1001`).
   - Role-based authorization: asserts HTTP 403 when unauthorized role attempts approval.
   - High-impact rejection and escalation flow (`INC-1001`).
   - Operator notes recording and persistence.
   - Simulated validation failure, rollback, and audit log generation.
   - Shift handover and Post-Incident Review (PIR) endpoint generation.

5. **`tests/workflow.test.js` (State Machine & Governance Suite - 10 Tests):**
   - Validates explicit incident lifecycle transitions (`New` $\rightarrow$ `Acknowledged` $\rightarrow$ `Investigating` $\rightarrow$ `Mitigating` $\rightarrow$ `Monitoring` $\rightarrow$ `Resolved`).
   - Asserts rejection of illegal state transitions with `HTTP 409 Conflict`.
   - Verifies duplicate approval requests are prevented (idempotency).
   - Asserts that incidents cannot reach `Resolved` status without passing health checks.
   - Verifies rollback requires prior validation failure and restores before-action snapshot.
   - Validates audit trail integrity and actor accountability.

6. **`tests/requirements.test.js` (Full RIO Requirements & Evaluation Suite - 6 Tests):**
   - Verifies 4-source RAG grounding (`runbooks`, `historical_tickets`, `system_docs`, `telemetry`).
   - Verifies Tool Interface invocations (`monitoring`, `ticketing`, `knowledge_base`, `safe_automation`) and categorized audit logs.
   - Verifies `IncidentDocumentationAgent` Auditable Summary generation (`/api/incidents/:id/summary`).
   - Verifies ITSM ticket intake (`POST /api/tickets`) creation and correlation.
   - Verifies validation-driven automatic rollback and escalation (`autoRollback: true`).
   - Verifies the 6-scenario, 5-metric Evaluation Benchmark (`POST /api/evaluation/run`).

---

## 3. Test Coverage Matrix (49 Tests Total)

| Test ID | Test Suite | Description | Inputs | Expected Output | Status |
|---|---|---|---|---|---|
| **TC-AG-01** | `agents.test.js` | Alert Correlation Agent clustering | 2 seeded alerts | Grouped into unified context with source list | **PASS** |
| **TC-AG-02** | `agents.test.js` | Log Analysis Agent error isolation | 3 log lines (1 err, 1 warn) | 1 ERROR, 1 WARN, tagged evidence items | **PASS** |
| **TC-AG-03** | `agents.test.js` | Knowledge Retrieval matched runbook | Database incident keywords | Returns `RB-DB-02` with 4 approved steps | **PASS** |
| **TC-AG-04** | `agents.test.js` | Knowledge Retrieval unmatched fallback | Unmatched anomaly keywords | Returns `runbook: null`, score 0, clean message | **PASS** |
| **TC-AG-05** | `agents.test.js` | Root Cause Analysis evidence refs | Telemetry & log findings | Hypothesis string, confidence > 0.8, evidence refs | **PASS** |
| **TC-AG-06** | `agents.test.js` | Remediation Planner bounded action | Knowledge & root cause | Bounded action plan & expected metric checks | **PASS** |
| **TC-AG-07** | `agents.test.js` | Policy Gate risk classification | Restart vs Idle DB session | HIGH_IMPACT (`HUMAN_APPROVAL_REQUIRED`) vs LOW_RISK (`AUTO`) | **PASS** |
| **TC-AG-08** | `agents.test.js` | Execution Agent simulated safety | Action execution request | Mode: SIMULATED, prevents unapproved high-risk | **PASS** |
| **TC-AG-09** | `agents.test.js` | Validation Agent recovery checks | Telemetry metrics | Passing before/after checks; supports failure mode | **PASS** |
| **TC-AG-10** | `agents.test.js` | Orchestrator low-risk staging workflow | Full incident lifecycle | New -> Investigating -> Mitigating -> Monitoring -> Resolved | **PASS** |
| **TC-LM-01** | `llm.test.js` | LLM Adapter default offline provider | `LLM_PROVIDER=none` | Offline provider, zero network requests | **PASS** |
| **TC-LM-02** | `llm.test.js` | LLM Adapter null fallback | None provider draft | Returns null, enabling deterministic rules | **PASS** |
| **TC-LM-03** | `llm.test.js` | JSON Schema validator valid output | Compliant hypothesis JSON | Returns `true` | **PASS** |
| **TC-LM-04** | `llm.test.js` | JSON Schema validator invalid output | Malformed / boundary error | Returns `false` (safely rejects) | **PASS** |
| **TC-LM-05** | `llm.test.js` | Policy Gate independence from LLM | High-impact action | Remained strictly HIGH_IMPACT under policy rule | **PASS** |
| **TC-OP-01** | `operations.test.js` | Ingest Alertmanager webhook payload | Valid JSON alert payload | HTTP 201 Created, sets SEV-1, creates incident | **PASS** |
| **TC-OP-02** | `operations.test.js` | Duplicate alert correlated | Same service/env/instance | Increments alert count, records timeline event | **PASS** |
| **TC-OP-03** | `operations.test.js` | Malformed alert rejected | Missing required service | Throws descriptive validation error | **PASS** |
| **TC-OP-04** | `operations.test.js` | Fingerprint normalization | Mixed case and spaces | Normalized `service:env:instance` hash | **PASS** |
| **TC-OP-05** | `operations.test.js` | MTTA / MTTR metric derivation | Stored incident timestamps | Calculated MTTA and MTTR values derived from store | **PASS** |
| **TC-SM-01** | `smoke.test.js` | Server health & product identity | GET `/api/health` | HTTP 200, status: ok, mode: SIMULATED_DEMO | **PASS** |
| **TC-SM-02** | `smoke.test.js` | Service and Runbook catalogues | GET `/api/services` & runbooks | Registered services (checkout-api, orders-db) | **PASS** |
| **TC-SM-03** | `smoke.test.js` | Queue search, filters and sort | Filter severity & environment | Correct subset returned | **PASS** |
| **TC-SM-04** | `smoke.test.js` | Webhook alert ingestion & correlation | POST `/api/alerts/webhook` | 1st call creates, 2nd call correlates | **PASS** |
| **TC-SM-05** | `smoke.test.js` | Replay alert endpoint | POST `/api/alerts/replay` | Correlates with existing `INC-1001` | **PASS** |
| **TC-SM-06** | `smoke.test.js` | Staging low-risk automated remediation | POST `/analyze` on `INC-1003` | Status -> Resolved, LOW_RISK, checks pass | **PASS** |
| **TC-SM-07** | `smoke.test.js` | Production SEV-1 approval gate | POST `/analyze` on `INC-1001` | Pauses at Awaiting approval, HIGH_IMPACT | **PASS** |
| **TC-SM-08** | `smoke.test.js` | Unauthorized role approval blocked | POST `/approve` with L1 Analyst | HTTP 403 Forbidden | **PASS** |
| **TC-SM-09** | `smoke.test.js` | Authorized Incident Commander approval | POST `/approve` with Commander | HTTP 200, Resolved, SIMULATED mode | **PASS** |
| **TC-SM-10** | `smoke.test.js` | Operator rejection halts execution | POST `/reject` on `INC-1001` | HTTP 200, Escalated, no execution record | **PASS** |
| **TC-SM-11** | `smoke.test.js` | Operator notes persist in timeline | POST `/api/incidents/:id/notes` | HTTP 201, note recorded, visible in incident detail | **PASS** |
| **TC-SM-12** | `smoke.test.js` | Validation failure simulation & rollback | POST failure & rollback | HTTP 200, Escalated, SIMULATED_ROLLBACK audited | **PASS** |
| **TC-SM-13** | `smoke.test.js` | Handover and PIR endpoints | GET handover & pir | HTTP 200, structured reports returned | **PASS** |
| **TC-WF-01** | `workflow.test.js` | State transition validity rules | Valid vs invalid transitions | Allows legitimate transitions, throws 409 on invalid | **PASS** |
| **TC-WF-02** | `workflow.test.js` | High-risk gate execution pause | High-risk incident | Pauses at `Awaiting approval`, `execution: null` | **PASS** |
| **TC-WF-03** | `workflow.test.js` | Unauthorized role rejected | L1 Analyst approving SEV-1 | Throws 403 error | **PASS** |
| **TC-WF-04** | `workflow.test.js` | Human approval execution unlock | Incident Commander payload | Status -> `Resolved`, approval audited, exec recorded | **PASS** |
| **TC-WF-05** | `workflow.test.js` | Duplicate approval rejection | 2nd approval request | Throws 409 Conflict | **PASS** |
| **TC-WF-06** | `workflow.test.js` | Human rejection halts remediation | Operator rejection payload | Status -> `Escalated`, no execution created | **PASS** |
| **TC-WF-07** | `workflow.test.js` | Resolution blocked without validation | Failing validation mock | Status transitions to `Validation failed`, not Resolved | **PASS** |
| **TC-WF-08** | `workflow.test.js` | Rollback precondition enforcement | Rollback without failure | Throws 409; succeeds only after validation failure | **PASS** |
| **TC-WF-09** | `workflow.test.js` | Operator notes persist in timeline | Add note to incident | Note appended to `incident.notes` and `incident.timeline` | **PASS** |
| **TC-WF-10** | `workflow.test.js` | Handover and PIR report generation | Handover and PIR methods | Returns structured objects with action items | **PASS** |
| **TC-RQ-01** | `requirements.test.js` | 4-Source RAG Grounding | `INC-1001` context | Returns `RB-APP-01`, `TKT-8841`, `DOC-CHK-01`, telemetry | **PASS** |
| **TC-RQ-02** | `requirements.test.js` | Tool Interfaces & Categorized Audit | Analyze `INC-1003` | Records >=5 `toolCalls` and categorized audit events | **PASS** |
| **TC-RQ-03** | `requirements.test.js` | Incident Documentation Agent Summary | `INC-1003` analysis | Returns structured summary + Markdown report | **PASS** |
| **TC-RQ-04** | `requirements.test.js` | ITSM Ticket Intake & Correlation | `POST /api/tickets` | Creates incident and correlates matching ticket | **PASS** |
| **TC-RQ-05** | `requirements.test.js` | Validation Auto-Rollback & Escalation | `autoRollback: true` | Restores snapshot, sets `Escalated`, audits rollback | **PASS** |
| **TC-RQ-06** | `requirements.test.js` | 5-Metric Evaluation Benchmark | `POST /api/evaluation/run` | 6/6 scenarios pass with 100% triage & safety scores | **PASS** |

---

## 4. Test Execution Evidence

```
> autonomous-it-incident-resolution@1.0.0 test
> node --test

# Subtest: Specialist Agents Unit Tests (10 tests) - ok
# Subtest: Optional LLM Adapter & Safety Tests (5 tests) - ok
# Subtest: Enterprise Operations & Alert Ingestion Tests (5 tests) - ok
# Subtest: Full RIO Requirements Verification Tests (6 tests) - ok
# Subtest: End-to-End API Smoke Tests (13 tests) - ok
# Subtest: State Machine & Enterprise Governance Tests (10 tests) - ok

# tests 49
# suites 5
# pass 49
# fail 0
```
