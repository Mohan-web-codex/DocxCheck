# ADR-016: API Unification and Proxy Compatibility Strategy

## Status
**ACCEPTED** (Authoritative Architectural Decision)

## Date
2026-11-28

## Context
During the evolution of DocxCheck, API routes diverged across three separate locations:
1. **Legacy Express Routes (`server.js`):** Phone SMS/OTP authentication (`/api/auth/send-otp`, `/api/auth/verify-otp`), single-request Gemini analysis (`/api/analyze`, `/api/webscan`, `/api/summarize`), and user history (`/api/history`).
2. **Next.js Edge Route Handlers (`frontend/src/app/api/`):** Ephemeral Gemini integrations for chat (`/api/chat`), multimodal similarity (`/api/similarity`), and translation (`/api/summarize-translate`).
3. **Authoritative Express V1 Routers (`src/routes/v1/`):** Production-grade modular routes for anonymous guest sessions, account linking, quota inspection, quarantine upload, worker extraction, signed downloads, and job polling.

A naive migration that deletes Next.js route handlers or forces an immediate switch to Supabase Auth would break active frontend workflows, disrupt existing OTP phone authentication, and risk regression.

## Decision
1. **Zero Route Deletion or Disablement:**
   - No Next.js route files under `frontend/src/app/api/` will be deleted, renamed, or disabled in this pass.
   - Next.js Edge routes (`/api/chat`, `/api/similarity`, `/api/summarize-translate`) continue operating normally in development and production.
2. **Strict Preservation of Existing OTP Routes:**
   - The phone-based SMS/OTP routes (`/api/auth/send-otp` and `/api/auth/verify-otp`) in Express (`server.js`) are explicitly preserved and protected.
   - They will remain active and supported until a separately reviewed, approved Supabase Auth migration plan is formally executed.
3. **Safe Proxy Rewrites in Next.js (`frontend/next.config.mjs`):**
   - Next.js `rewrites()` are configured as **after-files rewrites**. This guarantees:
     - Existing Next.js route files (e.g. `/api/chat`, `/api/similarity`, `/api/summarize-translate`) take precedence and handle requests natively.
     - Unhandled API calls made by frontend components (such as `/api/auth/*`, `/api/analyze`, `/api/webscan`, `/api/summarize`, `/api/history`, and `/api/v1/*`) are transparently proxied to the authoritative Express backend at `BACKEND_URL` (`http://localhost:5000`).
4. **No Premature External Credentials or Data Migration:**
   - No Supabase production credentials will be injected into client environments in this pass.
   - No data will be migrated away from MongoDB until the migration pipeline has been tested in staging.
   - Frontend UI behavior remains identical.

## Comprehensive Mapping Table

| Frontend Call / Path | Caller Location | Handled By | Next.js Status | Express Backend Target | Compatibility Notes |
|---|---|---|---|---|---|
| `POST /api/auth/send-otp` | `api.auth.sendOtp` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 158) | **Preserved**. Phone OTP generation & SMS log. |
| `POST /api/auth/verify-otp` | `api.auth.verifyOtp` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 189) | **Preserved**. OTP hash validation & 7-day JWT. |
| `POST /api/analyze` | `api.analysis.compare` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 226) | **Preserved**. Multipart dual-file similarity check. |
| `POST /api/webscan` | `api.analysis.webScan` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 271) | **Preserved**. Google Search grounding scan. |
| `POST /api/summarize` | `api.analysis.summarize` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 308) | **Preserved**. Single document AI summary. |
| `GET /api/history` | `api.history.getHistory` | Express (`server.js`) | Proxied via rewrite | `server.js` (line 343) | **Preserved**. User analysis history query. |
| `POST /api/chat` | `apiClient.chatWithGemini` | Next.js Edge Route | Active in Next.js | Future: `/api/v1/chat` | Streaming Gemini 1.5 Flash SSE handler. |
| `POST /api/similarity` | Frontend Comparison | Next.js Edge Route | Active in Next.js | Future: `/api/v1/comparisons` | Multimodal 1:1, 1:N, N:1, AI detect handler. |
| `POST /api/summarize-translate` | `apiClient.summarize/translate` | Next.js Edge Route | Active in Next.js | Future: `/api/v1/transformations` | Edge summary and translation handler. |
| `POST /api/v1/auth/guest` | `api.auth.initGuestSession` | Express (`src/routes/v1/auth.js`) | Proxied via rewrite | `src/routes/v1/auth.js` | Authoritative anonymous guest session. |
| `POST /api/v1/auth/link` | `api.auth.linkAccount` | Express (`src/routes/v1/auth.js`) | Proxied via rewrite | `src/routes/v1/auth.js` | Authoritative guest-to-account upgrade. |
| `GET /api/v1/quotas` | `api.quotas.getQuotas` | Express (`src/routes/v1/quotas.js`) | Proxied via rewrite | `src/routes/v1/quotas.js` | Authoritative tier & quota inspection. |
| `POST /api/v1/documents/upload` | `api.documents.createUploadSession`| Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Pre-signed quarantine upload session. |
| `POST /api/v1/documents/complete`| `api.documents.completeUpload` | Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Finalize upload & enqueue ingest job. |
| `POST /api/v1/documents/upload-direct`| Backend Lab Console | Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Multipart direct dev-lab upload. |
| `GET /api/v1/documents/:id` | Backend Lab Console | Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Document metadata & extracted text. |
| `GET /api/v1/documents/:id/download`| Backend Lab Console | Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Time-limited signed download URL. |
| `DELETE /api/v1/documents/:id` | Backend Lab Console | Express (`src/routes/v1/documents.js`) | Proxied via rewrite | `src/routes/v1/documents.js` | Workspace-isolated deletion. |
| `GET /api/v1/jobs/:id` | `api.jobs.get` | Express (`src/routes/v1/jobs.js`) | Proxied via rewrite | `src/routes/v1/jobs.js` | Background queue job polling. |
| `POST /api/v1/jobs/:id/cancel`| Backend Lab Console | Express (`src/routes/v1/jobs.js`) | Proxied via rewrite | `src/routes/v1/jobs.js` | Cooperative worker job cancellation. |

## Consequences
- **Positive:** All existing frontend features continue functioning without downtime or code modifications.
- **Positive:** Legacy OTP authentication remains completely functional for existing users.
- **Positive:** Next.js and Express developers have an unambiguous contract of route ownership.
- **Negative / Tech Debt:** Temporary dual presence of AI handlers in Next.js and Express until Phase 2 worker migration is executed.
