# Internship Track Deliverables Pack (SL 1, 3, 5, 7, 9, 11, 13)

> **Program:** REVA University RIO Track — Product + Innovation + Applied Research  
> **Innovation Center:** Center for Artificial Intelligence & Machine Learning  
> **Center Lead:** Dr. Nimrita Koul | **Faculty Mentor / Guide:** Mr. Aditya Srijan  
> **Assigned Project / Module:** Autonomous IT Incident Resolution (`OpsPilot`)

> **Note on Personal Evidence:** Written reports, standards examples, meeting minutes templates, and reflection drafts below are pre-filled from the actual `OpsPilot` codebase. Attach your own personal screenshots (coding platform profile, certification, geo-tagged presentation photo, mentor-signed form, and resume/LinkedIn) where marked `[ATTACH PERSONAL SCREENSHOT / SIGNATURE]`.

---

## Master Tracker (All 16 Alternate-Week Deliverables)

| SL | Date | Type | Deliverable & File Link | Marks |
|---|---|---|---|---|
| 1 | Aug-31 | Internship | Onboarding, Org Overview & Fundamentals Baseline (Section 1 below) | 6 |
| 2 | Sep-7 | Project | [project-task-1-literature-survey.md](../project-task-1-literature-survey.md) | 6 |
| 3 | Sep-14 | Internship | Module Presentation & Upskilling Log (Section 2 below) | 6 |
| 4 | Sep-21 | Project | [system-design.md](../system-design.md) | 6 |
| 5 | Sep-28 | Internship | Workplace Coding/Doc Standards & Aptitude Log (Section 3 below) | 6 |
| 6 | Oct-5 | Project | [detailed-design.md](../detailed-design.md) (Flowchart + UML + DFD) | 6 |
| 7 | Oct-12 | Internship | Stakeholder/Mentor Review Minutes & Mock Interview (Section 4 below) | 6 |
| 8 | Oct-19 | Project | Core Implementation ~30% (Run `npm start`, capture Queue & Investigation screenshots) | 6 |
| 9 | Oct-26 | Internship | Industry Tools, Collaboration & Certification Progress (Section 5 below) | 6 |
| 10 | Nov-2 | Project | Refine & Debug ~55% + Bug-Fix Notes ([phase-1-consolidation-and-phase-2-plan.md](../phase-1-consolidation-and-phase-2-plan.md)) | 6 |
| 11 | Nov-9 | Internship | Mid-Internship Feedback, Action Plan & Resume/LinkedIn (Section 6 below) | 6 |
| 12 | Nov-16 | Project | [test-plan.md](../test-plan.md) (49 tests across 5 suites) | 6 |
| 13 | Nov-23 | Internship | Professional Growth & Placement-Readiness Reflection (Section 7 below) | 6 |
| 14 | Nov-30 | Project | [phase-1-consolidation-and-phase-2-plan.md](../phase-1-consolidation-and-phase-2-plan.md) (~70% + Phase-2 Plan) | 6 |
| 15 | Dec-7 | Internship | [CAPSTONE_SHOWCASE_SL15.md](./CAPSTONE_SHOWCASE_SL15.md) | 8 |
| 16 | Dec-14 | Project | [demo-script.md](../demo-script.md) (Viva Technical Defense) | 8 |

---

## Section 1 — SL 1 (Aug-31): Onboarding, Organisational Exposure & Fundamentals Baseline (6 Marks)

### 1.1 Team & Organisational Overview
- **Innovation Center:** Center for Artificial Intelligence & Machine Learning (CAIML), REVA University.
- **Leadership & Guidance:** Led by **Dr. Nimrita Koul** (Center Lead) and mentored by **Mr. Aditya Srijan** (Faculty Mentor / Guide).
- **Problem Context:** Enterprise IT operations teams receive high volumes of alerts, tickets, and logs across disconnected services. The assigned project (`OpsPilot`) builds a governed multi-agent assistant that correlates alerts/tickets, grounds root-cause analysis in approved runbooks, historical tickets, system docs, and telemetry, gates high-impact changes behind human approval, validates recovery, and logs an immutable audit trail.

### 1.2 Assigned Module & Tech Stack Understanding
- **Backend & Orchestration:** Node.js 18+ (`node:http`, `node:fs`, `node:crypto`, `node:test`) with zero third-party runtime dependencies for deterministic offline execution.
- **Agentic Workflow & RAG:** 10 modular specialist agents (`agents/`), BM25/TF-IDF lexical retriever (`lib/rag.js`), declarative policy engine (`config/policy.json`), optional local Ollama LLM adapter (`llm/adapter.js`) with strict JSON schema validation.
- **Frontend Console:** Vanilla HTML5, CSS3, and ES6 (`public/index.html`, `public/styles.css`, `public/app.js`) with strict XSS escaping.

### 1.3 CS Fundamentals Baseline Self-Assessment
| Domain | Core Concepts Applied in OpsPilot | Self-Rating (1-5) | Upskilling Focus |
|---|---|---|---|
| **DSA** | Tokenization, term-frequency maps (`Map`/`Set`), sorting/ranking (`lib/rag.js`), state-graph transitions (`lib/stateMachine.js`) | `[Fill: e.g. 4/5]` | Graph traversal, priority queues, hash maps |
| **OS** | Process CPU saturation, worker restarts, container isolation, `/var/tmp` filesystem limits, HTTP child-process test spawning | `[Fill: e.g. 4/5]` | Process states, IPC, memory/disk I/O monitoring |
| **DBMS** | Connection pool exhaustion (`max_connections`), `pg_stat_activity` idle session locks, ACID vs JSON atomic store | `[Fill: e.g. 4/5]` | Indexing, transactions, isolation levels, connection pooling |
| **CN** | HTTP status codes (200/400/403/409/503), REST APIs, webhooks, TLS handshake latency, P95 latency & gateway timeouts | `[Fill: e.g. 4/5]` | TCP/TLS, reverse proxies, DNS/CDN, load balancing |

---

## Section 2 — SL 3 (Sep-14): Module Presentation & Placement-Aligned Upskilling (6 Marks)

### 2.1 Module Understanding Presentation Outline
1. **Problem:** Alert storms across disconnected Prometheus, Datadog, and APM tools delay MTTR and overload specialists.
2. **Solution Architecture:** 10-agent Orchestrator pipeline with 4-source RAG, deterministic policy gate (`READ_ONLY`, `LOW_RISK`, `HIGH_IMPACT`), and validation-driven rollback.
3. **Safety Guarantee:** 100% `SIMULATED` execution; production high-impact changes require `Incident Commander` sign-off (`HTTP 403` for unauthorized roles).

### 2.2 Evidence Checklist
- `[ATTACH PERSONAL GEO-TAGGED PHOTO]` of on-campus/on-site presentation.
- `[ATTACH PERSONAL SCREENSHOTS]` of LeetCode / HackerRank / GeeksforGeeks problem-solving progress and Node.js/RAG study notes.

---

## Section 3 — SL 5 (Sep-28): Workplace Coding/Documentation Standards & Aptitude Log (6 Marks)

### 3.1 Coding & Documentation Standards Observed & Applied in OpsPilot
1. **Strict Module Boundaries & Single Responsibility:** Each agent lives in its own module under `agents/` (`alertCorrelation.js`, `logAnalysis.js`, `knowledgeRetrieval.js`, `rootCause.js`, `remediationPlanner.js`, `policyGate.js`, `executionAgent.js`, `validationAgent.js`, `incidentDocumentation.js`, `orchestrator.js`) with JSDoc headers explaining responsibility.
2. **Defensive Input Validation & Explicit HTTP Error Codes:**
   - Example from `lib/correlation.js`: `validateAlertPayload()` and `validateTicketPayload()` reject malformed inputs early with HTTP `400`.
   - Example from `agents/orchestrator.js`: `approve()` enforces RBAC (`403`) and idempotency (`409`) before state mutation.
3. **Security Hygiene (XSS Prevention):** Every dynamic string rendered into HTML in `public/app.js` passes through `esc(str)` (`&`, `<`, `>`, `"`, `'`).
4. **Configuration over Hardcoding:** Policy thresholds, environment allowlists, and approver roles live in `config/policy.json`, not scattered in code.
5. **Automated Test Verification:** Every behavior change is paired with deterministic `node:test` specs (`tests/*.test.js`).

### 3.2 Aptitude & Coding-Practice Log
| Week / Date | Platform | Topic Practiced | Problems Solved / Score | Notes |
|---|---|---|---|---|
| Week 3-5 | `[LeetCode / GfG / HackerRank]` | Arrays, HashMaps, Sliding Window | `[e.g., 15 problems]` | Applied hashing/Map concepts in `lib/rag.js` |
| Week 3-5 | `[Aptitude Portal]` | Quantitative & Logical Reasoning | `[e.g., 85% avg]` | Timed 20-min drills |

---

## Section 4 — SL 7 (Oct-12): Stakeholder/Mentor Review & Mock Technical Interview (6 Marks)

### 4.1 Minutes of Mentor Requirement Review Meeting
- **Date:** Oct 12, 2026 | **Reviewer:** Mr. Aditya Srijan (Faculty Mentor)
- **Agenda:** Validate multi-agent workflow, risk classification tiers, RAG grounding scope, and safety boundaries.
- **Decisions & Sign-off Notes:**
  1. Confirmed simulation-only safety boundary (`mode: 'SIMULATED'`)—no real infrastructure mutation allowed.
  2. Confirmed 3-tier risk classification (`READ_ONLY`, `LOW_RISK`, `HIGH_IMPACT`) with mandatory `Incident Commander` approval for Production restarts/DB session termination.
  3. Confirmed requirement to ground decisions in **all 4 sources** (runbooks, historical tickets, system docs, telemetry) and include a **5-metric evaluation suite**.
- **Mentor Sign-off:** `[OBTAIN MENTOR SIGNATURE / LMS CONFIRMATION]`

### 4.2 Mock Technical Interview Feedback Sheet
- **Topics Assessed:** Node.js event loop & HTTP server, REST status codes (403 vs 409), state machines, RAG vs fine-tuning, SQL connection pooling (`pg_stat_activity`).
- **Feedback & Action Taken:** `[Record mentor's mock-interview feedback and attach sheet]`

---

## Section 5 — SL 9 (Oct-26): Industry Tools, Collaboration Practices & Certification (6 Marks)

### 5.1 Tooling & Collaboration Workflow Used
1. **Alert & Ticketing Protocols:** Implemented Alertmanager-compatible webhook ingestion (`POST /api/alerts/webhook`) and ITSM ticket intake (`POST /api/tickets`).
2. **Version Control & Structured Documentation:** Modular repository layout (`agents/`, `lib/`, `data/`, `config/`, `public/`, `tests/`, `docs/`) with `.gitignore`, architecture diagrams (`docs/architecture.dot`, Mermaid), and API specs.
3. **Automated Testing Pipeline:** Native `node --test` runner executing 5 test suites (`49` tests) in under 1 second with isolated store fixtures (`STORE_FILE`).
4. **Certification / Course Progress:** `[ATTACH PERSONAL SCREENSHOT of completed/in-progress technical certification, e.g., AWS/Cloud/GenAI/Node.js]`

---

## Section 6 — SL 11 (Nov-9): Mid-Internship Progress, Feedback & Placement Readiness (6 Marks)

### 6.1 Mid-Internship Action Plan
- **Completed by Midpoint:** Core 9/10-agent orchestration, RBAC approval gate, simulated execution, validation failure & rollback, initial 43-test suite.
- **Mentor Feedback & Response:** Expanded knowledge retrieval to full 4-source RAG (`lib/rag.js`), added formal `ToolRegistry` auditing (`lib/tools.js`), dedicated `IncidentDocumentationAgent`, and 5-metric Evaluation Suite (`lib/evaluation.js`).

### 6.2 Resume / LinkedIn Project Bullets (Ready to Copy)
> **Autonomous IT Incident Resolution Console (`OpsPilot`)** — *Node.js, Multi-Agent Systems, RAG, REST APIs*
> - Engineered a 10-agent IT incident resolution platform correlating Alertmanager webhooks and ITSM tickets via deterministic fingerprinting.
> - Built a zero-dependency BM25-style RAG retriever grounding root-cause hypotheses in approved runbooks, historical tickets, system docs, and telemetry.
> - Implemented declarative policy gating (`READ_ONLY` / `LOW_RISK` / `HIGH_IMPACT`), RBAC approval controls (`HTTP 403/409`), validation-driven rollback, and categorized tool-call auditing.
> - Designed a 6-scenario evaluation benchmark measuring triage accuracy (100%), MTTR, remediation success, escalation quality, and unsafe-action prevention (100%), backed by 49 automated tests.

- `[ATTACH UPDATED RESUME / LINKEDIN SCREENSHOT WITH MENTOR COMMENTS]`

---

## Section 7 — SL 13 (Nov-23): Professional Growth & Placement-Readiness Reflection (6 Marks)

### Structured Reflective Write-Up
Working on **OpsPilot** at the Center for AI & Machine Learning bridged core computer science theory and production-grade software engineering. On the technical front, implementing deterministic alert correlation (`service:environment:instance`), explicit finite-state machine transitions (`lib/stateMachine.js`), and BM25-weighted RAG retrieval (`lib/rag.js`) reinforced how DSA, OS resource contention, DBMS connection pooling, and HTTP/network diagnostics directly shape real reliability engineering.

From a workplace and engineering-discipline perspective, adopting strict input validation, XSS escaping, declarative policy files (`config/policy.json`), categorized audit logging, and automated regression testing taught me that safe AI systems are defined by their **guardrails and observability**, not just model outputs. Discovering and fixing real bugs—such as timestamp drift breaking correlation windows and overly broad lexical matching triggering false runbook selection—sharpened my debugging and root-cause communication skills. Combined with regular DSA/aptitude practice and mock technical interviews, I am confident explaining system architecture, trade-offs, and test evidence in upcoming placement drives and the final Phase-1 viva.
