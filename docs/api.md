# API contracts

Routes use `/api/v1` unless shown otherwise. Each route validates input at the boundary. Standard responses wrap records in `{data}`, cursor lists in `{data, nextCursor}` and errors in `{error: {code, message, requestId, fields?}}`. Dates are ISO 8601 UTC. Money is `{minor: string, currency: string}`. Estimates include value or null, model version, confidence, source and observation time. Cursor parameters are opaque, bound to filters and sort, and rejected when reused across query or ownership scope. Success statuses are 200 for reads, 201 for creations, 202 for queued jobs and 204 for empty mutations.

Private HTTP routes require a valid access token and authenticated owner context unless refresh-cookie auth is specified. Apply CSRF protection to cookie-backed mutations, per-route Redis limits, and scoped throttles at the ingress. Rate-limit responses use 429 with `Retry-After`. Use 401 for invalid credentials, 403 for plan or role failures, 404 for missing or foreign-owned objects, 409 for conflicts and 422 for invalid fields. Auth initiation/recovery uses generic responses where revealing account existence would be unsafe. Settings and admin routes require the same checks as feature routes.

| Group | Routes and request shapes | Success data |
|---|---|---|
| System | `GET /health/live`, `GET /health/ready`, `GET /openapi.json` | Liveness/readiness status and versioned OpenAPI contracts |
| Auth | `POST /auth/signup` and `/login` take `{email,password}`. `POST /auth/verify-email` takes `{token}`, `/forgot` takes `{email}`, `/reset` takes `{token,password}`. `POST /auth/refresh`, `/logout`, `/logout-all`; `GET /auth/sessions`, `DELETE /auth/sessions/:id`. `GET /auth/google`, `/auth/google/callback`, `/auth/etsy`, `/auth/etsy/callback` use OAuth state and callback code. | Login/refresh return `{accessToken,expiresIn,user}` and rotated cookie. OAuth validates server-side state before redirect. Session entries expose `{id,deviceLabel,createdAt,expiresAt,current}`. |
| Shops | `POST /shops/connect/etsy`, `POST /shops/connect/demo`, `GET /auth/etsy/callback?code&state`, `GET /shops`, `POST /shops/:id/sync`, `GET /shops/:id/sync/:jobId`, `POST /shops/:id/disconnect` with `{deleteData}`. | `{authorizeUrl}` or `{shopId,jobId}`; list includes status, granted scopes and sync time. Job returns `{id,status,step,progress}`. |
| Keywords | `GET /keywords/search?q&country&language&category&sort&cursor`, `/suggest?q`, `/:id`; list/folder CRUD under `/keyword-lists`, item mutations under `/:id/items`, saved-search CRUD and rerun under `/saved-searches`; `GET /keywords/export`. | Metrics/trends, comparison listings, facets and locked row count. List and saved-query mutations return IDs and current records. Export returns CSV. |
| Products | `GET /products/search?q&category&minPrice&maxPrice&shopAge&kind&minSales&maxCompetition&sort&cursor`, `/products/:id`, `/products/compare?ids` (1–4), `GET /products/opportunities?shopId`, saved list CRUD under `/product-lists`. | Product summaries/details include shop, price, estimates, tags and timestamps. Compare returns aligned rows. Opportunities include trend and competition evidence. |
| Market shops | `GET /market-shops/search?q&cursor`, `/:id`, `/:id/performance?from&to`. | Summary/series, top and new listings, price/category distributions, observed location and plan-gated trends. |
| Optimizer | `POST /optimizer/analyze` takes `{kind:"owned",id,keyword?}` or `{kind:"public",reference,keyword?}`. `POST /optimizer/rewrite` takes `{requestKey,title,keyword}`. `GET /optimizer/credits` returns weekly usage. | Analysis returns the original draft, focus phrase, provenance, weighted scores and keyword ideas. Rewrite returns exactly three titles and rationales. |
| Watch | `GET/POST /watch/items`. Create takes `{kind,targetId}`. `PATCH/DELETE /watch/items/:id`. Patch takes `{inApp,email}`. `GET /watch/feed?watchId&type&cursor`, `GET /watch/items/:id/trend`, `GET /watch/alerts`, `POST /watch/alerts/read`. | Owner-scoped watch items, change events, authorized summary and trends, and unread alerts. |
| Profit | `GET /profit/{summary,orders,products,ads}?shopId&from&to&cursor`, `PUT /profit/costs/:listingId` with `{money,effectiveOn}`, `POST /profit/costs/upload` (multipart CSV), `GET /profit/costs/template`, `GET /profit/export`. | Summary, breakdown and coverage flags. Upload returns `{acceptedRows,errors:[{row,field,code}]}`; any invalid row rolls back the batch. |
| POD | `POST /pod/connect` with `{shopId,provider}` and provider-specific credentials or OAuth code; `POST /pod/:id/sync`, `DELETE /pod/:id`. | Connection status/authorize URL or job ID. |
| AI | CRUD under `/ai/conversations`, `GET /ai/conversations/:id/messages`, `POST /ai/conversations/:id/messages` with `{text,requestKey}`, `GET /ai/credits`. | Message records or SSE events `delta`, `citation`, `complete`, `error`; `{limit,spent,reserved,resetAt}`. |
| MCP | `POST /mcp` using Streamable HTTP; scoped bearer tokens. `POST /mcp-tokens` takes `{label,scopes,expiresAt?}`, `GET /mcp-tokens`, `DELETE /mcp-tokens/:id`, `POST /mcp-tokens/test`. | Return token plaintext once on creation. Tools return structured authorized rows and a short summary. |
| Billing | `POST /billing/checkout` with `{plan,period}`, `/portal`, `/webhook` (raw request and Stripe signature), `GET /billing/usage`. | Session URL, event acknowledgement or current plan and usage. |
| Settings | `GET/PATCH /settings/profile`, `GET/PATCH /settings/notifications`, `GET /settings/accounts`, `POST /settings/export`, `DELETE /settings/account` with recent authentication. | Settings records, export job, deletion acknowledgement. |
| Admin | `GET /admin/{users,flags,jobs,audit,providers}`, `PATCH /admin/users/:id/plan` and `PATCH /admin/flags/:key`; mutations include reason. | Paged views, changed record and audited operation reference. |

HTTP list sizes default to 25 and cap at 100. Gated results carry aggregate lock metadata, while inaccessible rows remain absent from payloads. Define reusable OpenAPI schemas as each endpoint is implemented and verify route precedence for fixed paths such as `/suggest` and parameter paths.


## Phase 1 behavior

- `GET /auth/options` returns `{google: boolean}`.
- `POST /auth/resend-verification` takes `{email}`. Signup, resend and forgot return the same accepted response for matching and nonmatching addresses when applicable.
- `GET /account` returns the authorized user as `{id,email,role}`. `GET /admin/status` requires an admin role.
- Browser auth requests use the configured origin. Refresh tokens rotate on use. Replay of a consumed refresh token revokes its session. Resetting a password revokes the account’s sessions. The local HTTP cookie exception is for loopback development.
- Verification and reset links carry tokens in URL fragments. The web UI submits tokens as JSON and removes the fragment once redeemed.
- Google automatic linking requires a matching authoritative verified email. The provider subject is the durable identifier after linking. A new Google identity outside an authoritative domain uses the email sign-in flow.

## Phase 2 behavior

- `GET /auth/etsy` starts Etsy sign-in. `POST /shops/connect/etsy` starts a connection for the signed-in owner. Both return through `GET /auth/etsy/callback`. Connection state is bound to its initiating browser and SellerScope session. Established Etsy sign-in identities authenticate without reconnecting disconnected shops.
- `GET /shops` returns `{shops,etsy,demo,limit}`. `GET /shops/:id` returns one owned shop. Shop payloads include source, connection status, sync status, step, approximate percent, last successful watermark, scopes, and record counts.
- `POST /shops/connect/demo` creates the synthetic Juniper shop when Etsy credentials are absent. `POST /shops/:id/sync` queues or resumes sync with a one-minute cooldown for completed runs. Status polling observes a durable database checkpoint. `POST /shops/:id/disconnect` accepts `{deleteData}`. Disconnect fences pending writes and clears the local grant when the last connected shop that uses it is removed.
- Free and Starter allow one connected shop, Growth allows three, and Pro is unlimited. A shop needing reauthorization occupies a slot until disconnected.


## Phase 3 keyword endpoints

- `GET /keywords/options` returns source and categories. `GET /keywords/suggest` accepts `q,country,language,category` and returns up to eight public corpus terms. `GET /keywords/search` also accepts `sort,order,minVolume,maxCompetition,minScore,maxScore,trend,cursor` and returns `{rows,locked,nextCursor,canExport}`.
- `GET /keywords/:id` returns the granted result, price buckets, tags and sampled listings. `PUT /keywords/:id/tracking` accepts `{enabled}`. `GET /keywords/:id/gap?shopId&listingId` scopes private listing comparison to the authenticated owner. `GET /keyword-shop-listings/:id` supplies the active, owned shop listing picker.
- `GET /keyword-library` returns owned folders, lists, saved searches and tracked keywords. `POST /keyword-folders` and `POST /keyword-lists` create entries. `PATCH` and `DELETE` on those resources apply to owned IDs. Folder deletion leaves lists unfiled.
- `POST /keyword-lists/:id/items` accepts `{keywordId}`. `POST /keyword-lists/:id/bulk` accepts `{keywords,country,language,category}`. `POST /keyword-lists/:id/move` accepts `{keywordId,destination}`. `DELETE /keyword-lists/:id/items/:keywordId` removes a saved keyword.
- `POST /saved-keyword-searches` accepts `{name,parameters}`. `GET /saved-keyword-searches/:id` reruns the saved filters against current plan entitlement. `PATCH` renames an owned search and `DELETE` removes it.
- `GET /keywords/export` streams CSV for Growth and Pro. Free receives only the canonical exact-query result with a locked-count notice. Detail access requires an owner grant and current entitlement. Sort and filters run after Free rows are selected. Exports escape spreadsheet cell formulas.


## Phase 4 marketplace research

- `GET /market/options` returns source, categories and demo catalog sizes. `GET /products/search` returns `{rows,locked,nextCursor,source}` for keyword, category, format, USD price range, minimum shop age, minimum estimated sales and maximum competition. `GET /market-shops/search` provides the same envelope for name or niche search. Both accept sort, order and opaque cursors signed for the current query, user and plan.
- `GET /products/:id` returns an owned research grant's product detail and month history. `GET /products/compare?ids` accepts two to four distinct granted IDs. Free receives its first search result before further filters and sorting; additional rows stay server-side.
- `GET /market-shops/:id` returns a public profile, category mix, price distribution and available review history, alongside authorized listing rows. `GET /market-shops/:id/performance` requires Pro. `GET /products/opportunities?shopId` derives category affinity from the signed-in owner's active shop only.
- `GET /market/library` returns owned product lists and watched shops. `POST /product-lists` takes `{name}` and `DELETE /product-lists/:id` removes an owned list. `POST /product-lists/:id/items` takes `{productId}` and `DELETE /product-lists/:id/items/:productId` removes it. `POST /market/watch/:id` follows an available shop; `DELETE` stops following it.
- Live search paginates an Etsy sample of up to 100 listings or name-matched shops. Niche search groups listing results into at most 25 shops. Live shop analyses use up to 100 listing and review observations. Shop-only historical estimates that lack calibration remain unknown.


## Phase 5 optimization and competitor tracking

- Analyze accepts an active owned listing, a positive Etsy listing ID, an HTTPS Etsy listing URL or a supported demo ID. URL references are parsed into listing IDs for the configured Etsy client. Analysis replies with `{draft,keyword,source,scores,suggestions}`. Draft fields are title, tags, description and image count. Public-sample suggestions use the US English keyword corpus.
- A rewrite reserves one weekly credit. A successful request with the same UUID and inputs returns its original result without charging again. Concurrent or mismatched use of that key returns 409. An exhausted allowance returns 429. Provider failure releases the reservation. Credit status returns `{limit,remaining,resetsAt,source}`. Credits reset Monday at 00:00 UTC.
- Watch creation accepts `SHOP`, `PRODUCT` or `KEYWORD` with a permitted target ID. Repeating a create returns the existing watch with its notification preferences. Item operations use the resulting watch UUID. The Phase 4 shop watch routes remain supported.
- The change feed returns up to 50 rows per page with an item and type filter, a cursor, a summary covering up to seven entitled days and the account's visible unread count. The server enforces UTC windows of today, 7 days or 30 days. Trends return daily snapshots for Growth and Pro.
- `POST /watch/demo/advance` is available with demo data in development and test. It records a baseline if needed, advances only the signed-in account's date and bypasses email delivery.

## Kazlytics public support

- `GET /public/options` reports whether support is configured and exposes only the optional Turnstile site key.
- `POST /public/contact` takes `{email,topic,message,website?,challenge?}`. Topics are `support`, `feedback` and `privacy`. Requests require the configured origin and are rate-limited and deduplicated. Accepted responses use HTTP 202. Production delivery requires a valid Turnstile challenge and an operator-configured support address.


## Phase 6 profit reporting

`GET /profit/summary`, `GET /profit/orders`, `GET /profit/ads` and `GET /profit/export` accept `shopId`, optional inclusive `from` and `to` UTC dates, and an optional report `currency`. Order pagination accepts `cursor` and validates it against the selected owner, range and currency. Export streams CSV for Growth and Pro. Monetary fields are string minor units and missing profitability is returned as null.

`GET /profit/costs/listings?shopId&q` lists owned listing IDs. `PUT /profit/costs/:listingId?shopId` accepts `{currency,unitCost,effectiveOn}`. Use `GET /profit/costs/template` for the CSV header. `POST /profit/costs/upload?shopId` takes one multipart file with field name `file`. Row errors return HTTP 422 and leave all previous costs in place.

`GET /pod?shopId` returns connection status. `POST /pod/connect` accepts `{shopId,vendor,store,currency,token}`. `POST /pod/:id/sync` imports one provider page and returns the number of matched and unmatched orders with `hasMore`. `DELETE /pod/:id` removes the stored token while retaining costs.
## Phase 7 seller assistant and MCP

- Signed-in users can list or create conversations at `/assistant/conversations`, and read, rename, or delete their own conversation at `/assistant/conversations/:id`. The read returns up to 50 recent turns in chronological order.
- `POST /assistant/conversations/:id/turns` accepts `{prompt, key, shopId?}`. Reuse the UUID in `key` when retrying the same question. The NDJSON stream sends status, text deltas, and a final stored turn with the native table and source links. When an error occurs after streaming starts, the terminal event is an error rather than an HTTP status change.
- `GET` and `POST /assistant/connections` list and create tokens. Creation accepts `{label, scopes}` and returns the plaintext token once. Tokens expire after 90 days. `DELETE /assistant/connections/:id` revokes an owned token.
- The stateless Streamable HTTP endpoint is `POST /api/v1/mcp`. The dedicated Compose MCP service proxies `/mcp` to the same endpoint. Send the personal connection token as a Bearer credential. Tool discovery returns only the granted scopes. The six scopes are `search_products`, `get_keyword_metrics`, `find_shops`, `get_shop_profit`, `list_competitor_changes`, and `optimize_listing`.
- Calls return a short text summary and structured columns, rows, and source links. A missing metric is JSON null. Currency fields use explicit codes and monetary values use minor units. Each tool accepts an optional UUID `requestId` for retrying within two minutes without a second charge. Retrying an MCP tool reads current data and applies current ownership and entitlements.

## Phase 8 billing, admin and account settings

- `GET /billing/catalog` returns the plan matrix, eligible Stripe prices, and checkout availability. Signed-in `GET /billing/usage` reports the effective plan, current UTC week credit and CSV export counts, connected shops, and subscription status.
- Signed-in `POST /billing/checkout` accepts `{plan, interval}`. Plan choices are Starter, Growth, and Pro, with `month` and `year` intervals. The server resolves the configured price, creates or resumes one Checkout Session, and returns the redirect URL. Existing Stripe subscriptions use `POST /billing/portal`.
- `POST /billing/webhook` verifies the Stripe signature against the raw body. It resolves the owner from the stored Stripe customer, retrieves the current subscription, and records the event ID in the same transaction as the application update. A browser return from checkout carries no authority to change a plan.
- Admins can search by email with `GET /admin/users?q=...`, set or clear `PATCH /admin/users/:id/plan`, read `GET /admin/operations` and `GET /admin/audit`, and update `PATCH /admin/flags/:key`. Admin writes require the workspace origin and produce audit records.
- `GET /account/settings` reads profile and connected sign-in providers. `PATCH /account/settings` updates the display name and watch email preference. `POST /account/settings/export` downloads an owner-scoped JSON file. `POST /account/settings/delete` requires the account email, `confirm: "DELETE"`, and a sign-in from the last ten minutes. It blocks while a Stripe subscription or checkout is open.
