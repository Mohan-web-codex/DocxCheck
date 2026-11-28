---
name: guest-access-quotas
description: Implement guest-first access, verified account upgrades, server-enforced quotas, abuse controls, and tenant isolation for DocxCheck.
---

# Guest Access and Quotas

## Required model
- Guests are anonymous server-authenticated identities, not unauthenticated clients. Keep usage counters in the authoritative database.
- Clearing browser state may lose an anonymous identity. Never claim one-trial-per-human enforcement without verified identity.
- Guest-to-account upgrade must preserve the guest's documents and history after ownership is safely linked.
- Keep entitlements configurable in persisted plan/policy data, not scattered constants.

## Quota enforcement
- Enforce quotas at the trusted API/service boundary and atomically with the operation reservation. Browser counters are display-only.
- Cover uploads, bytes, pages, storage, AI requests/tokens, comparisons, translations, summaries, conversions, concurrency, and retention.
- Make concurrent requests safe against race conditions; return a stable 429 response with reset/retry metadata where known.
- Do not silently delete work or downgrade existing data when a quota is reached. Explain the limit and provide a recovery/upgrade path.
- Apply per-identity and network rate limits. Use IP/device signals as risk inputs, never as sole proof of identity or sole denial reason.
- Verify bot-challenge tokens on the server. Challenge selectively; do not trust a client success flag.

## Privacy and security
- Avoid invasive fingerprinting. Minimize, document, and expire abuse signals.
- Never expose service-role credentials to browser bundles. Check identity, ownership, and role on every object and job.
- Test guest isolation, account linking conflicts, parallel quota requests, expired retention, and forged challenge tokens.
- Log identifiers and outcome codes only; do not log document content or authentication tokens.

## Before implementation
- Read root `AGENTS.md`, `document-security`, `backend-engineering`, and the current auth/data ADRs.
- Confirm which identity provider and database are authoritative. Do not introduce a second user or quota system.
- Define data migration, rollback, retention, and test database strategy before replacing existing auth.
