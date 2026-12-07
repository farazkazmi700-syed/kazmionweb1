# Blockers and external dependencies

| Dependency | What it enables | Phase fallback |
|---|---|---|
| Etsy app key and commercial approval | Real OAuth and marketplace/private-shop sync | Phase 2 uses a deterministic demo shop and local OAuth, rate-limit and refresh fixtures. A real shop connection is pending approved credentials. |
| Google OAuth and email delivery config | Real sign-in and email verification/recovery | Use a mock IdP and test mail sink in CI and local development. |
| Licensed calibration signals | Live search volume, clicks, sales estimates and conversion estimates | Use synthetic demo calibration. Return unknown values in live mode when required inputs are missing. |
| Printify and Printful credentials | Provider-side product and shipping costs | Use fixtures and manual COGS import. |
| LLM credentials | Live model generation | Use deterministic mock provider with the same tool and citation contracts. |
| Stripe test keys and signing secret | Checkout, Portal and signed webhook verification with Stripe | Use fixtures and a development simulator. Keep real checkout disabled until configured. |
| GitHub write access and Windows drive access | Remote push, phase review PR, Windows project folder | Keep a local Git commit and provide a portable source ZIP. GitHub writes returned HTTP 403 for the existing target repository. |

The managed executor hit its disk limit during the original Docker app image build. The December 6 audit built a fresh image and verified the full stack on Windows Docker Desktop. The CI workflow includes the same container readiness checks.
