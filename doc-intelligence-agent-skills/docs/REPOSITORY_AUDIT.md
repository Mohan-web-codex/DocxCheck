# Repository Audit — 2026-11-28

## Scope and evidence

This is a first-pass repository metadata and source review of the default branch `main`. It is not a local build, runtime test, dependency audit, secret-history scan or penetration test.

Repository: `Mohan-web-codex/DocxCheck`  
Default branch: `main`  
Visibility: public  
Observed default-branch head: `5a6ed7c71baba1f61bf1759af1a34f01b3fb8584`

## Observed structure

- Root Node.js application: `server.js`, root `package.json`, root `package-lock.json`.
- Next.js application: `frontend/`, with its own package manifest and lockfile.
- Existing agent playbook: `doc-intelligence-agent-skills/`, including skills, product specification, architecture, workflows, security, testing and design-system guidance.
- Root `.env` is tracked in the inspected default-branch tree.
- Root `.env.example` exists.

## Confirmed implementation details from inspected files

- Root package uses CommonJS and starts `server.js`; dependencies include Express 5, Mongoose, JWT, Twilio, Multer, CORS, dotenv and the Google Generative AI SDK.
- Root `server.js` contains Express API routes for OTP authentication, document similarity, web scan, summarization and history. It initializes a Gemini model and a MongoDB connection.
- The root server uses Multer memory storage and accepts uploads in request handlers.
- JWT signing has a weak fallback secret in the inspected source. This must be removed before production; production must fail closed when the required secret is absent.
- OTP generation uses `Math.random` in the inspected source; replace with a cryptographically secure generator and add attempt/rate limits before production.
- OTP values are logged in test mode in the inspected source; ensure this cannot happen in production.
- The inspected similarity route asks an LLM to return a similarity percentage from attached files/text. It is not a deterministic or validated passage-level similarity engine.
- The frontend package is Next.js 14 with TypeScript and contains API route handlers for chat, similarity and summarize/translate, plus workspace routes.
- The frontend package manifest includes Firebase, Gemini and Groq dependencies. Confirm which provider calls are server-side and remove unused or duplicated SDK dependencies only after usage analysis.

## Documentation drift

The root `README.md` describes an older vanilla HTML/CSS/JavaScript frontend and older model configuration. The current tree instead contains a Next.js application under `frontend/` and a separate root Express server. The README must be reconciled to the actual, verified startup and runtime topology; do not assume either app is production integrated.

The `frontend/README.md` is the generic create-next-app template and should be replaced with project-specific setup instructions after verifying the actual scripts and required environment variables.

## Priority engineering findings

1. **Secrets/configuration:** root `.env` is tracked. Its currently inspected contents appear to be development placeholders, not verified live credentials. Review local values and all Git history before removal/rotation claims. Add root ignore rules; remove the tracked local env file from the repository after preserving any needed local copy. Rotate any real credential found in history.
2. **Authentication:** remove fallback JWT secrets; harden OTP generation, storage (hash OTP), expiry, single-use semantics, brute-force controls and production SMS delivery.
3. **Upload safety:** replace unbounded in-memory upload handling for large files with streaming/quarantine/object storage; enforce file signatures, sizes, page limits, malware scanning where feasible and isolated parsing.
4. **Authorization:** test every document, history, job and export resource for object-level authorization and tenant isolation. Do not trust IDs supplied by the browser.
5. **Async processing:** move OCR, extraction, embeddings, comparison, translation and exports to durable jobs. Return a job ID and truthful state instead of blocking request handlers.
6. **Similarity validity:** separate lexical matching, semantic retrieval, passage alignment and any LLM explanation. Persist evidence, method/version and source offsets. Never present the score as a plagiarism verdict.
7. **API ownership:** map overlap between root Express routes and Next.js route handlers. Choose a single owner for each business capability and document a migration plan before removing or duplicating routes.
8. **Operations:** define consistent 400/401/403/404/409/413/415/422/429/500 errors, request IDs, health/readiness, structured redacted logs, rate limits, quotas, timeouts and recovery.
9. **Testing:** root `npm test` is a placeholder that intentionally exits with failure. Establish real test scripts; run lint/typecheck/build for the frontend from its own directory and verify root runtime separately.
10. **Persistence decision:** current root uses MongoDB. The proposed future architecture mentions PostgreSQL/pgvector. Do not add a second database casually; write an ADR choosing migration, coexistence boundaries and rollback before implementation.

## Not verified in this audit

- Whether real credentials appear in repository history.
- Whether the local Antigravity workspace has uncommitted changes or a local `.env`.
- Whether root/frontend apps install, compile, start or pass tests.
- Whether Firebase authentication/storage is wired securely.
- Whether every frontend API route and backend route is active or used.
- Deployment configuration, CI status, backups, monitoring, malware scanning and production access controls.

The next local task is a read-only audit and environment backup, followed by a prioritized backend remediation plan. Do not redesign the frontend before approved Figma screens arrive.
