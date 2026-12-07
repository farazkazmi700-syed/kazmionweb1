# Phase 3 review

Phase 3 adds Keyword Finder, keyword detail pages, a private research library, daily tracking, listing gap analysis and plan-gated CSV exports. The default environment uses deterministic demo data.

## Acceptance checklist

- [x] Search by country, language and category with autocomplete, virtualized rows, sortable metrics, filters and a column chooser.
- [x] Detail charts, seasonality, price distribution, tags, sampled listings and authorized long-tail variations.
- [x] Owner-scoped folders, lists, bulk paste, moves, saved searches and tracked keywords.
- [x] Keyword gaps against the selected shop's owned listings.
- [x] Server-side Free row selection, detail grants and export entitlements.
- [x] Redis and PostgreSQL cache expiration, trigram suggestions and the demo search latency gate.
- [ ] Live Etsy observations against an approved app.
- [x] Approval to begin Phase 4.

## Verification

| Check | Result |
|---|---|
| Static checks | Frozen lockfile, lint, type check and build passed. |
| Unit tests | Ten passed, including bounded scores, monotonicity, missing calibration and real-shape provider inputs. |
| Integration | Twelve passed, including Free row gating, plan downgrade, owner-scoped library operations, CSV, trigram privacy, cache refill and demo search latency. p95 was 74.3 ms over 24 cold and warm requests against a 400 ms target. |
| Browser | Six passed, including keyboard autocomplete, keyword search, filters, saving and rerunning a search, CSV download, and keyword tracking. |
| Database and worker | All three migrations applied on a fresh PostgreSQL database. A worker smoke test persisted a tracked keyword's daily observation. |
| Audit | No high or critical findings. The existing moderate NestJS advisory remains. |

## Decisions and limitations

- Free receives its exact-query row before server-side filtering and sorting. Other results appear as generic locked placeholders. Starter and above unlock related rows. Growth and Pro can export CSV.
- Demo volume and clicks are synthetic estimates. Live search and clicks stay unknown without a licensed calibration source. Authenticated Etsy API responses are verified using real-shape fixtures. Live Etsy still requires approved application credentials.
- Related phrases use listing tags, title n-grams, TF-IDF and trigram similarity. LLM-generated suggestions depend on the Phase 7 credit and provider workflows.
- Live trend points accumulate through daily snapshots. Missing complete months remain unknown. Related live rows can display sampled evidence. An independently measured match count requires a search for that phrase.
- The GitHub repository remains empty because the connected integration previously denied write access. The cloud's full Docker image build is pending the earlier disk-space limitation. The local API and worker ran against PostgreSQL and Redis.

## References

- [Etsy Open API reference](https://developers.etsy.com/documentation/reference/)
- [PostgreSQL trigram search](https://www.postgresql.org/docs/16/pgtrgm.html)
- [Estimation contracts](estimation.md)
