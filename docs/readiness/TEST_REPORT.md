# Test report

The project build, lint, type check, 15 unit tests, and 22 API integration tests passed. The readiness suite passed six tests in each of Chromium, Firefox and WebKit with fixture configuration. It checks 20 public routes and 11 authenticated entry routes at six widths in both orientations, links and status codes, keyboard focus and themes, the calculator, consent, canonicals, and support delivery. Firefox and WebKit used isolated test browser runtimes.

The Nginx smoke test served the public homepage and feature page, the private app entry and login page, then returned the branded HTTP 404 for an unknown page. It used an isolated container and a temporary TLS certificate for localhost. Lighthouse ran in local Chromium. See [Performance report](PERFORMANCE_REPORT.md).

Live integrations, hosted traffic, production billing and manual assistive-technology review remain release checks. [Production checklist](PRODUCTION_CHECKLIST.md)
