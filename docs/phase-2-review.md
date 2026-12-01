# Phase 2 review

Phase 2 adds Etsy OAuth connection and sign-in, credential encryption and refresh, owner-scoped multi-shop support, durable synchronization, a credential-free demo and shop management.

## Acceptance checklist

- [x] Read-only scopes and exact redirect URI, PKCE and single-use state bound to the active browser or login flow.
- [x] Encrypted tokens bound to owner and provider subject, refresh, and reconnect state.
- [x] Shop discovery, plan slots, switcher, sync status and manual cooldown.
- [x] Owner-only access with retained-data or delete-data disconnect.
- [x] Mocked Etsy OAuth round trip, rate-limit recovery and refresh failure.
- [x] Browser demo connection, synchronization, switching and disconnect.
- [ ] Connect a real Etsy test shop with approved credentials.
- [x] Approval to begin Phase 3.

## Verification

| Check | Result |
|---|---|
| Build and static checks | Frozen lockfile, lint, type check, build and Compose configuration passed. |
| Unit tests | Six passed, including encryption authentication and Etsy configuration validation. |
| API integration | Eight passed. The Etsy fixture verified PKCE, state and session binding, ownership, plan limits, both refresh outcomes, disconnect, and recovery from a 429. |
| Browser | Five passed, including demo sync status, multi-shop selection persisted across reloads and retained-data deletion. The suite captures the connected-shops screen. |
| Migration and worker | Both migrations applied to an empty PostgreSQL database. A separate worker run processed an hourly-eligible demo shop and recovered an outbox row. |
| Dependency audit | No high or critical findings. The existing moderate NestJS advisory remains. |

## Decisions and limitations

- Etsy Open API v3 supplies one owned shop per Etsy identity. A SellerScope user can connect additional identities within the plan limit. Growth uses three slots. Established Etsy identities sign in without reconnecting a disconnected shop.
- Disconnect clears SellerScope credentials for the last shop using that grant and fences existing jobs. The current Etsy Open API reference has no application-callable revocation endpoint. The shop page links to the Etsy account where users manage upstream permissions.
- Receipt, ledger and review requests use incremental date bounds. The listings endpoint lacks a corresponding last-modified filter, so the worker revisits supported states by page. Reviews expose no stable review ID. The local key combines listing and creation second, and the incremental feed tracks newly created reviews. The initial ledger uses the Etsy shop creation date when supplied and otherwise starts 90 days back.
- Sandbox mock coverage verifies the protocol and recorded response shapes. Live Etsy approval, account permissions, and returned production data are pending.
- The local cloud executor previously exhausted disk space building the full Docker image. Database migration, service processes and browser tests run against local PostgreSQL and Redis.

## Sources

- [Etsy authentication](https://developers.etsy.com/documentation/essentials/authentication/)
- [Etsy request headers](https://developers.etsy.com/documentation/essentials/requests/)
- [Etsy rate limits](https://developers.etsy.com/documentation/essentials/rate-limits/)
- [Etsy Open API v3 reference](https://developers.etsy.com/documentation/reference/)
