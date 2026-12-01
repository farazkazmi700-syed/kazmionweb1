# UX sitemap and wireframes

## Sitemap

- Public: Home, Pricing, Blog, SKU generator, Support, Privacy, Terms, Cookies
- Account: Sign in, Sign up, Verify email, Forgot password, Reset password
- Workspace: Overview
  - Research: Keyword Finder, Keyword Detail, Lists and Saved Searches, Product Finder, Product Detail and Compare, Shop Finder, Shop Detail
  - Shop tools: Connected Shops and Sync Status, Listing Optimizer, Competitor Watch
  - Profit: Summary, Orders, Products, Ads, Costs and POD
  - Assistant: Chat, Connect Claude / ChatGPT
  - Account: Usage and Billing, Settings
  - Admin: Users, Providers and Queues, Flags, Audit

## Layouts

The desktop workspace uses a collapsible left sidebar and a top bar with search, shop switcher, plan credits and user menu. At narrow widths, the sidebar becomes a drawer. Tables scroll in their own containers, and detail drawers become full-screen dialogs. Focus returns to the opener after dismissing a dialog.

Each row below is a low-fidelity wireframe. Brackets represent interactive controls or bounded regions. Rows read from top to bottom.

| Screen | Wireframe |
|---|---|
| Home | `[Brand · Pricing · Sign in] → [Value proposition · Open demo] → [Research · Profit · Tracking] → [How it works] → [FAQ] → [Footer]` |
| Pricing | `[Plan heading · Monthly/Yearly] → [Plan cards] → [Comparison table] → [FAQ]` |
| Blog | `[Heading] → [Article list] → [Article body · Related posts]` |
| SKU generator | `[SKU inputs] → [Generated SKU · Copy]` |
| Support | `[Contact options] → [FAQs]` |
| Privacy / Terms / Cookies | `[Document title · Updated date] → [Contents] → [Policy sections · Preferences where applicable]` |
| Sign in | `[Email] [Password · Show] [Sign in] [Google] [Etsy] [Forgot] [Create account]` |
| Sign up | `[Email] [Password · Criteria] [Create account] [Sign in]` |
| Verify email | `[Status] [Resend verification] [Sign in]` |
| Forgot / Reset password | `[Email or new password] [Send link or Reset password] [Status] [Sign in]` |
| Overview | `[Shop status · Connect] → [Research shortcuts] → [Tracked changes] → [Profit summary]` |
| Keyword Finder | `[Search · Country · Language · Category] → [Filters · Sort · Columns · Export] → [Metrics table · Save]` |
| Keyword Detail | `[Heading · Save · Track] → [Trend · Price] → [Seasonality · Top tags] → [Listings · Long-tail terms]` |
| Lists / Saved Searches | `[Folders · New list] → [Items · Paste · Move] → [Saved queries · Rerun]` |
| Product Finder | `[Search / filters] → [Sort · Compare selected] → [Results with Save and Compare]` |
| Product Detail / Compare | `[Listing · Shop · Save] → [Trend · Tags] → [Similar listings] / [Up to four aligned columns]` |
| Shop Finder | `[Search · Sort] → [Shop results · Watch]` |
| Shop Detail | `[Shop · Watch] → [Metrics · Trends] → [Listings · Category and price distributions]` |
| Connected Shops | `[Connect Etsy · Connect demo if available] → [Shop cards · Progress · Sync] → [Disconnect dialog]` |
| Listing Optimizer | `[Select listing or paste URL] → [Score breakdown] → [Suggestions · Preview · Copy]` |
| Competitor Watch | `[Watch items · Add] → [Item/type filters] → [Change feed · Trends] → [Alert settings]` |
| Profit Summary | `[Shop · Date] → [Metrics · Missing cost alert] → [Waterfall · Breakdown] → [Product leaderboard]` |
| Profit Orders / Products / Ads | `[Date · Filters · Export where entitled] → [Data table] → [Record details]` |
| Costs / POD | `[Download template · Upload CSV] → [Validation results · Cost table] → [Provider connections]` |
| Assistant | `[Conversation list] → [Messages · Citations] → [Composer · Send/Stop · Credits]` |
| Connect Claude / ChatGPT | `[Connection instructions] → [Create scoped token · Copy] → [Test · Revoke]` |
| Usage / Billing | `[Current plan · Manage] → [Credit/shop/export usage] → [Plan options]` |
| Settings | `[Profile · Notifications · Accounts · Tokens · Data] → [Section form] → [Export · Delete]` |
| Admin | `[Users · Providers/queues · Flags · Audit] → [Filters] → [Scoped table · Audited actions]` |

Label demo data and estimates near affected metrics. Use loading, empty, error, locked and disconnected states where applicable. Distinguish real zero values from missing evidence. Show sync status and data observation time where decisions depend on freshness.
