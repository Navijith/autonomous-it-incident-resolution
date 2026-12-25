# SL 15 (Dec-7): Placement-Readiness Capstone Showcase Package (8 Marks)

> **Event Date:** Dec 7, 2026 | **Track:** Internship Capstone Showcase (8 Marks)  
> **Assessment Criteria (Part B):**
> - Depth of fundamentals & tech-stack mastery demonstrated (**3 Marks**)
> - Placement-readiness evidence — mock interview / resume / portfolio (**3 Marks**)
> - Presentation clarity (**2 Marks**)

---

## 1. 5-Minute Capstone Showcase Script

### Slide 1 — Introduction & Internship Context (45 sec)
"Good morning. Over this semester in the **Center for Artificial Intelligence & Machine Learning** under **Dr. Nimrita Koul** and **Mr. Aditya Srijan**, I worked on **OpsPilot — Autonomous IT Incident Resolution**. The goal was to design an enterprise-grade, safe multi-agent IT operations system while strengthening core CS fundamentals and placement readiness."

### Slide 2 — Tech Stack & Engineering Architecture (60 sec)
- **Runtime:** Node.js 18+ with zero external runtime dependencies (`node:http`, `node:fs`, `node:test`).
- **Multi-Agent Pipeline:** 10 specialized modules (`Orchestrator`, `Alert Correlation`, `Log Analysis`, `Knowledge Retrieval (RAG)`, `Root Cause Analysis`, `Remediation Planning`, `Risk & Policy Gate`, `Execution`, `Validation`, and `Incident Documentation`).
- **Safety & Governance:** Declarative `config/policy.json`, RBAC enforcement (`Incident Commander` vs `L1 Analyst`), explicit state machine (`New -> Investigating -> Awaiting approval -> Mitigating -> Monitoring -> Resolved/Escalated`), and 100% `SIMULATED` tool execution.

### Slide 3 — CS Fundamentals Mastery Applied in This Project (75 sec)
1. **Data Structures & Algorithms:** Built a BM25-weighted lexical RAG retriever (`lib/rag.js`) using hash maps (`Map`/`Set`) for term-frequency scoring and deterministic ranking across runbooks, historical tickets, system docs, and telemetry.
2. **Operating Systems:** Modeled real worker CPU saturation (96.2% CPU retry storms) and staging `/var/tmp/cache` filesystem exhaustion, enforcing strict path allowlists.
3. **Database Management Systems:** Modeled PostgreSQL `max_connections` pool exhaustion (`200/200`) and `pg_stat_activity` idle session diagnostics, plus ACID vs atomic JSON persistence trade-offs.
4. **Computer Networks:** Implemented RESTful APIs, Alertmanager webhook & ITSM ticket intake, HTTP semantic status codes (`201`, `400`, `403`, `409`), and API gateway `503` vs `200` health-probe validation.

### Slide 4 — Debugging & Quality Discipline (45 sec)
- Diagnosed and fixed a real time-window bug in `makeSeed()` where hardcoded dates broke 4-hour alert correlation, a runbook over-matching bug in `lib/rag.js` caught by our `EVAL-05` benchmark, and parallel store race conditions in `node:test` using `STORE_FILE` isolation.
- Achieved **49/49 passing automated tests** across 5 suites and **6/6 passing evaluation benchmark scenarios** (**100% Triage Accuracy** and **100% Unsafe-Action Prevention**).

### Slide 5 — Internship Journey & Placement Readiness (45 sec)
- Progressed from baseline fundamentals and literature survey through System/Detailed Design (Flowchart, UML, DFD), iterative engineering, automated testing, and mock technical interviews.
- Ready for software engineering / AI-systems roles with a demonstrable, documented, and fully tested portfolio project.

---

## 2. Capstone Mock-Interview Quick Defense (Expected Panel Questions)

1. **Q: Why use a deterministic Policy Gate instead of letting the LLM decide risk?**  
   *A:* LLMs are probabilistic and can be misled by noisy logs. Keeping risk classification (`READ_ONLY`, `LOW_RISK`, `HIGH_IMPACT`) in deterministic `config/policy.json` guarantees 100% repeatable unsafe-action prevention and RBAC enforcement.
2. **Q: How does your RAG retriever avoid matching the wrong runbook?**  
   *A:* `lib/rag.js` scores all 4 sources with saturating term-frequency weights, but requires an explicit service match or symptom keyword hit before nominating an actionable runbook—otherwise `Agent 03` returns `runbook: null` and the system escalates safely (`READ_ONLY`).
3. **Q: How do you prevent duplicate executions if two commanders click Approve simultaneously?**  
   *A:* `OrchestratorAgent.approve()` checks both `incident.status === STATES.AWAITING_APPROVAL` and `incident.approval?.approved`, returning `HTTP 409 Conflict` on any duplicate request, and transitions status atomically via `assertTransition()`.
4. **Q: Explain the difference between HTTP 403 and 409 in your API.**  
   *A:* `403 Forbidden` is returned when an unauthorized role (like `L1 Operations Analyst`) tries to approve a Production `HIGH_IMPACT` action; `409 Conflict` is returned for invalid state transitions or duplicate approvals.
5. **Q: What happens when post-action validation fails?**  
   *A:* `ValidationAgent` blocks transition to `Resolved`, transitions to `Validation failed`, and (via `recommendFailureAction` / `autoRollback`) restores the `beforeSnapshot` in simulation and escalates the incident with a `ROLLBACK_COMPLETED` audit entry.

---

## 3. LMS Upload Checklist for Today (Dec-7)
- [ ] **Geo-tagged photo / short video** of your on-campus Capstone Showcase presentation.
- [ ] **Mock-interview evaluation sheet** (signed/graded by mentor/panel).
- [ ] **Updated Resume & Portfolio link** (including the OpsPilot summary bullets from [INTERNSHIP_SUBMISSION_PACK.md](./INTERNSHIP_SUBMISSION_PACK.md)).
- [ ] **Live demo verification** (`npm test` -> 49/49 pass; `npm start` -> Evaluation & Tools tab showing 6/6 benchmark pass).
