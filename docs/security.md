# Kazlytics security review

The local release review uses the OWASP ASVS 5.0.0 Level 2 scope. The evidence below covers the controls exercised in the local build and identifies the remaining hosted checks. [OWASP ASVS](https://asvs.owasp.org/)

| Control area | Local evidence | Hosted verification |
|---|---|---|
| Authentication and session management | Verified email, OAuth state and PKCE, token expiry, rotation and replay, lockout, role isolation, and recent authentication for account deletion. | Confirm real OAuth registrations and abuse controls at the deployed origin. |
| Access control and data protection | Owner-scoped shops, exports, conversations, reports and provider connections. Admin routes check role on the server. MCP tokens are hashed, scoped, expire and can be revoked. | Verify deployed privilege assignments, secrets management, retention and provider deletion workflows. |
| Input validation and APIs | Zod validation at HTTP, queue and MCP boundaries. Stripe validates the raw webhook signature before processing and deduplicates events. | Verify production Stripe signing and ingress limits. |
| Communication and browser controls | The Nginx template enforces HTTPS redirects and security headers. API responses use no-store and suppress indexing. Public analytics waits for consent. | Verify production TLS, HSTS, headers and the actual proxy trust chain. |
| Logs, dependencies and configuration | Request logging excludes authorization, body payloads and query strings. CI scans source with redaction, generates production SBOMs, and gates high-severity npm advisories. | Confirm alert routing, access to logs, retention, rotation and recovery exercises. |

Release sign-off also requires manual verification of applicable ASVS requirements in the hosted environment. See the [production checklist](readiness/PRODUCTION_CHECKLIST.md).
