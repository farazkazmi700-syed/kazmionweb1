# Implementation order

The public readiness plan runs alongside the original [SellerScope roadmap](../roadmap.md). The user selected independent readiness work before Phase 6 profit reporting.

| Master steps | Local implementation | Remaining prerequisite |
|---|---|---|
| 1–4 | Audit the existing stack, brand the public pages and workspace, and connect public features to their existing authenticated routes. | Integrated profit and ad reports belong to roadmap Phase 6. Assistant and live billing belong to later roadmap phases. |
| 5–7 | Test mobile and desktop layouts. Prerender pages, canonical metadata, robots and sitemap from the route registry. | Confirm the canonical domain and verify deployed pages once approved. |
| 8–11 | Draft legal notices, add consent and language describing actual data use, create original brand assets, and compress the demo catalog image. | Confirm operating entity, jurisdiction, legal basis, refunds, contacts and final retention. Obtain legal review. |
| 12–17 | Check keyboard and browser behavior, serve HTTP error statuses, validate support submissions, prepare headers and HTTPS rules, and check public links. | Verify TLS and real-host headers, and set monitoring and performance baselines on the approved host. |
| 18–20 | Gate analytics behind consent, support a Search Console verification token and retain official Etsy and OAuth adapters. | Configure GA4, verify the Search Console property, and validate approved live Etsy access. |
| 21–23 | Run regression suites and prepare deployment and recovery documentation. | Public deployment, an approved hosting target, external verification and production sign-off. |

The release decision follows the [production checklist](PRODUCTION_CHECKLIST.md). Deploy a known build and retain the preceding tested build and database backup for rollback.
