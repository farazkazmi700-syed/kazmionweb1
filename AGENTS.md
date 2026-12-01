# Working in SellerScope

- Follow the phase order in [docs/roadmap.md](docs/roadmap.md). Start feature implementation after approval of the preceding phase. Update the requirement and test entries in [docs/traceability.md](docs/traceability.md) as suites land.
- Use strict TypeScript, shared validation and formulas, UTC timestamps, integer minor currency units and explicit currency codes. Put tenant, entitlement and credit checks in services and repositories as appropriate. Validate all inputs at HTTP, queue and MCP boundaries.
- Use approved official providers or deterministic demo fixtures. Keep tokens and private data out of logs, screenshots and Git. Record added dependencies and licenses in `docs/third-party.md`.
- Use short-lived branches such as `phase-1/auth-sessions` and Conventional Commits such as `feat(auth): rotate refresh tokens`. Keep migrations forward-safe and document compatibility and rollback.
- From Phase 1 onward use `pnpm install --frozen-lockfile`, `pnpm dev:up`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm test:e2e`, `pnpm build` and `pnpm audit --audit-level high`. Those commands are targets for the initial workspace setup.
- Each phase review includes requirements, acceptance checklist, test results, screenshots for implemented screens, known issues and updated contracts. Follow the stated gate before the next phase.
