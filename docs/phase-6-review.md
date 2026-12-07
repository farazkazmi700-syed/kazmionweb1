# Phase 6 review

The profit workspace combines synchronized order revenue, classified Etsy ledger costs, dated product costs, matched fulfillment charges and available exchange rates.

## Acceptance checklist

- [x] Reconcile shop, order and product profit against synchronized receipts, refunds and ledger charges.
- [x] Import manual product costs by CSV with atomic rollback on validation errors.
- [x] Enforce tenant isolation, plan history windows and CSV export entitlements.
- [x] Verify dated FX conversion and Printify and Printful fulfillment costs with fixtures.
- [ ] Verify live Etsy, Printify and Printful data with approved accounts.
- [ ] Verify attributed ad revenue and ROAS when a supported source is available (FR-6.9).
- [x] Approval to proceed on the locally verified scope. Provider validation and ad attribution remain open.

## Accounting behavior

- Reports use the active, owned shop and a selected transaction currency. Revenue is the synced receipt amount less successful refunds. New syncs record sale eligibility. Legacy receipts with a nonzero net amount stay in the report. Imported receipt totals may include marketplace-collected taxes where Etsy includes them in the receipt amount. Charges without an order reference appear in shop totals and in the unallocated breakdown. Listing-referenced costs appear on the product report.
- Order-linked charges and net revenue are allocated across items by their share of the transaction amounts. Integer remainder allocation reconciles the order. A missing item or cost leaves profit and margin unavailable while known balances remain visible.
- Manual unit costs apply from a UTC effective date. CSV input supports up to 500 rows. Validation failures leave all costs unchanged. Signed listing, transaction, processing, shipping, and ads entries retain their credits and debits.
- Printify and Printful use owner-authorized read-only tokens encrypted against the owner, shop, provider and store. Import uses matching external order references, with a checkpoint per provider account. Disconnecting the provider or its Etsy shop removes the credential and retains imported history. Refunds and partial shipments require reconciliation against the provider account.
- Fulfillment uses actual reported production and shipping amounts when available. Imported Printify variant charges use the selected billing currency. Exact unit coverage allows the matched fulfillment production costs to replace manual product cost for that order. Partial or unmatched fulfillment leaves affected profit unavailable.
- ECB daily reference rates are stored by date. Install rates using `pnpm --filter @sellerscope/api db:fx` after migrations and with the API environment available. Conversion uses the most recent available same-day currency pair up to seven days old. Uncovered currency pairs leave those costs unavailable. The loader imports the most recent 90 days and retains earlier imports.
- Etsy ledger data supports recorded ad spend and listing assignment when the provider includes a listing reference. It does not supply confirmed attributed revenue or ROAS. Those metrics stay unavailable.

## Verification

Build, lint, and type checking passed. The project passed 18 unit tests, 25 API integration tests, and 13 default browser tests. The two opt-in public readiness checks passed again with fixtures enabled. An isolated database applied all nine migrations, matched the Prisma schema, and imported 1,856 live ECB reference-rate rows.

The December 6 phase audit reapplied all nine migrations to a fresh PostgreSQL database, passed all 18 unit and 25 API integration tests, and reran the profit workflow in Chromium with the demo sync worker.

- Property tests reconcile monetary allocation and test negative costs, fixed currency precision, and dated FX.
- API integration tests cover tenant scope, exact report arithmetic, CSV rollback, all four plan windows, gated export, and the two fulfillment API shapes. Provider tests use isolated fixtures.
- Browser verification connects a demo shop and runs the actual worker, imports a cost CSV, verifies a loss-making product, changes the report range, exports orders and checks a 375 px layout.
- Production Etsy, Printify and Printful verification requires approved accounts and live read-only credentials. The public rollout is still pending the readiness checklist.

## References

- [Etsy Open API](https://developers.etsy.com/documentation/reference/)
- [Printify API](https://developers.printify.com/)
- [Printful API](https://developers.printful.com/docs/)
- [ECB reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html)
