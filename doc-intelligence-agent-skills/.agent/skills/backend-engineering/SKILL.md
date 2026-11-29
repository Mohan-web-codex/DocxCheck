---
name: backend-engineering
description: Design, implement, review and operate the DocxCheck backend without assuming a greenfield system.
scope:
  - HTTP controllers, application services, persistence and provider adapters
  - durable document-processing jobs, workers, queues and operational telemetry
  - root Express and frontend server-route ownership boundaries
trigger_rules:
  - Use before changing backend behavior, data ownership, job execution or runtime configuration.
  - Use with api-contracts for endpoint changes and authentication-authorization for identity or access changes.
  - Use with document-security and document-testing for sensitive document or worker changes.
canonical_references:
  - AGENTS.md
  - doc-intelligence-agent-skills/docs/ARCHITECTURE.md
  - doc-intelligence-agent-skills/docs/SECURITY.md
  - doc-intelligence-agent-skills/docs/WORKFLOWS.md
  - doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md
---

# Backend Engineering Skill — DocxCheck

## Before coding
- Read root `AGENTS.md`, the root and frontend package manifests, current README, relevant route handlers, services, models and tests.
- Read `document-architecture`, `document-security`, `document-intelligence` and `document-testing` skills when relevant.
- Map the actual runtime topology. Root Express and Next.js route handlers currently coexist; identify which process owns each endpoint and avoid duplicate business logic.
- Write down current behavior, proposed change, contract compatibility, migration path and verification plan.
- Do not assume a greenfield repository.

## Service design
- Keep HTTP controllers thin: parse/validate input, authenticate/authorize, call an application service, map a typed result to HTTP.
- Put business rules in services/use-cases. Put database and external integrations behind adapters.
- Avoid circular imports and giant route files. Use dependency injection or explicit constructors where it materially improves testability; do not introduce a framework solely for fashion.
- Use typed request/response schemas and a single error envelope.
- Keep controllers free of direct model-provider SDK calls.
- Version APIs and document compatibility/deprecation behavior.
- Use explicit UTC timestamps and stable identifiers.

## Data and tenancy
- Pick one authoritative store for each entity. Do not create split-brain ownership between MongoDB and PostgreSQL.
- Before adding PostgreSQL/pgvector, document whether MongoDB is retained, migrated, or limited to a legacy path. Include migration, backup, rollback and dual-write avoidance.
- Every workspace-owned row must have a workspace relationship and authorization check.
- Use transactions for related state changes; never hold database transactions open during model calls or long processing.
- Add indexes based on observed query paths; add uniqueness and foreign-key constraints for invariants.
- Use migrations, not startup-time ad hoc schema mutation.

## Durable background jobs
- Upload finalization, extraction, OCR, chunking, embeddings, comparisons, translations, summaries, spreadsheet analysis and exports are jobs.
- Persist the job and an outbox event atomically, then publish asynchronously. If the current stack has no queue, document a minimal reliable interim approach and its limitations before adding Redis/BullMQ.
- Job states: queued, validating, extracting, ocr, normalizing, indexing, analyzing, generating, finalizing, succeeded, failed, cancelled, needs_review.
- Persist stage changes, attempt count, timestamps, error codes and safe user-facing messages.
- Retry only transient failures; use exponential backoff with jitter and maximum attempts. Do not retry permanent validation/authorization failures.
- Make each stage idempotent and persist outputs by document version + stage version.
- Cancellation must be cooperative and prevent publication of incomplete artifacts.
- Do not fabricate progress percentages. Report completed pages/items and current stage.

## Provider adapters
- Define interfaces for chat/reasoning, embeddings, translation, OCR, reranking, object storage and analytics.
- Provider configuration is server-side. Enforce timeouts, concurrency, quotas, fallback policy, privacy classification and cost limits.
- Record model name/version, prompt/template version and inference settings with output provenance.
- Do not send customer documents to a cloud provider unless user/workspace policy allows it.
- Keep deterministic work (hashing, similarity calculations, arithmetic, conversion) outside LLM providers.

## API and errors
- Use schema validation and explicit max lengths, batch sizes, file limits and pagination bounds.
- Return 401 when unauthenticated, 403 when authenticated but unauthorized, 404 for inaccessible/nonexistent resources without leaking cross-tenant existence, 409 for state conflicts, 413 for payload too large, 415 for unsupported media, 422 for semantically invalid input, 429 for quotas, and safe 5xx responses for unexpected failures.
- Include request/correlation IDs. Never return stack traces, provider raw responses, environment values or storage keys.
- Protect state-changing cookie-authenticated routes with appropriate CSRF controls. Configure CORS from exact trusted origins, not wildcard plus credentials.

## Observability
- Use structured logs with request ID, workspace ID (non-sensitive internal identifier), actor ID, job ID, stage, duration, attempt and error code.
- Redact private filenames where policy requires. Never log raw text, model prompts containing document text, API keys, authorization headers or signed URLs.
- Add health/readiness checks that distinguish process liveness from database/queue/provider readiness.
- Track queue depth, job age, stage duration, failures, retries, OCR quality, provider latency and cost.

## Review checklist
- Is authorization checked on every object and action?
- Are input schemas and hard limits enforced?
- Are side effects idempotent?
- Can a worker crash and safely resume?
- Are all long operations asynchronous?
- Are transactions short?
- Is the API contract documented and tested?
- Are logs useful without exposing sensitive content?
- Is the failure behavior useful and honest?
- Can the change be rolled back?

## Mandatory workflow

1. Inspect the actual runtime topology, package manifests, route owners, data stores, tests and deployment assumptions.
2. Record the bounded change, compatibility impact, migration/rollback path, security impact and verification plan.
3. Keep controllers thin, business rules explicit, persistence behind adapters and provider calls behind interfaces.
4. Make long document work durable, idempotent, observable and safe to retry or cancel.
5. Run targeted checks, then review the diff for tenant leaks, unsafe logs, secrets and duplicate API ownership.

## Concrete checklist

- [ ] Every read, write, job poll, cache access, search and export is workspace-scoped.
- [ ] Originals are immutable and derived artifacts are versioned.
- [ ] Worker stages are resumable and do not fabricate progress.
- [ ] Transactions are short and provider/model versions are recorded.
- [ ] Readiness, correlation IDs and redacted logs support operations.

## Security constraints

- Fail closed when required production configuration is absent.
- Do not trust client IDs, roles, filenames, MIME types, storage keys or progress values.
- Never log document text, private prompts, authorization headers, tokens, signed URLs or environment values.
- Do not add a second datastore, queue or API owner without an explicit ownership and rollback decision.

## Definition of done

- [ ] Current behavior and compatibility are verified.
- [ ] Validation, authentication, authorization, failure, retry and cancellation paths are tested where relevant.
- [ ] Available checks are reported as PASS, FAIL, NOT TESTED or BLOCKED.
- [ ] No secrets, generated output, unrelated refactors or speculative frontend redesign are in the diff.

## References

- `AGENTS.md`
- `doc-intelligence-agent-skills/docs/ARCHITECTURE.md`
- `doc-intelligence-agent-skills/docs/SECURITY.md`
- `doc-intelligence-agent-skills/docs/WORKFLOWS.md`
- `doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md`
