# System Design — OpsPilot IT Operations Console

## 1. Executive Summary & Problem Context
OpsPilot is an enterprise-oriented IT Incident Management and Operations Console designed for Network Operations Centers (NOCs) and Site Reliability Engineering (SRE) teams. 

Enterprise environments deploy distributed microservices across heterogeneous infrastructure. When service degradation occurs, monitoring platforms (Prometheus, Datadog, CloudWatch, Synthetic probes) generate floods of disconnected alerts. OpsPilot provides a centralized, governed operational console that:
1. Ingests alerts via Alertmanager-compatible webhooks and deterministically groups signals using fingerprinting.
2. Organizes incidents in a high-density, filterable Incident Queue with SLA clocks and service tiers.
3. Coordinates a controlled 10-agent investigation workflow grounded in real logs, metrics, historical tickets, system docs, and approved runbooks via formal tool interfaces.
4. Classifies operational blast radius (`READ_ONLY`, `LOW_RISK`, `HIGH_IMPACT`) and enforces role-based human approval gates before executing high-impact actions.
5. Validates recovery using post-action health checks and supports validation-driven simulated rollbacks and escalation.
6. Preserves a categorized immutable audit trail, generates Shift Handovers, PIRs, and Auditable Summaries, and measures all 5 evaluation KPIs.

---

## 2. System Architecture & Component Diagram

```mermaid
flowchart TD
    subgraph Client["NOC Operator Console (Browser)"]
        QUEUE["Incident Queue (Data Table & Filters)"]
        WORKSPACE["Incident Workspace (Tabbed Drawer)"]
        OVERVIEW["Operations Overview & MTTA/MTTR"]
        CATALOGUE["Service Catalogue & Runbook Library"]
        ROLE_SELECT["Demo Role Switcher (Analyst / Commander / Admin)"]
    end

    subgraph Ingestion["Alert Intake & Correlation Layer"]
        WEBHOOK["Alertmanager Webhook Receiver (/api/alerts/webhook)"]
        FINGERPRINT["Deterministic Fingerprint Engine (service:env:instance)"]
        CORRELATOR["Time-Window Alert Correlator (4h Window)"]
    end

    subgraph Core["OpsPilot Application Engine (Node.js 18+)"]
        API["REST API Dispatcher"]
        SM["ITIL/NOC State Machine (New -> Ack -> Inv -> Mit -> Mon -> Res)"]
        METRICS_ENG["Operational Metrics Engine (MTTA, MTTR, SLAs)"]
        
        subgraph Agents["10-Agent Operations Engine"]
            ORCH["Agent 00: Orchestrator Agent (Control Plane)"]
            AC["Agent 01: Alert Correlation Agent"]
            LA["Agent 02: Log Analysis Agent"]
            KR["Agent 03: Knowledge Retrieval Agent (4-Source RAG)"]
            RCA["Agent 04: Root Cause Analysis Agent"]
            RP["Agent 05: Remediation Planning Agent"]
            POL["Agent 06: Risk & Policy Gate Agent"]
            EXEC["Agent 07: Execution Agent (SIMULATED)"]
            VAL["Agent 08: Validation Agent (Health Checks)"]
            DOC["Agent 09: Incident Documentation Agent"]
        end

        TOOLS["Tool Registry (Monitoring / Ticketing / RAG / Safe Scripts)"]
        EVAL["5-Metric Evaluation Engine"]
        ADAPTER["Optional Local LLM Adapter (none | ollama)"]
    end

    subgraph Data["Persistence & Assets Layer"]
        STORE[("Internal Data Store (data/store.json)")]
        SERVICES[("Service Catalogue (data/services.json)")]
        RUNBOOKS[("Approved Runbooks (data/runbooks.json)")]
        TICKETS[("Historical Tickets (data/historical_tickets.json)")]
        SYSDOCS[("System Docs (data/system_docs.json)")]
        POLICY[("Remediation Policy (config/policy.json)")]
    end

    WEBHOOK --> FINGERPRINT
    FINGERPRINT --> CORRELATOR
    CORRELATOR <--> STORE

    QUEUE & WORKSPACE & OVERVIEW & CATALOGUE <--> API
    API --> SM
    API --> METRICS_ENG
    METRICS_ENG <--> STORE
    API --> ORCH

    ORCH --> AC & LA & KR
    KR <--> RUNBOOKS
    ORCH --> RCA
    RCA -.-> ADAPTER
    ORCH --> RP
    ORCH --> POL
    POL <--> POLICY

    POL -->|Low Risk (Staging)| EXEC
    POL -->|High Impact (Prod)| WORKSPACE
    WORKSPACE -->|Incident Commander Approval| ORCH
    EXEC --> VAL
    VAL -->|PASS| ORCH
    VAL -->|FAIL| ORCH
    ORCH --> STORE
```

---

## 3. End-to-End Workflow Sequence Diagram

```mermaid
sequenceDiagram
    autonumber
    actor Monitoring as Prometheus / Alertmanager
    actor Operator as NOC Operator / Incident Commander
    participant API as Ingestion & REST API
    participant Correlator as Alert Fingerprint Engine
    participant Store as Local Data Store
    participant Orch as Orchestrator Agent (00)
    participant Agents as Investigation Agents (01-05)
    participant Policy as Policy Gate Agent (06)
    participant Exec as Execution Agent (07)
    participant Val as Validation Agent (08)

    Monitoring->>API: POST /api/alerts/webhook (JSON Alert Payload)
    API->>Correlator: processIncomingAlert(payload)
    alt Matching Fingerprint & Open Incident Exists
        Correlator->>Store: Append alert to existing incident & record timeline event
        Correlator-->>API: 201 Correlated with existing incident
    else No Matching Open Incident
        Correlator->>Store: Create new incident (SEV-1 to SEV-4, SLA clock initialized)
        Correlator-->>API: 201 Incident Created
    end

    Operator->>API: Open Incident & POST /analyze
    API->>Orch: analyze(incident)
    Orch->>Agents: Correlate alerts (01), analyze logs (02), retrieve runbook (03)
    Agents-->>Orch: Evidence items & matched runbook
    Orch->>Agents: Formulate hypothesis (04) & draft remediation plan (05)
    Agents-->>Orch: Hypothesis with evidence for/against, bounded action
    Orch->>Policy: evaluate(plan, incident)
    Policy-->>Orch: Risk classification (LOW_RISK vs HIGH_IMPACT)

    alt Staging & Low Risk (Allowlisted Path)
        Orch->>Exec: execute(incident, isApproved=false)
        Exec-->>Orch: State snapshot captured, action simulated
        Orch->>Val: validate(incident)
        Val-->>Orch: Health checks PASS
        Orch->>Store: Update status -> Resolved, audit logged
    else Production & High Impact (e.g. Worker Restart)
        Orch->>Store: Status set to Awaiting approval
        Orch-->>API: Approval Gate required
        API-->>Operator: Display Approval Gate with rationale & required role
        
        alt Operator is Unauthorized (e.g. L1 Analyst)
            Operator->>API: POST /approve (Role: L1 Analyst)
            API-->>Operator: 403 Forbidden (Requires Incident Commander)
        else Operator is Authorized (Incident Commander)
            Operator->>API: POST /approve (Role: Incident Commander)
            API->>Orch: approve(incident, { role: Incident Commander })
            Orch->>Exec: execute(incident, isApproved=true)
            Exec-->>Orch: State snapshot captured, action simulated
            Orch->>Val: validate(incident)
            Val-->>Orch: Health checks PASS
            Orch->>Store: Update status -> Resolved, audit logged
        else Operator Rejects Action
            Operator->>API: POST /reject
            API->>Orch: reject(incident)
            Orch->>Store: Update status -> Escalated (Action never executed)
        end
    end
```

---

## 4. NOC Incident Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> New: Webhook Ingest
    New --> Acknowledged: Operator ACK
    New --> Investigating: Start Investigation
    Acknowledged --> Investigating: Start Investigation
    Investigating --> Awaiting_approval: High-Impact Action (Production)
    Investigating --> Mitigating: Low-Risk Action (Staging)
    Awaiting_approval --> Mitigating: Commander Approval
    Awaiting_approval --> Escalated: Rejection
    Mitigating --> Monitoring: Execution Complete
    Monitoring --> Resolved: Health Checks PASS
    Monitoring --> Validation_failed: Health Checks FAIL
    Resolved --> Validation_failed: Simulate Failure (Demo)
    Validation_failed --> Escalated: Trigger Rollback
    Escalated --> Closed: Manual Triage Complete
    Resolved --> Closed: Post-Incident Review
    Closed --> [*]
```

---

## 5. Security & Safety Boundaries
1. **100% Simulated Execution:** No real operating system shell commands (`exec`, `spawn('bash')`), SQL queries, service restarts, or file deletions occur.
2. **Explicit Role-Based Access Control:** High-impact production changes strictly enforce authorization. An `L1 Operations Analyst` cannot approve a production restart (`HTTP 403 Forbidden`).
3. **Idempotent Approvals:** Duplicate approval requests are rejected with `HTTP 409 Conflict`.
4. **Offline by Default:** `LLM_PROVIDER=none` requires zero network access, zero external APIs, and zero credentials.
5. **Clear Operational Transparency:** Integrations that are mock-only (`Jira / ITSM`, `Slack / PagerDuty`) are clearly labeled as `Mock Adapter / Not Connected`.
