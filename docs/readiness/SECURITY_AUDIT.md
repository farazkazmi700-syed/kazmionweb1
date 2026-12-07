# Security audit

The dependency audit reported zero high or critical advisories and one existing moderate NestJS advisory. The public support test confirmed rejection of an unexpected origin, a successful SMTP delivery to the local sink and duplicate suppression. Existing integration suites cover authorization, owner scoping, session rotation, privacy boundaries and retry behavior.

A loopback test of the Nginx template with a temporary trusted certificate confirmed the HTTP-to-HTTPS redirect, static public and workspace responses, and a branded HTTP 404. The certificate was for local QA. HSTS activation, public TLS/headers, approved Turnstile keys, production session checks, dependency re-audit, and credential and provider rotation must be verified on the selected host.
