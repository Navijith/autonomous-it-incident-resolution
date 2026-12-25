# Implementation Status & Milestone Alignment Matrix

> **Project:** OpsPilot — IT Operations Console (Autonomous IT Incident Resolution)  
> **Course / Track:** REVA University RIO Project Track (Center for Artificial Intelligence & Machine Learning)  
> **Milestone Target:** Full Requirements Completion (100% Scope) & Evaluation  
> **Faculty Mentor:** Mr. Aditya Srijan | **Center Lead:** Dr. Nimrita Koul  
> **Evaluation Date:** December 2026  

---

## 1. Feature Implementation Matrix

| Capability Category | Component / Feature | Implementation Status | Technical Mechanism & Verification |
|---|---|---|---|
| **Incident Queue & NOC UI** | High-density Incident Queue Data Table | **Implemented (100%)** | Enterprise table with severity (`SEV-1` to `SEV-4`), status, SLA countdown, environment, and owner. |
| | Filters & Multi-parameter Sorting | **Implemented (100%)** | Filter by severity, status, environment, service, host, and search query. Sort by severity, age, update time. |
| | Operational KPI Strip | **Implemented (100%)** | Real-time counters and MTTA / MTTR calculated strictly from stored timestamp records. |
| | Incident Workspace (Tabbed Detail) | **Implemented (100%)** | 7 structured tabs: Overview, Signals & Evidence, Investigation, Runbook, Remediation, Timeline, PIR. |
| **Alert Intake & Correlation** | Alertmanager Webhook (`/api/alerts/webhook`) | **Implemented (100%)** | Accepts Alertmanager JSON payloads with schema validation. |
| | Deterministic Alert Fingerprinting | **Implemented (100%)** | Groups alerts by `service:environment:instance` within a 4-hour window without losing raw alert events. |
| | Replay Alert Action | **Implemented (100%)** | Live demo endpoint `/api/alerts/replay` to demonstrate correlation in viva. |
| **Investigation & Root Cause** | 9-Agent Modular Coordination | **Implemented (100%)** | Dedicated specialist modules under `agents/` coordinated by `OrchestratorAgent`. |
| | Evidence-Based Hypothesis Formulation | **Implemented (100%)** | Generates hypothesis with confidence band (`High`, `Medium`, `Low`), evidence *for*, evidence *against*, next steps. |
| | Optional Local LLM Adapter | **Implemented (100%)** | Configurable `LLM_PROVIDER=none\|ollama` (default `none` offline). Strict JSON schema validation. |
| **Knowledge Grounding (RAG)** | Approved Runbook Catalogue | **Implemented (100%)** | 3 versioned runbooks in `data/runbooks.json` with preconditions, diagnostic steps, allowed remediation, rollback. |
| | Historical Tickets & System Docs RAG | **Implemented (100%)** | BM25/TF-IDF retrieval (`lib/rag.js`) over `data/historical_tickets.json`, `data/system_docs.json`, runbooks, and telemetry. |
| | Unmatched Incident Fallback | **Implemented (100%)** | If no runbook matches, flags "No approved runbook found" and escalates safely after read-only triage. |
| **Tool Interfaces & Documentation** | Enterprise Tool Registry (`lib/tools.js`) | **Implemented (100%)** | Monitoring, Ticketing, Knowledge Base, and Allowlisted Safe Scripts interfaces with full `TOOL_CALL` audit logging. |
| | Incident Documentation Agent (`Agent 09`) | **Implemented (100%)** | Dedicated module (`agents/incidentDocumentation.js`) generating Handover, PIR, and Auditable Summary (`/summary`). |
| | ITSM Ticket Intake (`/api/tickets`) | **Implemented (100%)** | Validates, creates, and correlates incident tickets alongside Alertmanager webhook alerts. |
| **Evaluation Suite** | 5-Metric Evaluation & Benchmark (`/api/evaluation/run`) | **Implemented (100%)** | Measures Triage Accuracy, MTTR, Remediation Success Rate, Escalation Quality, and Unsafe-Action Prevention across 6 scenarios. |
| **Policy & Approval Gating** | Declarative Policy Engine (`config/policy.json`) | **Implemented (100%)** | Environment-aware rules (`Production` vs `Staging`) and allowlisted paths. |
| | Role-Based Approval Verification | **Implemented (100%)** | Production high-impact actions require `Incident Commander`. `L1 Analyst` attempts fail with HTTP 403. |
| | Approval Idempotency | **Implemented (100%)** | Duplicate approval requests rejected with HTTP 409 Conflict. |
| | Rejection & Escalation Path | **Implemented (100%)** | Operator rejection immediately escalates ticket; remediation action is never executed. |
| **Execution & Self-Healing** | Simulated Action Execution | **Implemented (100%)** | Execution strictly tagged `mode: 'SIMULATED'`. Zero destructive shell or SQL commands executed. |
| | Post-Remediation Health Validation | **Implemented (100%)** | Before/after check comparison against target SLO criteria. |
| | Simulated Rollback & Escalation | **Implemented (100%)** | Enabled on validation failure; restores before-action snapshot and audits rollback. |
| **Operator Tools** | Shift Handover Summary (`/api/incidents/:id/handover`) | **Implemented (100%)** | Generates executive operational brief with current impact, actions taken, and next steps. |
| | Operator Notes & Persistence | **Implemented (100%)** | Operator notes appended with author, role, timestamp, and persisted across restarts. |
| | Post-Incident Review (`/api/incidents/:id/pir`) | **Implemented (100%)** | Structured post-mortem comparing confirmed facts vs hypotheses with follow-up action items. |
| | Service Catalogue (`/api/services`) | **Implemented (100%)** | 6 registered enterprise microservices with dependencies, tier, SLO, and health. |
| **Integrations (Real vs Mock)** | Prometheus / Alertmanager Webhook | **Implemented (100% Mock / Local)** | Integration-compatible local HTTP endpoint. No external Prometheus required. |
| | Ticket / ITSM System (Jira / ServiceNow) | **Mock Adapter / Future Work** | Labeled as `Mock Adapter / Not Connected` in UI. Writes to internal audit stream. |
| | Team Chat / Paging (Slack / PagerDuty) | **Mock Adapter / Future Work** | Labeled as `Mock Adapter (In-App Stream)`. Emits in-app toasts and timeline events. |
| | PostgreSQL Storage & Live Cloud Connectors | **Future Work (Phase 2 / 70% Checkpoint)** | Local persistent JSON file (`data/store.json`) used for single-node prototype stability. |

---

## 2. RIO Assessment Rubric Alignment (Phase 1 Milestones)

| Milestone / Deliverable | Target Weight | OpsPilot Evidence in Repository |
|---|---|---|
| **Literature Survey & Requirements** | 6 Marks | Problem statement, enterprise NOC triage analysis, and real-world failure modes documented in `docs/system-design.md`. |
| **System Design** | 6 Marks | Component architecture, sequence diagrams, and Level 0/1 DFD in `docs/system-design.md`. |
| **Detailed Design** | 6 Marks | 9-agent interfaces, data models, state transition tables, and `config/policy.json` schema. |
| **Core Implementation (~30% $\rightarrow$ ~55%)** | Core Checkpoint | Working enterprise incident queue, alert correlation webhook, 9 specialist agents, role-based safety gates, health checks. |
| **Refine & Debug (~55%)** | Core Checkpoint | State machine transition guards, duplicate approval rejection, validation failure simulation, and rollback path. |
| **Test Case Design & Testing** | 6 Marks | **43 automated tests** across unit, adapter, workflow, and smoke specifications with 100% pass rate. Detailed in `docs/test-plan.md`. |
| **Technical Viva & Defense** | 8 Marks | 5–7 minute technical script with 3 deterministic demo scenarios in `docs/demo-script.md`. |
