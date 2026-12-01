# Dependency-ordered task graph

Owners are role assignments for implementation and review. The next phase starts after approval of the prior phase.

```mermaid
flowchart LR
  P0["0 Architecture"] --> P1["1 Foundations"]
  P1 --> P2["2 Shop connection"] --> P3["3 Keywords"] --> P4["4 Product and shop"]
  P4 --> P5["5 Optimization and watch"] --> P6["6 Profit"] --> P7["7 AI and MCP"]
  P7 --> P8["8 Billing and admin"] --> P9["9 Release"]
  P2 -. "commerce import" .-> P6
  P3 -. "keyword signals" .-> P5
  P4 -. "research service" .-> P7
  P5 -. "watch service" .-> P7
  P1 -. "entitlement defaults" .-> P8
```

| Phase | Owner and critical path | Gate |
|---|---|---|
| 0 | Architect writes ADRs and service design → Data reviews schema and estimates → Frontend reviews UI → QA maps gates → Architect reviews. | Docs, schema validation, traceability and review. |
| 1 | DevOps sets up workspace/Compose/CI → Backend adds config, health and DB migration → Security reviews auth and sessions → Frontend ships UI and shell → QA runs auth suite. | Stack boots, email/password and mocked Google flows pass, lockout and token behavior pass, axe clean. |
| 2 | Backend implements provider and OAuth state → Data builds ingest and ownership indexes → Worker adds checkpoints and limits → Frontend adds connect and sync → Security/QA validate isolation. | OAuth mock and demo flows pass. Real connect requires Etsy app credentials. |
| 3 | Data implements and tests formulas → Backend adds search, cache, gating and lists → Frontend serves results/detail → QA checks search/export and latency. | Formula properties, gating, cache, Playwright and p95 pass. |
| 4 | Data seeds market history and catalog → Backend adds search and compare APIs → Frontend ships tables and details → QA checks pagination and research flow. | UI flow, filter fixtures, gating and URL round trips pass. |
| 5 | Backend adds scoring and watch → Worker implements snapshots/diff/alerts → Frontend builds optimizer and change feed → QA tests deterministic clock and deduplication. | Scoring and diff tests pass, demo change visible. |
| 6 | Data maps ledger and currency → Backend adds COGS/POD import and aggregations → Frontend ships reporting → QA tests rollback and windows. | Profit invariant tests, report reconciliation and CSV flow pass. |
| 7 | Backend builds shared tool dispatch and credit ledger → Security validates token scopes → Frontend adds chat/setup → QA tests citations and SDK client calls. | Tool isolation, retries, credit limits and end-to-end assistant/MCP pass. |
| 8 | Backend adds plan matrix and Stripe events → Frontend builds pricing, usage, marketing, settings and admin → QA verifies plans and deletion. | Entitlements, webhook verification/idempotency and billing lifecycle pass. |
| 9 | Security runs ASVS review → DevOps validates backup, observability and release → QA runs full journey, accessibility and load → Architect signs off. | No high-severity findings, Lighthouse ≥90 and search p95 <400 ms on demo data. |

Service owners keep external credential failures in [Blockers](blockers.md). QA attaches test results and screenshots to phase reviews for implemented screens. DevOps owns repeatable validation, deployment and recovery.
