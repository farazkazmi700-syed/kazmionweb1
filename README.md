# SellerScope

SellerScope is an Etsy seller research and profitability platform. The current workspace includes authentication, shop connection and Keyword Finder. Connected shops sync listings, receipts, line items, fees and reviews.

## Run locally

Use Docker Desktop with Compose, Node.js 22.13 or newer and pnpm 11.25.0.

```sh
cp .env.example .env
pnpm dev:up
```

In Windows PowerShell, use `Copy-Item .env.example .env` for the first command. The Docker build installs the dependencies, generates Prisma Client and builds the apps.

Open [SellerScope](http://localhost:5173) and use the development demo account from `.env.example`, or create your own test account. Verification and reset messages appear in [Mailpit](http://localhost:8025). The API health check is available at [Readiness](http://localhost:5173/api/v1/health/ready). PostgreSQL, Redis, API, web, worker, the mail test sink and the MCP service shell run through Compose.

Google sign-in appears when you provide a client ID and secret and register the callback `http://localhost:5173/api/v1/auth/google/callback`. Email sign-in remains available with the default local configuration. The browser suite uses a local mock identity provider.

## Connect a shop

Open **Connected shops** after signing in. The default local configuration offers **Connect demo shop**. It imports a small synthetic catalog, order, fee and review through the same sync worker.

For Etsy, set `ETSY_KEYSTRING`, `ETSY_SHARED_SECRET` and a persistent 32-byte `ETSY_TOKEN_KEY` encoded as 64 hex characters in `.env`. Set the same values on the API and worker. Register `PUBLIC_ORIGIN/api/v1/auth/etsy/callback` as the exact OAuth callback in your Etsy app settings. Use an Etsy application with the required API access.

## Research keywords

Open **Keyword Finder** and search by term, country, language and category. The default setup uses deterministic demo data. An approved Etsy application enables live listing observations. Live search and click estimates stay unknown until calibrated data is available.

Save a search or organize terms in the **Keyword library**, and open a result to see trend, price distribution, tags and sampled listings. Track a keyword to collect daily observations. CSV export is available on Growth and Pro.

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

For the integration and browser tests, run `docker compose up -d --wait db redis mail`, set `DATABASE_URL` from `.env.example` in your shell, then run the following commands. Test defaults target the local Compose database, Redis and Mailpit.

```sh
pnpm --filter @sellerscope/api db:migrate
pnpm test:integration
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
