# Performance report

Lighthouse 13.6 ran against the prerendered homepage on a local production-style build with a fixture canonical origin.

| Metric | Mobile | Desktop |
|---|---:|---:|
| Performance | 100 | 100 |
| Accessibility | 100 | 100 |
| Best practices | 100 | 100 |
| SEO | 100 | 100 |
| Largest contentful paint | 1.04 s | 0.26 s |
| Cumulative layout shift | 0 | 0 |
| Total blocking time | 0 ms | 0 ms |

Kazlytics serves its public pages as HTML without loading the React workspace. The previous workspace build used a 511 kB main JavaScript chunk. The current workspace splits Keyword Finder and Keyword Library into lazy routes. Its two initial JavaScript entries total about 484 kB before compression. The original 2,734,867-byte demo sprite has a 229,634-byte WebP replacement.

These are local lab measurements. Confirm field LCP, INP and CLS, negotiated compression, and TTFB on the approved hosted domain. The prior root URL redirected to the workspace, so no comparable marketing-page baseline exists.

## Phase 9 release checks

Lighthouse 13.6 used mobile emulation against the local production build.

| Page | Performance | Accessibility | Largest contentful paint |
| --- | ---: | ---: | ---: |
| Home | 100 | 100 | 0.91 s |
| Features | 100 | 100 | 0.95 s |
| SKU generator | 100 | 100 | 0.91 s |

The workspace build emits lazy chunks for keyword and market research, optimization, watch, profit, assistant and MCP setup, billing, and administration. PostgreSQL ran EXPLAIN (ANALYZE, BUFFERS) on the restored fixture. Cache lookup used the cache primary key. Watch lookup used the user index and an in-memory sort. Keyword suggestions used the compound keyword index with a prefix and similarity filter. These small fixture queries verify index selection for the sampled plans. Repeat with representative volumes before release.

The k6 smoke test used two virtual users for 12 seconds. Keyword, product, and shop search p95 were 24.49 ms, 296.70 ms, and 21.15 ms respectively. All 60 search-result checks passed with zero failed HTTP requests.
