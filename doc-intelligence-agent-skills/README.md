# DocxCheck — Agent Skills & Engineering Playbook

This directory contains the canonical detailed project skills, engineering documentation and design guidance for DocxCheck.

## Antigravity discovery

Antigravity workspace skills are exposed at the repository root in `.agents/skills/<skill-name>/SKILL.md`. Those root-level files are short discovery wrappers that direct the agent to the canonical detailed skill files in this directory. This avoids maintaining two full copies of each skill while making them discoverable by Antigravity.

The root `AGENTS.md` is the always-on repository rule set. Read it before implementation. GitHub login is only needed to access a connected private/local repository; never put credentials or API keys in a skill file. Application login is covered by `authentication-authorization`.

## Canonical detailed skills

- `.agent/skills/authentication-authorization/SKILL.md` — application login, OTP/password, sessions, MFA, membership, roles and object authorization.
- `.agent/skills/design-taste/SKILL.md` — visual quality and design restraint.
- `.agent/skills/ui-ux-pro/SKILL.md` — UX and frontend implementation. Defer visual implementation until approved Figma designs are supplied.
- `.agent/skills/document-architecture/SKILL.md` — system boundaries, data model and async processing.
- `.agent/skills/document-security/SKILL.md` — security threat model and sensitive document handling.
- `.agent/skills/document-intelligence/SKILL.md` — extraction, OCR, similarity, summarization and translation.
- `.agent/skills/document-testing/SKILL.md` — test strategy and release gates.
- `.agent/skills/backend-engineering/SKILL.md` — backend services, persistence, jobs, adapters and operations.
- `.agent/skills/api-contracts/SKILL.md` — versioned API and event contracts.
- `.agent/skills/secrets-configuration/SKILL.md` — environment and credential hygiene.
- `.agent/skills/guest-access-quotas/SKILL.md` — anonymous identity, account upgrades, quotas, and abuse controls.
- `.agent/skills/deployment-operations/SKILL.md` — hosting topology, workers, backups, recovery, and release evidence.
- `.agent/skills/repository-maintenance/SKILL.md` — branches, commits, dependencies, CI and repository structure.

## Canonical project documents

- `docs/PRODUCT_SPEC.md` — product scope and phased delivery.
- `docs/ARCHITECTURE.md` — proposed architecture and data model.
- `docs/SECURITY.md` — security baseline.
- `docs/TEST_PLAN.md` — verification matrix and release gates.
- `docs/WORKFLOWS.md` — product and processing workflows.
- `docs/REPOSITORY_AUDIT.md` — first-pass audit of the actual checked-in implementation and known drift.
- `docs/adrs/ADR-007-hybrid-guest-account-access-model.md` — accepted target for anonymous access, upgrade, and server-side quota enforcement.
- `docs/adrs/ADR-008-postgresql-transactional-queue-and-worker.md` — accepted target for Vercel, Supabase, and independently deployed workers.
- `design-system/MASTER.md` — initial design system; approved Figma work supersedes speculative UI work.

## Current engineering phase

Backend and architecture first. Prioritize authentication-authorization, backend-engineering, api-contracts, document-architecture, document-security, secrets-configuration, document-intelligence, repository-maintenance and document-testing. Do not redesign or implement frontend screens until the product owner supplies approved Figma designs.

For every task, inspect the existing code, work in a small branch-sized change, run relevant checks, inspect the diff, and report PASS / FAIL / NOT RUN / BLOCKED truthfully.

## Approved target direction (implementation is not complete)

- Guest-first Supabase Auth with verified account upgrade; PostgreSQL is authoritative for workspace/product data.
- Supabase private Storage for document objects; durable PostgreSQL job/outbox and separately deployed worker.
- Vercel hosts the Next.js application; never use serverless temporary storage or request execution for durable file processing.
- Keep the current Express API authoritative during migration and avoid duplicate Next.js business logic. Migrate existing MongoDB records before removing Mongoose; do not dual-write.
- Guest quotas in ADR-007 are initial configurable defaults, not implemented or production-validated limits.
- Hosting provider setup, Turnstile, database policies, migration execution, backup restore, and staging gates remain unverified until actually configured and tested.

## Product guardrails

- Similarity is evidence, not a plagiarism verdict.
- Show passage-level evidence, source locations, methodology and uncertainty.
- OCR confidence and unsupported handwriting scripts must be visible.
- Originals are immutable; corrections and generated outputs are versioned.
- AI summaries/translations are drafts unless a separate qualified review/certification process exists.
- Customer content is not used for training by default.
- No unlicensed internet-wide or academic-corpus plagiarism claims.
- No credentials, API keys, OTPs, session tokens or private document content belong in skills.
