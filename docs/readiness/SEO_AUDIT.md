# SEO audit

The public route registry renders unique titles, descriptions and one H1 before JavaScript. It generates absolute canonical URLs and social image metadata when `SITE_URL` is an HTTPS origin. Draft legal pages use noindex. The workspace and auth entry send noindex headers, and API routes are excluded from the sitemap.

The production-shaped fixture generated 15 indexable URLs. Browser checks requested each entry and matched its canonical and HTTP response. The robots file points at the absolute sitemap. The JSON-LD graph includes Organization, WebSite, SoftwareApplication and BreadcrumbList where applicable. The site has no fabricated customer ratings.

Use DNS verification for a Search Console domain property. For a URL-prefix property, supply `GOOGLE_SITE_VERIFICATION` and verify the homepage tag in the deployed response. Submit the deployed sitemap only after authorization and check URL Inspection, indexing, and Core Web Vitals in Search Console. Local testing cannot establish indexing or eligibility for Google features.
