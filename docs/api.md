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
| Optimizer | `POST /optimizer/analyze`, `POST /optimizer/suggest-titles` with `{listingId?,listingUrl?,draft?}`; exactly one base listing selector. | `{scores,missingKeywords,suggestedTags,preview}`; suggestion response includes three title variants, rationales and remaining credits. |
| Watch | CRUD under `/watch/items`, with `{targetType,targetId}`; `GET /watch/feed?itemId&eventType&cursor`, `/watch/items/:id/trend`, `PATCH /watch/items/:id/alerts` with `{inApp,email}`. | Watch items, deduped events, summary and entitled series. |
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
