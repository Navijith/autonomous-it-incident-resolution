# Detailed Design — Flowchart, UML Diagrams & Data Flow Diagrams (SL 6)

> **Project:** OpsPilot — Autonomous IT Incident Resolution  
> **Schedule Reference:** Part A — SL 6 (Task-3: Detailed Design — Flowchart + UML + DFD, 6 Marks)

This document provides all three required diagram notations—**Flowchart**, **UML Diagrams (Use-Case, Class, Sequence, State)**, and **Data Flow Diagrams (Level 0 Context & Level 1)**—aligned with the 10-agent implementation.

---

## 1. End-to-End Operational Flowchart

```mermaid
flowchart TD
    A([Start: Alert Webhook or ITSM Ticket Received]) --> B[Validate Payload & Generate Fingerprint]
    B --> C{Open Matching Incident within 4h?}
    C -- Yes --> D[Correlate Signal & Update Timeline]
    C -- No --> E[Create New Incident & Initialize SLA Clock]
    D --> F[Operator or API Triggers Investigation]
    E --> F
    F --> G[Agent 00 Orchestrator -> Transition to Investigating]
    G --> H[Agent 01 Alert Correlation & Agent 02 Log Analysis via Tools]
    H --> I[Agent 03 RAG Retrieval: Runbooks + Tickets + Docs + Telemetry]
    I --> J[Agent 04 Root-Cause Hypothesis & Agent 05 Bounded Plan]
    J --> K[Agent 06 Policy Gate Risk Classification]
    K --> L{Risk Tier?}
    L -- READ_ONLY / Unmatched --> M[Transition to Escalated & Generate Summary]
    L -- LOW_RISK --> N[Agent 07 Simulated Execution via Allowlisted Script]
    L -- HIGH_IMPACT --> O[Pause at Awaiting Approval Gate]
    O --> P{Authorized IC Approves?}
    P -- Reject / 403 Unauthorized --> M
    P -- Approve --> N
    N --> Q[Agent 08 Validation Health Checks]
    Q --> R{Health Checks Pass?}
    R -- Yes --> S[Transition to Resolved & Agent 09 PIR/Summary]
    R -- No --> T{Auto-Rollback Enabled?}
    T -- Yes --> U[Restore Pre-Action Snapshot & Escalate]
    T -- No --> V[Set Validation Failed -> Manual Rollback]
    M --> W([End])
    S --> W
    U --> W
    V --> W
```

---

## 2. UML Diagrams

### 2.1 UML Use-Case Diagram

```mermaid
flowchart LR
    M["Monitoring Platform (Prometheus/Datadog)"]
    ITSM["ITSM Desk (Jira/ServiceNow)"]
    L1["L1 Operations Analyst"]
    IC["Incident Commander / Platform Admin"]
    EVAL["Faculty / Technical Evaluator"]

    subgraph OpsPilot["OpsPilot System Boundary"]
        UC1(("Ingest & Correlate Alerts/Tickets"))
        UC2(("Run 10-Agent Investigation & RAG"))
        UC3(("View Evidence, Tool Calls & Runbook"))
        UC4(("Approve / Reject High-Impact Action"))
        UC5(("Trigger Rollback on Validation Failure"))
        UC6(("Generate Handover, PIR & Summary"))
        UC7(("Run 5-Metric Evaluation Benchmark"))
    end

    M --> UC1
    ITSM --> UC1
    L1 --> UC2
    L1 --> UC3
    L1 --> UC6
    IC --> UC2
    IC --> UC4
    IC --> UC5
    IC --> UC6
    EVAL --> UC7
```

### 2.2 UML Class Diagram (Core Agents & Governance Modules)

```mermaid
classDiagram
    class OrchestratorAgent {
        +ToolRegistry toolRegistry
        +analyze(incident, store)
        +approve(incident, store, opts)
        +reject(incident, store, opts)
        +simulateValidationFailure(incident, store, opts)
        +rollback(incident, store, opts)
        +generateSummary(incident)
    }
    class KnowledgeRetrievalAgent {
        +Array runbooks
        +Array historicalTickets
        +Array systemDocs
        +retrieve(incident)
    }
    class RootCauseAnalysisAgent {
        +LLMAdapter llmAdapter
        +analyze(incident, logRes, knowledgeRes)
    }
    class PolicyGateAgent {
        +Object policyConfig
        +evaluate(plan, incident)
        +isAuthorizedToApprove(role, incident)
    }
    class ExecutionAgent {
        +execute(incident, isApproved, role)
        +rollback(incident)
    }
    class ValidationAgent {
        +validate(incident)
        +simulateFailure(incident)
        +recommendFailureAction(incident)
    }
    class IncidentDocumentationAgent {
        +generateHandover(incident)
        +generatePIR(incident)
        +generateSummary(incident)
    }
    class ToolRegistry {
        +Array definitions
        +listTools()
        +invoke(toolName, ctx, handler)
    }

    OrchestratorAgent --> ToolRegistry
    OrchestratorAgent --> KnowledgeRetrievalAgent
    OrchestratorAgent --> RootCauseAnalysisAgent
    OrchestratorAgent --> PolicyGateAgent
    OrchestratorAgent --> ExecutionAgent
    OrchestratorAgent --> ValidationAgent
    OrchestratorAgent --> IncidentDocumentationAgent
```

### 2.3 UML State Machine Diagram

```mermaid
stateDiagram-v2
    [*] --> New: Alert / Ticket Ingest
    New --> Acknowledged: Operator ACK
    New --> Investigating: Analyze
    Acknowledged --> Investigating: Analyze
    Investigating --> Awaiting_approval: HIGH_IMPACT (Production)
    Investigating --> Mitigating: LOW_RISK (Policy Allowlist)
    Investigating --> Escalated: READ_ONLY / Unmatched Runbook
    Awaiting_approval --> Mitigating: Authorized Approval
    Awaiting_approval --> Escalated: Operator Rejection
    Mitigating --> Monitoring: Simulated Execution Complete
    Monitoring --> Resolved: Health Checks PASS
    Monitoring --> Validation_failed: Health Checks FAIL
    Resolved --> Validation_failed: Simulate Failure
    Validation_failed --> Escalated: Rollback Executed
    Resolved --> Closed: PIR Complete
    Escalated --> Closed: Triage Closed
```

---

## 3. Data Flow Diagrams (DFD)

### 3.1 Level 0 DFD (Context Diagram)

```mermaid
flowchart LR
    MON["External Monitoring (Alertmanager / Probes)"] -->|Alert JSON| SYS(("0.0 OpsPilot Incident Resolution System"))
    ITSM["ITSM System (Tickets)"] -->|Ticket Payload| SYS
    OP["NOC Operator / Incident Commander"] -->|Investigation, Approval, Notes| SYS
    SYS -->|Queue, Evidence, Approvals, PIR, Evaluation| OP
    SYS -->|Audited Decisions & Tool Logs| AUDIT[("Audit & Store Persistence")]
```

### 3.2 Level 1 DFD (Internal Process & Data Store Flow)

```mermaid
flowchart TD
    EXT_MON["Monitoring / ITSM"] -->|Raw Alert / Ticket| P1(("1.0 Intake & Fingerprinting"))
    P1 -->|Normalized Incident| D1[("D1: Incident Store")]
    D1 -->|Incident Context| P2(("2.0 Multi-Agent Triage & RAG"))
    D2[("D2: Runbooks, Tickets, Docs")] -->|Grounded Citations| P2
    P2 -->|Hypothesis & Plan| P3(("3.0 Policy Gate & RBAC"))
    D3[("D3: config/policy.json")] -->|Risk Rules| P3
    OP["Incident Commander"] -->|Approve / Reject| P3
    P3 -->|Authorized Plan| P4(("4.0 Simulated Script Execution"))
    P4 -->|Before Snapshot| P5(("5.0 Health Validation & Rollback"))
    P5 -->|Pass / Rollback Outcome| D1
    P2 & P3 & P4 & P5 -->|Categorized Events & Tool Calls| P6(("6.0 Audit, Docs & Evaluation"))
    P6 -->|Handover, PIR, 5-Metric Score| OP
```
