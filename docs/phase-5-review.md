# Phase 5 review

Phase 5 ships Listing Optimizer and Competitor Watch.

## Acceptance checklist

- [x] Analyze an owned listing, public Etsy listing reference or demo listing.
- [x] Score title, tags, description and images from 0 to 100. Show applicable keyword and tag opportunities with their expected score impact.
- [x] Generate three title variants with rationale and meter one credit per completed request. Verify the OpenAI request and response shape using a mock.
- [x] Preview the original and edited draft and copy selected text. Listing analysis and watch processing use read-only Etsy requests.
- [x] Watch a shop, listing or keyword. Capture daily observations and show new listings, price, sales, tags and demand changes when evidence is available.
- [x] Filter by item and change type, see the summary and manage in-app alerts and optional email digests per item.
- [x] Enforce UTC history windows and limit trend charts to Growth and Pro.
- [ ] Live provider validation with approved Etsy and OpenAI credentials.
- [x] Approval to proceed on the locally verified scope. Live provider validation remains open.

## Behavior and decisions

- At launch, the score weights title at 35%, tags at 30%, description at 20% and images at 15%. Missing fields earn zero for their checks. Expected gains describe the checklist scoring. Related terms come from public listing samples.
- Free, Starter, Growth and Pro receive 3, 10, 25 and 75 weekly rewrite credits. These are the Phase 5 defaults. The balance resets on Monday UTC. The model receives only the current title and focus phrase. The default local environment returns labeled deterministic rewrites.
- Watch history is today on Free, seven calendar days on Starter and 30 on Growth and Pro. The weekly summary uses the visible part of the past seven days. Public shops use the active Etsy listing sample and the official shop transaction count when supplied. New listing means newly observed in that sample. Live totals for individual listing sales are unavailable.
- A worker polls every minute for watches due for a UTC daily snapshot. The first observation establishes the baseline. Opted-in verified addresses receive at most one digest for the previous UTC day. Digest delivery uses the configured SMTP transport. The local demo clock generates synthetic changes without sending email.
- The migration backfills UUIDs for existing shop watches and retains their owners and target identifiers. Existing synced listings gain description and image count on their next sync.

## Verification

| Check | Result |
|---|---|
| Build and static checks | Build, lint, type checking and Compose configuration passed. |
| Unit | 15 passed, including scoring and diff fixtures. |
| API integration | 20 passed. Phase 5 coverage includes mocked OpenAI, concurrent credit reservations, tenant scope, history and digest deduplication. |
| Browser | 8 passed. The Phase 5 test verifies score changes, clipboard, credits, preferences, feed filters, charts, narrow-screen layout and accessibility. |
| Migration and scheduler | PostgreSQL preserved an existing shop watch and produced the expected Prisma schema. The running worker captured a due listing and persisted a price alert in a separate fixture database. |
| Audit | No high or critical dependency advisories. One existing moderate advisory remains. |

Browser artifacts are `listing-optimizer.png`, `competitor-watch.png` and `competitor-watch-mobile.png`.

Git and the GitHub connector returned HTTP 403 when checking write access to the target repository. The Phase 5 branch and archives are available in the workspace. Live provider checks require configured Etsy and OpenAI credentials.

## Backend reliability follow-up

- PostgreSQL claims up to 30 due watches per cycle. Each claim expires after three minutes. Workers process up to five observations concurrently and share one provider read for each repeated public listing or shop in a batch. Keyword reads still check each owner's access.
- Snapshot and change writes still commit together. The worker schedules a watch for the next UTC day after success, backs off for at least 15 minutes after transient failures, and checks unavailable targets again after 24 hours. New indexes support filtered feeds and unread alerts.
- Optimizer suggestions use the public sample directly. Concurrent requests for the same phrase in one process share the fetch and Redis caches the ranked result for 15 minutes. The optimizer no longer writes inferred focus phrases to the keyword report corpus.
- Rewrite credits check the subscription inside the reservation transaction. If the provider returns an error, the reservation is released when the database is available. An ambiguous result write keeps the reservation until it can be replayed or expires.
- A local PostgreSQL 16 test with 100,000 synthetic watches and 50,000 due rows measured 14.17 ms for the former unbounded read and 0.37 ms for the indexed 30-row claim, including its update. These timings cover the database statements in isolation.
- The follow-up passed 15 unit tests, 22 API integration tests and 8 browser tests. The migration preserved existing schedules and notification preferences on a seeded Phase 5 database. Apply the migration before rolling out the updated backend. A schema rollback after rollout should use a database backup.

## References

- [Etsy Open API](https://developers.etsy.com/documentation/reference/)
- [OpenAI Responses API](https://platform.openai.com/docs/api-reference/responses/create)
- [Phase 5 requirement mapping](traceability.md)
