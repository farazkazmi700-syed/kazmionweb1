# Kazlytics architecture

The [system architecture and decision records](../architecture.md) describe the inherited SellerScope components. Kazlytics is the public product name. Established database tables, internal package names, API routes, environment variable names, and session and preference keys retain their compatibility.

Vite builds two entry surfaces. The public-site plugin generates HTML for marketing, tool, help and legal routes from a single route registry. That registry also builds the sitemap and branded error responses. The workspace remains an authenticated React SPA using the existing NestJS API. The edge serves both surfaces on the same origin.

Public support accepts validated requests, applies origin, rate, duplicate and optional Turnstile checks, and sends to the configured support mailbox over SMTP. The free calculator processes the user's amounts in the browser. Optional analytics initializes only after a visitor grants consent. Application events use defined event names and sanitized paths instead of seller inputs.

Roll out the public and workspace assets together to avoid mismatched route manifests. Keep production API, worker, database and Redis services private behind a TLS ingress. See [Deployment](DEPLOYMENT.md).
