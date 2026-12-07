# Security controls and reporting

The API validates payloads and uses parameterized Prisma operations. Authenticated requests check the session and scope private reads and writes to the actor or authorized shop. Passwords use Argon2id and external Etsy access tokens are encrypted before storage. Refresh tokens use secure cookie settings in production. OAuth state is short-lived and consumed once. API responses prevent caching and search indexing.

Public reads use a first-party content policy, clickjacking protection and restricted browser permissions. The support form requires a matching browser origin, applies a Redis limit and duplicate gate, and requires a verified Turnstile challenge when enabled in production. Support messages go to the configured mailbox. Store secrets outside Git and logs and keep browser analytics free of user text.

Report a suspected issue through the configured support or operator security channel. Keep credential and payment material out of support requests. A dedicated security address, production monitoring, and an approved incident response contact are release prerequisites.
