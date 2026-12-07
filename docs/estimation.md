# Estimation contracts

All modeled fields show “est.” with methodology and confidence available in the interface and API. Observed listing counts, prices, favorites and reviews show their observed date and source. Unknown metrics use `null`. Demo values are synthetic. Never present public shop or listing estimates as actual transactions.

## Baseline keyword model

Let `N(x; k) = clamp(log(1 + max(0, x)) / log(1 + k), 0, 1)` for positive calibration anchor `k`. Evaluate one category/locale at a time, deduplicating the first 50 listings. Review velocity is the count of newly observed reviews over the last 30 days, computed only from a complete observation window. Let `F`, `R`, `V` be medians of favorites, total reviews and review velocity over available listings. Let `C` be the provider result count.

- Competition score is `100 × (0.60 N(C; 50000) + 0.25 N(F; 1000) + 0.15 N(R; 500))`.
- Demand score is `100 × (0.45 N(F; 1000) + 0.55 N(V; 50))`.
- Trend is `clamp((mean(last 3 complete months) - mean(previous 3 complete months)) / max(mean(previous 3 complete months), 1), -1, 1)`, using stored demand scores. Rising is above 0.10, falling is below -0.10 and the remainder is steady.
- Niche score is `clamp(0.55 demand + 0.35 (100 - competition) + 0.10 × 50 (1 + trend), 0, 100)`. Missing trend contributes a neutral trend component and reduces confidence.
- Est. monthly searches are `round(categoryMonthlyBaseline × (demand / 100)^1.5)` when calibrated. Est. monthly clicks are `round(estMonthlySearches × categoryClickRate)`. Require a documented, licensed baseline and click rate in `[0,1]`; demo defaults are synthetic and live values stay unknown until calibrated.
- Average price uses observed prices in a common currency using dated FX where needed. Average favorites uses nonmissing counts. Price distribution uses explicit fixed currency buckets. Seasonality uses per-calendar-month mean of available historical observations with observation counts.

## Listing and shop estimates

- Est. listing monthly sales are `round(Vlisting / categoryReviewRate)`, using a confirmed 30-day review count and calibrated rate in `(0,1]`. Sales delta is the difference between comparable consecutive windows using the same model version.
- Est. listing monthly revenue is `estMonthlySales × observedPriceMinor`. Keep currency explicit and use integer precision. Est. shop sales and revenue sum eligible listing estimates, return coverage and mark the total partial when listings are missing.
- Listing demand is the keyword demand formula using individual signals. Visibility is `100 × mean(1 / log2(rank + 1))` across defined keyword samples with positive ranks. Require comparable samples across listings. Est. conversion is `clamp(estMonthlySales / estMonthlyVisits, 0, 1)` when a positive, calibrated visit estimate exists. Do not substitute keyword clicks for listing visits. A bestseller badge is an internal proxy for listings at or above the 95th percentile of estimated sales within a sufficiently sampled category and locale and is labeled accordingly.
- Confidence is high, medium or low based on calibrated inputs, sample coverage and observation windows. Require 40 listings and complete evidence for high, 15 and partial evidence for medium, otherwise low. With fewer than 5 listings leave keyword scores unknown. Reweight omitted components within a score only when at least one component remains, record omitted signals and lower confidence. Persist model version, parameters, source, evidence count and timestamp with every estimate.

Profit is ledger arithmetic. Use net recognized revenue less Etsy fees, ad spend, shipping and COGS or POD cost. Prefer verified POD cost for fulfilled orders, otherwise a historical manual cost effective on the order date. Keep missing cost explicit and flag partial totals. Margin is profit divided by revenue when revenue is positive. Average order value is revenue divided by order count when nonzero. ROAS is attributed revenue divided by ad spend when positive. Convert with the dated FX rate before cross-currency aggregation and round at reporting boundaries.

Planned property tests cover finite bounds, monotonicity of niche score with fixed demand/trend, unit and currency isolation, zero denominators, missing data, provenance and additive profit totals. Historical snapshots are immutable and comparable only under aligned model versions and windows.


## Phase 3 evidence and display

The demo provider synthesizes 12 complete months and calibration anchors. Demo estimates are labeled on the result and its detail. The Etsy Open API returns matching listing counts for the country and category, while the selected language filters the sampled listings when Etsy provides a language. The provider uses at most 50 unique listings and avoids duplicating listing IDs. Live search and click estimates remain unknown without licensed calibration. Competition and demand reweight available signals. Unfetched live related queries have no observed match count. Currency aggregation uses the sample's first currency and excludes mixed-currency prices from that average and distribution.

Live charts show the latest daily observation from each complete month. Gaps remain unknown and reduce confidence. Related phrases come from observed tags and title n-grams, ranked with TF-IDF and trigram similarity. Gap analysis compares owner-scoped listing titles and tags and prioritizes related terms with known niche scores.


## Phase 4 evidence and display

The deterministic demo generates review velocity and uses category review rates to derive monthly sales. Revenue multiplies those estimates by observed synthetic prices. Visibility averages reciprocal log ranked positions, conversion uses synthetic listing visits, and the bestseller proxy uses each category's 95th-percentile cutoff. Historical values precede the current observation and remain unknown before a listing's creation.

Etsy Open API records supply public price, favorites, shop metadata and review observations. Without sufficient calibrated or historical evidence, live sales, revenue, conversion, demand and visibility remain unknown. Live price history keeps currency boundaries. Opportunity rank combines owned-shop listing phrase affinity, category review-velocity growth and competition in demo mode. Live opportunity ranking uses available Phase 3 demand and competition observations connected to the owner's listing phrases.
