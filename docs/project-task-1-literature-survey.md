# Task-1: Literature Survey & Requirement Analysis (SL 2)

> **Project:** Autonomous IT Incident Resolution (`OpsPilot`)  
> **Center:** REVA University — Center for Artificial Intelligence & Machine Learning  
> **Center Lead:** Dr. Nimrita Koul | **Faculty Mentor:** Mr. Aditya Srijan  
> **Schedule Reference:** Part A — SL 2 (Project, 6 Marks)

---

## 1. Literature Survey & Gap Analysis

| # | Paper / Industry System | Core Approach | Key Strengths | Identified Gaps Addressed by OpsPilot |
|---|---|---|---|---|
| 1 | **AIOps for Cloud Incident Management** (Chen et al., IEEE/ACM) | Statistical anomaly detection and alert grouping on metric streams | Reduces alert fatigue across microservice hosts | Lacks natural-language root-cause reasoning grounded in runbooks and historical tickets |
| 2 | **RCACopilot / LLM-based Root Cause Analysis** (Microsoft Research) | Uses LLMs with diagnostic logs and incident summaries to predict root cause | Strong semantic synthesis over unstructured logs | Single-agent prompt pipelines risk hallucinated remediation commands and lack deterministic policy gates |
| 3 | **Retrieval-Augmented Generation (RAG) for Enterprise SRE** (Lewis et al. / Industrial adaptations) | Indexes SOPs and post-mortems for grounded troubleshooting | Anchors responses in approved documentation | Needs strict separation between read-only retrieval and state-mutating execution |
| 4 | **Human-in-the-Loop Safe Automation (PagerDuty / Rundeck patterns)** | Role-based approval workflows before running operational runbooks | Prevents catastrophic outages from automated restarts | Traditional runbook tools do not autonomously correlate alerts, analyze logs, and plan workflows |
| 5 | **Multi-Agent Orchestration Frameworks (LangGraph / ReAct / Planner-Executor)** | Decomposes complex tasks across specialized agents with tool interfaces | Modularity, inspectable intermediate steps, and tool-call traces | Rarely evaluated across end-to-end safety metrics (unsafe-action prevention, escalation quality, validation-driven rollback) |

### Summary of Literature Gaps
1. **Unbounded LLM Execution Risk:** Existing LLM ops prototypes often mix reasoning with execution authority without declarative environment-aware policy gates.
2. **Disconnected Evidence Sources:** Many tools read only logs or only runbooks rather than combining **approved runbooks, historical tickets, system documentation, and live telemetry**.
3. **Weak Post-Action Verification:** Automated scripts frequently assume success upon exit code 0 instead of verifying SLO recovery and triggering rollback/escalation on validation failure.
4. **Incomplete Auditability & Evaluation:** Few prototypes record categorized audit trails (`evidence`, `decision`, `tool_call`, `approval`, `outcome`) or measure all 5 operational KPIs together.

---

## 2. Requirement Analysis (Mapped to RIO Brief)

### Functional Requirements
- **FR-1 (Intake & Correlation):** Accept alerts (`POST /api/alerts/webhook`) and ITSM tickets (`POST /api/tickets`), deduplicating via deterministic fingerprinting (`service:environment:instance`) within a 4-hour window.
- **FR-2 (Multi-Agent Orchestration):** Coordinate 10 specialized agents (`Agent 00` Orchestrator through `Agent 09` Incident Documentation) over a shared incident context.
- **FR-3 (4-Source RAG Grounding):** Retrieve ranked context from approved runbooks, historical tickets, system documentation, and current telemetry (`lib/rag.js`).
- **FR-4 (Formal Tool Interfaces):** Expose modular tool connectors for monitoring, ticketing, knowledge base, and allowlisted safe automation scripts (`lib/tools.js`), auditing every call.
- **FR-5 (Risk Classification & RBAC Approval Gate):** Classify actions as `READ_ONLY`, `LOW_RISK`, or `HIGH_IMPACT`; block production high-impact execution until signed off by an authorized role (`Incident Commander` or `Platform Administrator`).
- **FR-6 (Validation, Rollback & Escalation):** Verify recovery checks after execution; initiate simulated rollback and escalation when validation fails.
- **FR-7 (Auditable Documentation & Evaluation):** Generate Shift Handovers, PIRs, Auditable Summaries, and 5-metric evaluation reports (`lib/evaluation.js`).

### Non-Functional Requirements
- **NFR-1 (Safety Boundary):** 100% `SIMULATED` execution; zero real shell execution, database mutation, or cloud API mutation.
- **NFR-2 (Offline Determinism):** Zero external npm dependencies; operates offline by default (`LLM_PROVIDER=none`) with optional schema-validated local Ollama support.
- **NFR-3 (Security & Integrity):** Strict HTML escaping (`esc()`), explicit state-machine transition guards (`HTTP 409`), RBAC enforcement (`HTTP 403`), and idempotent approval checks.

---

## 3. Concept Self-Check Quiz (10 MCQs — Practice Prep)

1. Why does OpsPilot use deterministic fingerprinting (`service:environment:instance`)?
   - **Ans:** To correlate burst alerts from disconnected monitors into a single incident instead of creating duplicate tickets.
2. Which 4 sources does OpsPilot's RAG engine query?
   - **Ans:** Approved runbooks, historical tickets, system documentation, and current telemetry.
3. Under `config/policy.json`, which tier requires explicit Incident Commander approval?
   - **Ans:** `HIGH_IMPACT` (e.g., restarting a production worker or terminating production DB sessions).
4. What HTTP status code is returned if an `L1 Operations Analyst` attempts to approve a Production `HIGH_IMPACT` action?
   - **Ans:** `403 Forbidden`.
5. What HTTP status code prevents duplicate approval execution (idempotency)?
   - **Ans:** `409 Conflict`.
6. When `LLM_PROVIDER=none`, how does OpsPilot operate?
   - **Ans:** 100% offline using deterministic evidence-grounded rules with zero external network calls.
7. Even when `LLM_PROVIDER=ollama` is enabled, who makes the risk classification decision?
   - **Ans:** The deterministic `PolicyGateAgent` using `config/policy.json` — never the LLM.
8. What happens if an incident matches no approved runbook?
   - **Ans:** It executes `READ_ONLY` triage and escalates safely without fabricating remediation steps.
9. What must succeed before an incident can transition from `Monitoring` to `Resolved`?
   - **Ans:** Post-remediation health validation checks (`ValidationAgent`).
10. Which 5 metrics does OpsPilot's Evaluation Engine measure?
    - **Ans:** Incident-triage accuracy, time-to-resolution (MTTR), successful remediation rate, escalation quality, and unsafe-action prevention.
