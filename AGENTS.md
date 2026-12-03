# DocxCheck — Repository Engineering Rules

These rules apply to every coding agent and contributor working in this repository.

## Operating principles

1. Inspect before changing. Read the root README, relevant package manifests, existing routes, types, tests, and the applicable skill under `doc-intelligence-agent-skills/.agent/skills/`.
2. Preserve working behavior. Do not rewrite a subsystem, rename folders, change frameworks, or introduce a new database/provider without a written reason and a migration plan.
3. Backend and architecture are the current priority. The product owner is designing the next UI/UX in Figma. Do not invent or redesign product screens until the approved Figma work is supplied. Backend contracts may use documented API examples and test fixtures.
4. Do not claim commands, tests, security checks, migrations, or manual verification passed unless actually executed and evidence is recorded.
5. Work in small, reviewable changes. Prefer one focused commit per cohesive task. Never commit generated dependencies, build output, local databases, uploads, secrets, or machine-specific files.
6. Keep documentation aligned with implementation. Mark proposals as proposed; mark implemented only when code and tests prove it.

## Repository reality

This repository currently contains a root Node.js/Express application and a separate Next.js application under `frontend/`, plus the existing `doc-intelligence-agent-skills/` playbook. Do not assume they are already a single integrated production system. Audit duplicate routes, duplicated dependencies, and ownership boundaries before consolidating anything.

The existing root README describes an older vanilla HTML/Express/MongoDB/Gemini implementation. Treat it as historical documentation until verified against the current code. The root Express server currently contains authentication, upload, AI similarity, web scan, summary, and history routes. The frontend is Next.js 14 and has route handlers for chat, similarity, and summarize/translate. Avoid creating a third API surface.

## Mandatory workflow

For each task:
1. State the observed current state and intended bounded change.
2. Read the relevant skill(s) and implementation files.
3. Identify API compatibility, data migration, security, and rollback implications.
4. Implement the smallest coherent change.
5. Add/update unit, integration, and regression tests.
6. Run available lint, type-check, test, and build commands from the correct package directory.
7. Inspect the git diff for secrets, generated files, unrelated formatting, and accidental UI changes.
8. Report PASS / FAIL / NOT RUN for each check, with command and reason.
9. Summarize files changed, decisions, known limitations, and next task.

## Architecture guardrails

- Keep a modular monolith for the API initially; use independently running workers for expensive document processing. Do not split into microservices without measured operational need.
- Treat originals as immutable. Derived extraction, OCR corrections, translations, summaries, embeddings, comparisons, and exports are versioned artifacts.
- Use durable asynchronous jobs for parsing, OCR, indexing, comparisons, translation, analytics, and exports. Request handlers must not wait for large files or model calls to finish.
- Use PostgreSQL as the system of record for new multi-tenant workspace data. Evaluate pgvector for embeddings. Do not introduce PostgreSQL alongside MongoDB casually; document the migration/ownership decision before changing persistence.
- Store binary originals and generated files in private object storage. Never persist large file bodies in application memory or expose storage keys.
- Use provider adapters for LLM, embeddings, OCR, translation, storage, and queue systems. Persist provider/model/algorithm/prompt versions with derived results.
- Enforce workspace-scoped authorization in every query, job, cache, search, artifact and export.
- Similarity scores are evidence, not plagiarism verdicts. Return passage-level evidence and methodology.
- Do not use an LLM for deterministic file conversion, arithmetic, authorization, or source-of-truth calculations.
- Cap the initial project at 100 documents, but use indexed candidate retrieval and bounded comparisons rather than naive all-pairs processing by default.

## Security and reliability

- Secrets belong in local ignored environment files or a secret manager. Never expose server credentials in `NEXT_PUBLIC_*`, client bundles, source code, logs, screenshots, fixtures, or commits.
- Keep `.env`, `.env.*` (except safe example templates), private keys, certificates, tokens, service-account files, database dumps, and credential exports out of git.
- Validate uploaded file signatures, sizes, page counts, archive expansion, and supported formats server-side. Treat filenames, MIME headers, document text, OCR and model output as untrusted.
- Parse untrusted files in isolated workers with time, CPU, memory, filesystem and network limits.
- Defend against IDOR/BOLA, path traversal, SSRF, XSS, CSRF where applicable, prompt injection, ZIP bombs, XML external entities, CSV formula injection, denial of service, and cross-tenant leakage.
- Do not log raw document content, secrets, prompts containing private document text, or signed URLs.
- Use rate limits, quotas, timeouts, bounded concurrency, retries with backoff, idempotency keys, dead-letter handling and durable job state.
- Return consistent errors; never expose stack traces or provider internals to clients.
- Implement explicit not-found (404), unauthorized (401), forbidden (403), validation (400/422), conflict (409), rate-limit (429), and safe server error (500) behavior.

## API conventions

- Use versioned API paths for new contracts (prefer `/api/v1` until a migration decision standardizes the existing application).
- Validate request and response payloads with schemas.
- Use pagination for collections and stable resource IDs.
- Use idempotency keys for job creation and upload finalization.
- Return a job resource immediately for long-running work; expose status, stage, progress derived from real units, errors, retries and cancellation.
- Keep API documentation and typed client contracts synchronized.
- Do not trust client-supplied workspace IDs or role claims.

## Frontend boundary

Always load the verified `impeccable` (`C:\Users\MOHAN\.gemini\config\skills\impeccable\SKILL.md` + `reference/craft-floor.md`) and `design-taste-frontend` (`C:\Users\MOHAN\.gemini\config\skills\design-taste-frontend\SKILL.md`) skills alongside `.agents/skills/design-taste/SKILL.md` and `.agents/skills/ui-ux-pro/SKILL.md` before any UI/UX changes. Preserve existing visual identity and all `/api/v1/*` contracts; avoid decorative bloat, hardcoded mock metrics, low-contrast gray copy, and violet/lavender AI-slop clichés.

## Definition of done

A task is done only when:
- requirements and acceptance criteria are met;
- authorization and validation are tested;
- loading, empty, partial, failure, retry, cancelled, not-found and permission-denied states are handled where relevant;
- migrations and rollback notes exist when schema changes;
- tests and static checks are run and reported truthfully;
- docs, environment examples and API contracts are updated;
- no secrets or unrelated files are in the diff;
- no TODO or mock is presented as working functionality.
