# Phase 9 release review

Status as of 2026-12-07. Phase 8 was approved for its verified fixture scope. Phase 9 is the final phase on the roadmap. Release sign-off is pending.

| Requirement | Evidence |
| --- | --- |
| FR-9.1 Security review | [Security review](security.md) records the ASVS controls checked and the remaining hosted checks. Account deletion now requires a recent sign-in. |
| FR-9.2 Supply chain | Gitleaks found zero leaks in the scoped working sources. The dependency audit found one moderate and one low advisory and passed the high-severity gate. Six production CycloneDX SBOMs generated locally. CI generates and uploads the SBOMs. |
| FR-9.3 Performance | The build emits separate route chunks. The [performance report](readiness/PERFORMANCE_REPORT.md) records Lighthouse, PostgreSQL query plans, and search timings. Repeat measurements on the hosted release. |
| FR-9.4 Accessibility | The release browser suite checks public and authenticated entry routes for serious and critical axe violations. Active navigation and visible search, sort, and watch button labels were corrected. |
| FR-9.5 User journeys | Playwright covers account authentication, shop sync, research, optimization and watch, profit, assistant, billing and settings, administration, and public routes. |
| FR-9.6 Search load | k6 passed 60 result checks. Product search p95 was 296.70 ms, keyword search 24.49 ms, and shop search 21.15 ms, against a 400 ms limit per endpoint. |
| FR-9.7 Operations | A PostgreSQL dump and restore into an isolated database matched sample account, shop, and migration counts. [Backup and recovery](readiness/BACKUP_AND_RECOVERY.md) and [deployment](readiness/DEPLOYMENT.md) cover restore, rollback, and observability. |
| FR-9.8 Release handoff | [README](../README.md), [architecture](architecture.md), and the [production checklist](readiness/PRODUCTION_CHECKLIST.md) cover quickstart, the demo path, and release checks. |

## Remaining release checks

- Verify the approved host, HTTPS, environment configuration, alert delivery, and a restore with the hosting owner.
- Validate the live provider and Stripe sandbox flows listed in [Blockers](blockers.md). Obtain the release owner's sign-off after the hosted checks.

## Local verification

- Frozen lockfile installation, lint, typecheck, and the six-package production build passed.
- All 18 unit, 30 integration, and 21 Chromium end-to-end tests passed. The [Playwright report](../playwright-report/index.html) includes workspace and Shop Finder screenshots. The accessibility test found zero serious or critical axe violations across 22 routes.
- Lighthouse measured performance of 100 on each of the three public pages tested, with largest contentful paint between 0.91 and 0.95 seconds.
- The isolated Compose application-image smoke test passed with loopback ports and demo settings. The web page, proxied API readiness and MCP health each returned HTTP 200. The worker stayed running.

## Single-container release package

The default [Compose file](../compose.yaml) now runs one Kazlytics container with one persistent volume. The seven-service layout is available through [the development Compose file](../compose.services.yaml).

The standalone image built successfully. The smoke test verified sign-in, API readiness, MCP authentication enforcement, a real worker job, a PostgreSQL dump and restore, and account and Redis persistence after replacing the container. The default Compose launch left exactly one healthy local container. The web app, API readiness and development inbox each returned HTTP 200. Production startup rejected missing HTTPS, SMTP and session configuration. Hosted verification and release sign-off remain open.
