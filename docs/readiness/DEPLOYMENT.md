# Deployment preparation

Local Compose runs PostgreSQL, Redis, Mailpit, the API, workspace, worker and MCP readiness service. Vite preview is for local verification. For production, serve `apps/web/dist` with an HTTPS edge and reverse proxy `/api/` to the private NestJS API. [Nginx example](../../deploy/nginx.conf.template)

1. Confirm and approve the hosting target, canonical domain and deployment. Provision managed PostgreSQL, Redis, SMTP and secrets for the API and worker.
2. Use an HTTPS `SITE_URL` build value and the same origin for API `PUBLIC_ORIGIN`. Provide `SITE_HOST` separately when rendering the Nginx template. Limit environment substitution to that variable so Nginx variables remain intact.
3. Install the frozen pnpm lockfile, generate Prisma Client and build. The build generates canonical HTML, robots and sitemap alongside a `workspace.html` SPA entry. A build without a confirmed HTTPS origin uses noindex defaults.
4. Back up PostgreSQL, then run `pnpm --filter @sellerscope/api db:migrate` with a migration role. Start API and worker with production secrets. Skip the local demo seed in production. Use `TRUST_PROXY_HOPS=1` only if the private API receives traffic through the one ingress shown in the example.
5. Serve versioned static assets. Enable HSTS after verifying the TLS chain, HTTP-to-HTTPS redirect, host coverage and certificate renewal. Verify `/api/v1/health/ready`, OAuth callback URLs, email delivery, correct 404s, and authenticated flows.
6. Keep last-known-good assets and application images available. A compatible app rollback restores the previous images and assets. A schema rollback requires the approved database recovery procedure.

Keep PostgreSQL, Redis, the worker, and the API listener off the public network. If using Cloudflare, validate forwarded IP handling and TLS mode at the ingress.

## Release evidence and monitoring

Use the CI Playwright report, production SBOMs, signed webhook fixtures, and demo search smoke results when reviewing each release. The timed search check runs against a dedicated local fixture with `node scripts/release-load.mjs` after building and applying migrations.

At the approved host, monitor public availability, API readiness, worker queue age and failures, webhook delivery failures, and PostgreSQL backup age. Track search p95 by route. Use request IDs to correlate errors while keeping customer data and tokens out of telemetry. Assign the alert recipients and rehearse escalation before public rollout.

## Single-container deployment

The [single-service Compose file](../../compose.yaml) starts the packaged product. It keeps the application port and local Mailpit UI bound to the host loopback interface. PostgreSQL, Redis and the internal API and MCP ports are unpublished. Use `compose.services.yaml` for service-level development and integration fixtures.

For a hosted deployment, build with the approved HTTPS origin in the `KAZLYTICS_SITE_URL` environment variable supplied to Compose. In the protected `.env.standalone` file, set `NODE_ENV=production`, the matching `PUBLIC_ORIGIN`, a production `JWT_SECRET`, `SMTP_URL` and `MAIL_FROM`. Add approved provider credentials there or inject them from the host secret manager. A production container requires real SMTP and does not start the development inbox.

Terminate TLS at the host ingress and forward requests only to the loopback application port. Allow only the ingress to supply forwarded headers. Keep the public path, API, and MCP on the same origin. Confirm a secure session cookie, public indexing, provider callbacks, provider sandbox transactions, external monitoring and a recovery rehearsal on the approved host before signing off.

Keep one container attached to the writable data volume at a time. This package runs on a single host and has no automatic failover. Back up the data regularly and monitor available disk, container health, PostgreSQL backups and the worker queues.

After building the standalone image, run `node scripts/standalone-check.mjs` from the repository root to verify routes, sign-in, worker jobs, and persistence using a disposable instance.
