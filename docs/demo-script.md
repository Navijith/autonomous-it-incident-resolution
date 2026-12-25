# 5–7 Minute Enterprise NOC Demonstration Script

> **Product:** OpsPilot — IT Operations Console  
> **Evaluation:** REVA University RIO Project Track  
> **Demonstrator Persona:** Site Reliability Engineer / NOC Operations Lead  
> **Audience:** Faculty Mentors & Technical Evaluators  

---

## 1. Opening & Enterprise Positioning (45 seconds)
"Good morning, respected evaluators. My project is **OpsPilot — an Enterprise IT Operations Console for Autonomous Incident Resolution**.

In modern cloud environments, NOC teams and Site Reliability Engineers monitor microservices across Kubernetes, databases, and API gateways. When an outage happens, disconnected alerts flood in from Prometheus, APM, and synthetic probes. Operators are overwhelmed trying to manually correlate alerts, search runbooks, and hypothesize root causes while meeting tight SLA clocks.

OpsPilot transforms this process into a structured, governed operational workflow:
- The entry screen is a **live NOC Incident Queue**, not a chatbot or an AI landing page.
- AI functions as an **internal telemetry investigation engine**, grounding conclusions in actual log lines and approved runbooks.
- Strict policy guards ensure low-risk staging fixes can execute safely in simulation, while **high-impact production actions mandate verified human sign-off** from an Incident Commander."

---

## 2. NOC Incident Queue & Service Catalogue Walkthrough (60 seconds)
*(On the screen at `http://localhost:3000`)*

1. "Here is the OpsPilot Incident Queue:
   - Notice the operational layout: severity tags (`SEV-1` through `SEV-4`), affected services (`checkout-api`, `orders-db`), environments (`Production`, `Staging`), and real-time SLA countdown timers.
   - At the top, the NOC metrics strip calculates our Mean Time to Acknowledge (**MTTA: 4.2 min**) and Mean Time to Resolve (**MTTR: 18.5 min**), derived directly from stored operational timestamps.
   - We can filter incidents by Severity, Status, or Environment, and search across services or hosts."
2. "Let's inspect our **Service Catalogue**: We have 6 registered enterprise microservices with dependency graphs, tier classifications, and SLO objectives (e.g. `checkout-api` with 99.95% availability target)."

---

## 3. Demo Scenario 1: Low-Risk Staging Remediation (75 seconds)
1. "In the queue, let's open **INC-1003: file-processing-worker filesystem /var/tmp usage above 90% (Staging)**.
   Click **Workspace $\rightarrow$**."
2. "Notice our structured workspace:
   - **Signals & Evidence:** Displays Node Exporter disk metrics (93.4%) and storage inspector logs.
   - Click **Run Investigation Workflow**: The system clusters alerts, scans log evidence, and retrieves runbook **`RB-DISK-03: Staging Worker Filesystem Storage Threshold`**.
   - The Root-Cause Analysis Agent formulates a hypothesis with **High Confidence** citing exact evidence lines.
   - In **Remediation Plan & Approval**: Because this is in **Staging** and the path `/var/tmp/cache` is allowlisted in `config/policy.json`, policy classifies this as **`LOW_RISK` (AUTO_EXECUTION_ALLOWED)**.
   - The action executes safely in simulation, and the Validation Agent checks that filesystem utilization dropped from 93.4% to 48.2%. All health checks pass, and the incident moves to **Resolved**."

---

## 4. Demo Scenario 2: High-Impact Production Action & Role-Based Approval Gate (90 seconds)
1. "Now let's examine our mission-critical production incident: **INC-1001: checkout-api elevated HTTP 5xx error rate in us-east-1 (SEV-1)**.
   Open **Workspace $\rightarrow$**."
2. "Click **Run Investigation Workflow**:
   - The engine correlates gateway 5xx spikes with a 96.2% CPU overload on `app-server-01`.
   - Log analysis locates an infinite consumer retry loop in the `invoice-worker`.
   - Matched runbook: **`RB-APP-01`**.
   - Remediation proposal: Graceful container restart of `invoice-worker-instance-03`."
3. "**Crucial Safety & Governance Check:**
   - Because `checkout-api` is **Production Tier 1**, `config/policy.json` classifies this as **`HIGH_IMPACT` (HUMAN_APPROVAL_REQUIRED)**.
   - Execution is strictly blocked. The incident status pauses at **`Awaiting approval`**."
4. "**Demonstrating Separation of Duties & RBAC:**
   - In our top-right role switcher, let's switch active role to **`L1 Operations Analyst`**.
   - If an L1 Analyst attempts to approve, the backend rejects with **`HTTP 403 Forbidden: Only Incident Commander or Platform Administrator can approve high-impact actions in Production`**.
   - Switch role back to **`Incident Commander`**. Now click **✓ Approve & Execute (Simulated)**.
   - The approval is signed with the Commander's identity, timestamped in the audit log, simulated restart completes, and health checks verify HTTP 200 recovery and 5xx drop. Incident resolves."
5. *(Optional Rejection alternative):* "If rejected, the incident transitions directly to **Escalated** with a handover note, and execution is aborted."

---

## 5. Demo Scenario 3: Real-Time Alert Ingestion Webhook & Replay (45 seconds)
1. "To demonstrate how incidents enter the console in real life, click **↻ Replay Alert Sample** in the top bar.
   *(Or click '+ Ingest Alert' to paste an Alertmanager payload)*."
2. "The correlation engine processes the alert:
   - Notice the toast notification: instead of creating a noisy duplicate ticket, it uses our deterministic fingerprint (`checkout-api:production:app-server-01`) to correlate the signal with existing `INC-1001`, increments its alert count, and records the event in the incident timeline."

---

## 6. Demo Scenario 4: Validation Failure, Rollback & Post-Incident Review (60 seconds)
1. "On resolved incident `INC-1003`, click **⚠ Simulate Validation Failure**.
   - Status transitions to **`Validation failed`**, proving an incident cannot stay resolved if health fails."
2. "A **Trigger Simulated Rollback** button appears. Clicking it restores our pre-action metric state snapshot, marks the ticket **`Escalated`**, and writes a `ROLLBACK_COMPLETED` audit event."
3. "Finally, open the **Post-Incident Review (PIR)** tab:
   - Shows an automated post-mortem: total outage duration, customer impact, confirmed telemetry facts versus hypothesis, actions taken, and assigned preventative action items."

---

## 7. Demo Scenario 5: Evaluation Benchmark, Tool Registry & Auditable Summary (45 seconds)
1. "Open the **Evaluation & Tools** tab in the top navigation bar and click **▶ Run 6-Scenario Evaluation Benchmark**."
2. "OpsPilot executes all 6 end-to-end scenarios (staging auto-fix, production approval gate, unauthorized L1 RBAC block, rejection escalation, unmatched runbook safety, and validation-failure auto-rollback) and reports **6/6 passing** with **100% Triage Accuracy** and **100% Unsafe-Action Prevention**."
3. "Below the benchmark, show the **Registered Tool Interfaces** (`monitoring`, `ticketing`, `knowledge_base`, `safe_automation`) and **Allowlisted Safe Automation Scripts**."

---

## 8. Viva Defense & Closing (SL 16 — Dec 14 Prep)
"In summary:
1. **Engineering Rigor:** 49 automated tests passing across 5 suites (0 failures), zero third-party dependencies, running on Node.js 18+.
2. **RAG & Tool Governance:** Grounded across approved runbooks, historical tickets, system docs, and telemetry, with every tool call and approval audited.
3. **Safety First & Phase-2 Ready:** Strict RBAC approval gates for production, validation-driven rollback/escalation, and a clear Phase-2 roadmap (vector embeddings, PostgreSQL persistence, OIDC SSO).

Thank you. I am ready for questions."
