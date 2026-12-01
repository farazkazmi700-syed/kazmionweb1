# Data model

[Initial Prisma schema](../apps/api/prisma/schema.prisma)

PostgreSQL 16 holds private operational data and shared market observations. Use UUID primary keys and explicit external IDs. Generate stable demo external IDs. Store UTC instants and integer minor units alongside ISO 4217 currency codes. Serialize monetary integers as strings across JSON boundaries. A new schema is introduced via versioned migrations after Phase 0.

| Boundary | Tables and invariants |
|---|---|
| Identity | `users`, `accounts`, `sessions`, `session_rotations`, `auth_tokens`, `api_tokens`, `subscriptions`. Normalize email for unique lookup. Ownership derives from authenticated context. Protect credentials as prescribed in ADR 005. |
| Private shop records | `shops`, `listings`, `orders`, `order_items`, `fees`, `ad_spend`, `product_costs`, `pod_connections`. Composite owner/parent FKs and indexes bind related rows. Imported IDs are unique within their provider and tenant scope. |
| Shared marketplace | `market_shops`, `market_listings`, `listing_snapshots`, `keywords`, `keyword_metrics`. Source and observation windows are explicit. Only public and synthetic data enter this boundary. |
| Research and monitoring | `keyword_lists`, `keyword_list_items`, `saved_searches`, `watchlists`, `watch_items`, `change_events`, `notifications`. Use owner-scoped references and unique deduplication keys for events. |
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
