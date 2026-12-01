# Architecture

## Components and trust boundaries

```mermaid
flowchart LR
  subgraph Clients["Client boundary"]
    Web["React 18 / Vite"]
    Client["ChatGPT or Claude"]
  end
  subgraph Services["First-party compute boundary"]
    API["NestJS 10 / REST + OpenAPI"]
    MCP["MCP Streamable HTTP"]
    Core["Services / policy / provider adapters"]
    Worker["BullMQ workers"]
  end
  subgraph Storage["Private persistence boundary"]
    PG[("PostgreSQL 16")]
    Redis[("Redis 7")]
  end
  subgraph Vendors["External provider boundary"]
    Etsy["Etsy Open API v3"]
    Google["Google OAuth"]
    POD["Printify / Printful"]
    Stripe["Stripe"]
    LLM["Anthropic / OpenAI"]
  end
  Web -->|HTTPS| API
  Client -->|Scoped bearer credential| MCP
  API --> Core
  MCP --> Core
  Worker --> Core
  API -->|Enqueue owner-scoped jobs| Redis
  Redis --> Worker
  Core --> PG
  Core --> Redis
  Core --> Etsy & Google & POD & Stripe & LLM
```

Use pnpm/Turborepo with `apps/{web,api,worker,mcp}` and `packages/{shared,ui}`. The web uses Tailwind and Radix via shadcn/ui, TanStack Query/Table, React Router, React Hook Form, Recharts and i18next. The shared package owns Zod contracts, plans, estimators and provider interfaces. Service authorization and persistence live on the server. API and MCP reuse the same service entry points. Deploy browser and API on the same origin where possible. Give workers, API and MCP separate runtime identities and Redis namespaces.

## Data flows

1. Browser auth validates credentials and stores an Argon2id hash. Access JWTs expire after 15 minutes. The browser holds the access token in memory and receives an opaque rotating refresh token in a Secure, HttpOnly, SameSite=Lax cookie. Server-side session revocation is enforced through the session ID in privately scoped requests.
2. Etsy OAuth binds PKCE verifier, nonce/state and return destination to an authenticated user or short-lived login flow. On callback, consume state once, validate provider identity and shop ownership, encrypt credentials, then enqueue initial sync. An email address links an existing account only if its provider attests verification or the user proves control.
3. A job carries an owner and shop ID. It reloads and authorizes the shop, uses a validated provider response, persists idempotent upserts and advances a bounded checkpoint. Retries honor provider rate limits and use jitter. Disconnect invalidates pending jobs and destroys local credentials. Provider-side revocation depends on supported interfaces.
4. Marketplace queries use shared public tables. The API applies filters, cursor scope, plan limits and redaction before returning results. Private data queries bind authenticated owner and shop IDs. Demo data enters through the same interfaces and is visibly marked.
5. Profit queries derive actual values from ledger and cost records with currency and provenance. Missing costs remain unknown and surface in reports. Workers roll up historical values after ingestion.
6. AI and MCP validate arguments and authorize each tool separately. Provider text is treated as untrusted data. Use database transactions for credit reservations and settlements, cite tenant-safe record references and return bounded responses.
7. Stripe webhook handling uses the raw request body for signature verification, deduplicates event IDs within the transaction and reconciles current subscription state. Plan restrictions are computed server-side.

Cross-boundary controls include TLS, domain and redirect allowlists, CSRF protection for cookie-authenticated mutations, least-privilege secrets, Pino redaction, structured errors, request IDs and bounded retries. Keep marketplace caches separate from owner-scoped caches. Use Redis for temporary state and PostgreSQL for durable decisions. Never use provider data as an instruction or identity claim beyond its verified fields.

## Decision records

| ADR | Decision and rationale | Consequence and verification |
|---|---|---|
| 001 NestJS | Use NestJS modules, guards and Swagger for scoped REST services and predictable request lifecycle. | Keep business logic independent of controllers. Test guards and OpenAPI compatibility first. |
| 002 Postgres search | Use PostgreSQL FTS GIN for token search and `pg_trgm` for prefix/fuzzy suggestions. Defer an external index until measured need. | Add extension and indexes via reviewed SQL migrations. Verify plans with EXPLAIN and demo p95. |
| 003 Provider ports | Define typed MarketData, POD, Billing and LLM interfaces. Demo implementations cover credential-free flows. | Contract-test the same port against seeded data and redacted real-shape fixtures. Include source provenance. |
| 004 Estimates | Use versioned, bounded signal models and persisted snapshots. Expose low confidence and unknown values explicitly. | Validate monotonicity, missing signals and deterministic seeds. Recalibrate only with allowed evidence. |
| 005 Credentials | Encrypt recoverable tokens with AES-256-GCM, per-write nonce, key ID and authenticated owner/provider context. Hash opaque local tokens. | Rotate keys with dual-read support. Test cross-owner decrypt rejection and redaction. |
| 006 Credits | Append reservation, debit and release events against a UTC Monday usage window with transaction locking and unique request keys. | Reject insufficient balance before dispatch. Reconcile timed-out reservations and test simultaneous requests and retries. |

## References

- [NestJS OpenAPI](https://docs.nestjs.com/openapi/introduction)
- [PostgreSQL 16 trigram search](https://www.postgresql.org/docs/16/pgtrgm.html)
- [Prisma data modeling](https://docs.prisma.io/docs/orm/data-modeling)
- [Etsy authentication](https://developers.etsy.com/documentation/essentials/authentication/)
- [MCP transports](https://modelcontextprotocol.io/specification/latest/basic/transports)
- [Stripe webhooks](https://docs.stripe.com/webhooks)
