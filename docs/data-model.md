# Data model

[Initial Prisma schema](../apps/api/prisma/schema.prisma)

PostgreSQL 16 holds private operational data and shared market observations. Use UUID primary keys and explicit external IDs. Generate stable demo external IDs. Store UTC instants and integer minor units alongside ISO 4217 currency codes. Serialize monetary integers as strings across JSON boundaries. A new schema is introduced via versioned migrations after Phase 0.

| Boundary | Tables and invariants |
|---|---|
| Identity | `users`, `accounts`, `sessions`, `session_rotations`, `auth_tokens`, `api_tokens`, `subscriptions`. Normalize email for unique lookup. Ownership derives from authenticated context. Protect credentials as prescribed in ADR 005. |
| Private shop records | `shops`, `listings`, `orders`, `order_items`, `fees`, `ad_spend`, `product_costs`, `pod_connections`. Composite owner/parent FKs and indexes bind related rows. Imported IDs are unique within their provider and tenant scope. |
| Shared marketplace | `market_shops`, `market_listings`, `listing_snapshots`, `keywords`, `keyword_metrics`. Source and observation windows are explicit. Only public and synthetic data enter this boundary. |
| Research and monitoring | `keyword_lists`, `keyword_list_items`, `saved_keyword_searches`, `market_watch`, `watch_snapshots`, `change_events`, `watch_digests`. Use owner-scoped references and unique deduplication keys for events. |
| Assistant and operations | `conversations`, `messages`, `plan_usage`, `credit_ledger`, `audit_logs`, `feature_flags`. Conversation children use composite owner FKs. Usage locks on owner/window. Webhook events need unique provider/event IDs. Audit retention uses a separate access policy and removes identifying payloads on purge. |
| Accounting support | Import independent ledger entries before attribution so shop-level fees without an order can still be reconciled. Add date/base/quote keyed FX rates, cost effective ranges and row source provenance before Phase 6 rollups. |

## Ownership and migrations

- Initial schema establishes identity, basic shop commerce and public snapshot keys. Add the remaining tables with the feature that supplies their invariants. For account deletion, disconnect/remove shop links before deleting connected accounts. Validate provider/account consistency on connect.
- Every owner-scoped repository must accept a verified owner context and include the owner in reads, updates and deletes. Treat PostgreSQL RLS as defense in depth after verifying connection-pool integration. Keep administration separate and audit access. Test cross-owner FK and API rejection.
- Add SQL checks for positive order quantities, allowed provider/kind combinations and valid currency; add `pg_trgm` and GIN expressions with lookup migrations. Make historical snapshots append-only through DB permissions or triggers. Verify query indexes with EXPLAIN.
- Migrate in phase order. Use expand, backfill and contract for shared changes. Exercise restore and forward fixes against staging before release.


## Phase 2 shop synchronization

`shops` stores a sync version, status, stage, page offset and listing or ledger window. The worker commits a page and its checkpoint in one transaction under a shop row lock. A version increment fences previously queued work after reconnect or disconnect. The last successful run's upper timestamp is reused as the next incremental watermark.

`shop_ledger_entries` stores signed fee and ledger amounts, references and timestamps. `shop_reviews` stores rating and listing reference. Both tables use owner-plus-shop foreign keys with cascading deletion. The import keeps order and line-item amounts, transaction IDs, dates and listing references. It omits buyer addresses, buyer emails and review text. The receipt total less successful refunds is a provisional import amount. Phase 6 reconciles accounting and costs.


## Phase 3 keyword research

`keywords` identifies provider, normalized term, locale and category. The current detail is cached on the keyword, with one append-only `keyword_metrics` observation per model version and UTC day. `keyword_search_cache` persists short-lived query responses behind the Redis cache. Only public listing-derived phrases enter the searchable corpus, which uses a partial GIN trigram index. The migration role needs permission to install `pg_trgm`.

`keyword_access` stores owner grants and the tracking flag. The owner-bound list and folder tables support bulk imports and atomic moves. `saved_keyword_searches` stores validated filters and reruns against current entitlements.


## Phase 4 marketplace research

Public marketplace prices reuse `market_shops`, `market_listings` and `listing_snapshots`. A live listing inspection stores an append-only daily price observation with currency. Demo shops and listings have stable synthetic IDs and their dated histories are generated on demand without database imports. The demo catalog has 2,000 shops with 25 listings each.

`market_research_grants` records result access per owner, entity kind and provider-prefixed ID. `product_lists` and `product_list_items` use composite owner keys. `market_watch` stores each user's watched shops. Change detection and alert delivery belong to Phase 5.


## Phase 5 optimization and competitor tracking

Owned `listings` gain optional description and image count. Older records can be analyzed with unknown fields until a sync supplies them. Public listing analysis uses the bounded Etsy API record cache. Draft edits stay in the browser.

`market_watch` identifies a target by owner, kind and provider ID or keyword UUID. The migration assigns UUIDs to existing shop watches and retains their owners and targets. In-app alerts start enabled and email starts disabled. `watch_snapshots` stores one observation per owner, watch and UTC date. `change_events` uses the same scope plus the event type and affected record. The daily cursor, snapshot and events commit in one transaction. Deleting a watch removes its dependent observations.

`watch_digests` holds one delivery reservation per owner and UTC day. A confirmed send or failure records a status. `optimizer_credit_uses` holds an owner-scoped request UUID, the fingerprint of the generation inputs, a UTC week, a pending expiry and an optional successful response. Locking on the owner row serializes concurrent reservations.

Apply the migration before deploying Phase 5 API and worker processes. Use a database backup for a schema rollback after Phase 5 data accumulates.


The Phase 5 reliability migration backfills `market_watch.nextCheckAt` from the next UTC day after the last snapshot or the watch's creation time. It indexes the due order and adds indexes for filtered feeds and unread alerts. During a claim, `nextCheckAt` holds the lease deadline. The worker verifies the same deadline in the write transaction and schedules the next check when that transaction commits.


## Phase 6 profit reports

`listing_costs` stores an effective-dated unit amount with a composite owner, shop, and listing key. Report queries select the most recent amount as of the order's UTC date. The synced `orders.saleEligible` field is nullable for older records. Two new ledger indexes cover range summaries and order attribution.

`pod_connections` stores sealed credentials and a versioned sync checkpoint. `pod_charges` has composite owner and shop links to the connection and order. An upsert keyed by the provider's order ID prevents duplicate spend. Cost history remains after removing a token and cascades with deleted shop data. `fx_rates` stores integer-scaled EUR reference rates by observation date and quote currency.
## Phase 7 assistant storage

`assistant_conversations` and `assistant_turns` store private chat history with cascading owner and conversation relationships. Only the authenticated owner can read or mutate a conversation. Successful turns are unique per conversation request UUID. Deleting a conversation removes its messages and clears its cached ledger payloads while preserving usage records for the weekly limit.

`credit_ledger` tracks model and tool reservations. The transaction locks the owning user row and counts current-week reservations and successful calls across this ledger and the existing optimizer credit table. Windows start on Monday at 00:00 UTC. Pending reservations expire after two minutes. Failed operations release the reservation. MCP entries store usage and a request fingerprint without result data.

The existing `api_tokens` table stores hashes, expiry, owner, revocation time, and tool scopes. Access tokens for website sessions use a separate authentication path.

## Phase 8 billing and access

An optional administrator override on `users` takes precedence over the Stripe-derived or fixture plan on `subscriptions`. The shared matrix defines all supported limits. A downgrade applies the new access rules to existing data without deleting the data.

`subscriptions` also holds the active checkout reservation. The Stripe customer and pending offer are linked to a single user. `billing_events` deduplicates accepted Stripe events without storing the webhook payload. `export_usage` stores weekly CSV counts separately from the download content.

`admin_audit_log` stores plan and feature flag changes. Account deletion clears references to the removed user and cascades to their application data. Stripe payment records and external marketplace accounts follow their own retention and deletion processes.
