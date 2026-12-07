# Phase 7 review

The seller assistant streams workspace answers with source links and data tables. The MCP endpoint exposes the same six workspace tools to clients with scoped personal tokens.

## Acceptance checklist

- [x] Owner-scoped conversations, rename and delete, plus a stored, replayable turn per request UUID.
- [x] Shared dispatch for product search, keyword metrics, shop lookup, connected-shop profit, competitor changes and listing scores.
- [x] Streamed responses with workspace citations and tables.
- [x] A weekly server-side budget shared by chat, MCP, and listing title rewrites. Refresh the top-bar balance after a turn.
- [x] Streamable HTTP with expiring, revocable, hashed personal tokens and scoped discovery.
- [x] SDK integration for stream completion, ownership, retry behavior, scope and weekly limits.
- [x] Chromium verifies chat history, citations, visible credit use, narrow layout, accessibility and the connection setup.
- [ ] Verify the hosted OpenAI path and client setup with authorized live accounts.
- [x] Approval to begin billing and admin on the locally verified scope. Hosted provider and client checks remain open.

## Verification

The December 7 local review passed lint, type checking, build, 18 unit tests, 28 API integration tests and 16 Chromium end-to-end tests with the public fixtures enabled. The full migration chain applied to a fresh PostgreSQL database and matched the Prisma schema. The dependency audit reported one low and one moderate advisory.

The browser suite captures `seller-assistant.png` and `assistant-connections.png`. The mobile assistant check reported no serious or critical axe issues. The connection screenshot is captured after hiding the token.

## Decisions and limits

- Demo mode uses deterministic intent selection. With OpenAI configured, a bounded structured response selects a single read-only tool per turn. The provider receives the user’s current and recent questions. Tool output stays in the workspace and is rendered as plain text and structured rows.
- Chat history shows the latest 100 conversations and up to 50 recent turns for each. Deletion removes saved turns and response payloads while preserving the credit history for metering.
- MCP clients need Streamable HTTP and support for a custom Bearer header. The local [API contract](api.md#phase-7-seller-assistant-and-mcp) documents the protocol path, personal token lifecycle and retry window.
- Apply `20261206000000_assistant_mcp` before deploying Phase 7. The migration is additive. Rolling the application back to Phase 6 can leave the new tables in place. A schema rollback or removal of data should use the database recovery procedure.
