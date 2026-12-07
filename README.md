# Kazlytics

Kazlytics is Kazmion’s Etsy seller research and profitability platform. The current workspace includes authentication, shop connection, Keyword Finder, Product Finder, Shop Finder, Listing Optimizer and Competitor Watch. Connected shops sync listings, receipts, line items, fees and reviews.

## Run locally

Use Docker Desktop with Compose. Start the product with:

```sh
docker compose up -d --build --wait
```

This starts one Kazlytics container with the web server, API, worker, MCP, PostgreSQL, Redis and local development mail. A named volume stores the database, Redis data and generated instance secrets. The separate Compose setup remains available for isolated development and automated tests.

Open [Kazlytics](http://127.0.0.1:5173) and create an account. Verification and reset messages appear in [Mailpit](http://127.0.0.1:8025). Optional local overrides belong in `.env.standalone`. To seed an account, set both `DEMO_EMAIL` and `DEMO_PASSWORD` there before starting the container. Use [API readiness](http://127.0.0.1:5173/api/v1/health/ready) to check startup.

Google sign-in appears when you provide a client ID and secret and register the callback `http://127.0.0.1:5173/api/v1/auth/google/callback`. Email sign-in remains available with the default local configuration. The browser suite uses a local mock identity provider.

The public site includes research guides, plan information, support, and a browser-based calculator. The workspace remains at `/app`. Supply a confirmed HTTPS `KAZLYTICS_SITE_URL` to Compose to generate production canonicals and an indexable sitemap. Local builds stay out of search results by default.

Set `SUPPORT_EMAIL` to enable support delivery. Production support also requires paired Turnstile credentials. Supply `GA4_MEASUREMENT_ID` only for a property you control. Tracking starts after the visitor grants analytics consent.

Local public-site verification with example-only configuration uses:

```sh
KAZLYTICS_SITE_AUDIT=1 pnpm exec playwright test e2e/public-site.spec.ts
```

See the [readiness audit](docs/readiness/FINAL_AUDIT_REPORT.md) and [production checklist](docs/readiness/PRODUCTION_CHECKLIST.md) for deployment gates.

## Connect a shop

Open **Connected shops** after signing in. The default local configuration offers **Connect demo shop**. It imports a small synthetic catalog, order, fee and review through the same sync worker.

For Etsy, set `ETSY_KEYSTRING`, `ETSY_SHARED_SECRET` and a persistent 32-byte `ETSY_TOKEN_KEY` encoded as 64 hex characters in `.env.standalone` for the single container. Register `PUBLIC_ORIGIN/api/v1/auth/etsy/callback` as the exact OAuth callback in your Etsy app settings. Use an Etsy application with the required API access.

## Research keywords

Open **Keyword Finder** and search by term, country, language and category. The default setup uses deterministic demo data. An approved Etsy application enables live listing observations. Live search and click estimates stay unknown until calibrated data is available.

Save a search or organize terms in the **Keyword library**, and open a result to see trend, price distribution, tags and sampled listings. Track a keyword to collect daily observations. CSV export is available on Growth and Pro.

## Research products and shops

Use **Product Finder** to filter listing samples, inspect histories and compare up to four products. Save findings in the **Research library**. Use **Shop Finder** to search by name or niche and add shops to the competitor watchlist. Pro includes shop performance history.

Open **What should I sell next?** with an active synced shop to see related category opportunities. Demo mode generates 50,000 listings for 2,000 shops, with 12 months of history where the listings existed. Marketplace sales, revenue and conversion are labeled estimates. Etsy observations stay separate from the synthetic demo catalog.

## Optimize listings and watch competitors

In **Listing Optimizer**, select a synced listing or paste an Etsy URL or ID. Use `demo-1` with the default local configuration. Edit a draft to see its score update, review keyword and tag ideas, and copy changes into Etsy manually. Set `SELLERSCOPE_OPENAI_API_KEY` in the API environment for AI title rewrites. The default configuration provides labeled demo rewrites.

Watch products, shops or keywords from their research results or details. **Competitor Watch** shows daily changes, a summary and per-item alert settings. Growth and Pro include trend charts. In development, **Advance demo day** simulates another observation for your account.

## Report shop profit

Open **Profit reports** with an active synced shop. Choose a reporting period and currency, then add a dated unit cost or upload a cost CSV. The report shows sales, known expenses, order history, and product balances. Growth and Pro accounts can export order rows.

To connect Printify or Printful, configure the server's `POD_TOKEN_KEY`, then enter an authorized read-only token and provider store ID from **Fulfillment connections**. You can import each batch of fulfilled orders from that screen. For cross-currency costs, import recent ECB rates with `pnpm --filter @sellerscope/api db:fx` using the API environment.

## Verify changes

```sh
pnpm install --frozen-lockfile
pnpm db:generate
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm audit --audit-level high
```

For the integration and browser tests, run `docker compose -f compose.services.yaml up -d --wait db redis mail`, set `DATABASE_URL` from `.env.example` in your shell, then run the following commands. Test defaults target the local Compose database, Redis and Mailpit.

```sh
pnpm --filter @sellerscope/api db:migrate
pnpm test:integration
node scripts/release-load.mjs
pnpm exec playwright install chromium
pnpm test:e2e
```

## Project documents

| Document | Contents |
|---|---|
| [Architecture](docs/architecture.md) | Components, data flows, trust boundaries and decision records |
| [Data model](docs/data-model.md) | Ownership, constraints and migration sequence |
| [Estimation](docs/estimation.md) | Metric definitions, equations and evidence requirements |
| [API contracts](docs/api.md) | Request and response contracts for each API group |
| [UX](docs/ux.md) | Sitemap and screen wireframes |
| [Design tokens](docs/design-tokens.md) | Light and dark palettes, scale and accessibility |
| [Roadmap](docs/roadmap.md) | Dependency-ordered implementation and acceptance gates |
| [Traceability](docs/traceability.md) | Requirement-to-deliverable and planned test mapping |
| [Blockers](docs/blockers.md) | External dependencies and demo paths |
| [Phase 0 review](docs/phase-0-review.md) | Architecture verification and acceptance |
| [Phase 1 review](docs/phase-1-review.md) | Authentication verification and acceptance |
| [Phase 2 review](docs/phase-2-review.md) | Shop connection, sync verification and live Etsy acceptance |
| [Phase 3 review](docs/phase-3-review.md) | Keyword research, limits and verification |
| [Phase 4 review](docs/phase-4-review.md) | Product and shop research, demo catalog and verification |
| [Phase 5 review](docs/phase-5-review.md) | Listing scores, title credits, daily observations and alerts |
| [Phase 6 review](docs/phase-6-review.md) | Profit reporting, cost CSVs, fulfillment and exchange rates |
| [Phase 9 release review](docs/phase-9-review.md) | Release evidence and hosted checks |
