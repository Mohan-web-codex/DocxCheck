---
name: guest-access-quotas
description: Implement guest-first access, verified account upgrades, server-enforced quotas, abuse controls, and tenant isolation for DocxCheck.
---

# Guest Access and Quotas

Canonical detailed guidance: [guest-access-quotas SKILL.md](file:///C:/PROJECTS/DocxCheck/doc-intelligence-agent-skills/.agent/skills/guest-access-quotas/SKILL.md)

## Core Principles
1. **Anonymous Server-Authenticated Identity:**
   - Visitors receive an automatic anonymous JWT with `is_anonymous: true` and `role: 'authenticated'`.
   - Never rely on browser localStorage or client headers alone for identity or quotas.
   - Database Row-Level Security (RLS) scopes every query to `auth.uid()`.

2. **Server-Enforced Quotas (Initial Configurable Defaults):**
   - **Uploads:** 3 documents per rolling 24 hours.
   - **File Size:** Maximum 10 MB per document (returns HTTP 413 `FILE_SIZE_LIMIT_EXCEEDED`).
   - **Page Count:** Maximum 40 pages per document, 60 pages per day.
   - **Concurrency:** Maximum 1 concurrent processing job.
   - **AI Operations:** 5 chats, 2 comparisons, 1 translation (max 10 pgs), 2 summaries, 3 conversions.
   - **Retention:** Guest documents and derived artifacts expire after 24 hours of inactivity.
   - *Note:* These are initial defaults, not permanent business guarantees; all limits are configurable in `quota_policies`.

3. **Anti-Abuse & Network Protection:**
   - Privacy-preserving HMAC-SHA256 IP hashing (`antiAbuseService.hashIp()`).
   - Browser installation identifier hashing (`installation_id_hash`).
   - Network burst throttling (cool-down if $> 100$ reqs/min).
   - Cloudflare Turnstile bot verification on high-risk actions.
   - Document the reality: clearing cookies resets anonymous tokens; network burst and IP controls mitigate mass-bot generation.

4. **Lossless Account Upgrading:**
   - Upgrading via Email Magic Link or Google OAuth preserves all existing guest documents, versions, comparisons, and workspaces by linking `auth.users.id`.
