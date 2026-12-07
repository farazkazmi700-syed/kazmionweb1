# Phase 8 review

Kazlytics uses the existing workspace, public routes, subscription rows, and account settings. Phase 8 adds paid plan management, usage reporting, administration, and self-service account data controls.

## Acceptance checklist

- [x] One typed plan matrix powers existing research, shop access, profit, watch, and credits.
- [x] Configured monthly and yearly Stripe prices, hosted checkout and portal, raw signature validation, and idempotent event processing.
- [x] Local fixture checks for retries, payment failure, cancellation, and safe downgrade.
- [x] Workspace usage, public pricing, a free SKU generator, and one prerendered MDX guide using the existing public-site renderer.
- [x] Role-protected account search, overrides, service and queue status, feature flags, and audit history.
- [x] Profile and watch email preferences, links to existing shop and API token settings, account export, and local account purge.
- [ ] Verify a full Stripe sandbox purchase and cancellation with approved price IDs and a configured portal.
- [x] Approved to begin the release phase on the locally verified scope. Stripe sandbox acceptance remains open.

## Verification

The local verification passed lint, type checking, the build, 18 unit tests, 30 API integration tests, and 20 Chromium end-to-end tests with public-site fixtures enabled. All 11 migrations applied to a fresh PostgreSQL database, and the schema matched Prisma. The dependency audit reported one low and one moderate advisory.

The browser suite captures `billing-usage.png` and `admin-operations.png`. The 375 px billing check passed with no serious or critical axe findings. Stripe lifecycle coverage used a local provider fixture and signed webhook payloads.

## Operational decisions

- Deploy `20261207000000_billing_admin` before the Phase 8 apps. The migration adds data structures and nullable fields. Rolling back the application can leave the migration in place. Preserve working entitlement data before any schema recovery.
- Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and the six approved `STRIPE_PRICE_IDS` together. Configure the portal to allow changes between those prices. Paid checkout remains unavailable without the catalogue. Configure Stripe to deliver checkout completion, subscription lifecycle, and invoice payment events to `/api/v1/billing/webhook`. [Stripe subscription webhooks](https://docs.stripe.com/billing/subscriptions/webhooks)
- A completed checkout redirect displays a pending confirmation. Only a signed event and the current Stripe subscription can change paid access. Past-due subscriptions retain access during Stripe retries. Canceled or unpaid subscriptions return to Free unless an administrator override applies.
- Admins can disable new checkout and assistant execution. The operations screen checks database, Redis, queue and Stripe catalogue status, and displays the most recent successful Etsy sync when available. Live checks for other credentials remain part of hosted verification.
- Data deletion removes the Kazlytics account and its workspace records after pending checkout expires or the Stripe subscription closes. Payment processor records and marketplace data are handled by the respective provider. The public legal drafts still require operator review.
