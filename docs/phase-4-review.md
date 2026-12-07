# Phase 4 review

Phase 4 adds Product Finder, Shop Finder, the Shop Analyzer, product comparison, category opportunities and a private research library with competitor watchlists.

## Acceptance checklist

- [x] Product metrics, price and shop-age filters, format and sales filters, scoped cursor pagination and Free redaction.
- [x] Listing drawer with price and review history, sales estimates, tags and similar listings.
- [x] Comparison for up to four listings, owned product lists and an owned-shop opportunity view.
- [x] Search shops by name or niche, analyze available estimates and public observations, and collect competitors.
- [x] Pro-only performance history and server-side access checks.
- [x] URL-synced filters, virtualized TanStack tables and deterministic demo catalog.
- [ ] Live Etsy verification with an approved application.
- [x] Phase approval. The request to begin Phase 5 approved the next phase.

## Verification

| Check | Result |
|---|---|
| Static checks | Frozen lockfile, lint, type check, build and Compose configuration passed. |
| Unit tests | Twelve passed, including demo fixture scale, listing and shop history, and real-shape Etsy observations. |
| API integration | Fifteen passed. Marketplace checks covered filtering, signed cursor scope, Free rows, Pro reports, four-product comparisons, owner-scoped saves and competitor watches. |
| Browser | Seven passed, including Product Finder filters, product comparison, listing detail, saved products, Shop Analyzer and watchlist. |
| Database | All four migrations applied on an empty PostgreSQL database. |
| Audit | No high or critical dependency findings. One known moderate NestJS advisory remains. |

## Decisions and limitations

- Demo mode generates 50,000 listings and 2,000 shops from stable IDs. Month histories compute on demand with 12 months of slots and unknown values before the listing existed. Six original generated product photographs illustrate demo categories.
- Live browsing uses the Etsy Open API and bounded, cached samples. Unknown live metrics stay empty. Live product price histories accumulate from listing inspections. Live opportunity scores need existing related keyword observations.
- Free receives its canonical marketplace result before sorting or secondary filters. Shop Analyzer permits public aggregates and a single canonical listing. The new listings feed requires a paid plan. Pro gates monthly shop performance at the API.
- Phase 4 persists the watchlist. Phase 5 adds change detection and alerts.
- GitHub write access still returns HTTP 403. The current remote main has independent history and additional user files, so the SellerScope changes remain on a local feature branch. The full Docker image build remains pending the cloud disk-space constraint described in the Phase 1 review.

## Reference

- [Etsy Open API reference](https://developers.etsy.com/documentation/reference/)
- [Estimation contracts](estimation.md)
