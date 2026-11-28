# ADR-001: API Ownership & Consolidation Boundary

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead  

---

## 1. Context & Problem Statement
The DocxCheck repository currently exhibits an architectural split-brain:
1. Root Express application (`server.js`): Exposes `/api/auth/*`, `/api/analyze`, `/api/webscan`, `/api/summarize`, `/api/history`.
2. Frontend Next.js application (`frontend/src/app/api/*`): Exposes Edge Route Handlers for `/api/chat`, `/api/similarity`, and `/api/summarize-translate`.
3. Client utility (`frontend/src/utils/apiClient.ts`): Invokes non-existent endpoints (`/api/fast-tools/summarize`, `/api/fast-tools/translate`, `/api/vectors/index`).

This duplication produces divergent business logic, bypasses authentication in Next.js edge routes, prevents centralized rate limiting, and complicates deployments. The project must establish a single authoritative API boundary without introducing a third backend framework.

---

## 2. Alternatives Considered

### Option A: Consolidate Everything into Next.js Route Handlers
- *Pros:* Single process during local development; frontend and backend co-located.
- *Cons:* Next.js is optimized for page rendering and lightweight BFF (Backend-for-Frontend) operations. It is poorly suited for long-running socket connections, heavy streaming multipart uploads, deep background job orchestration, and long-lived worker pools. Edge and Serverless functions have execution timeouts (15–60 seconds) incompatible with multi-page document parsing.

### Option B: Rewrite API in Python / FastAPI
- *Pros:* Direct access to Python's rich data science and ML ecosystem (PyMuPDF, spaCy, LangChain, Celery).
- *Cons:* Violates the strict mandate to avoid introducing a third backend stack before establishing foundational stability. Requires rewriting working authentication, routing, and deployment configurations from scratch.

### Option C: Designate Node.js / Express as Sole Authoritative API Boundary (Chosen)
- *Pros:* Builds directly upon the existing server codebase; leverages established Express 5 foundations; keeps Next.js strictly as a UI rendering tier; enables clean separation of long-lived worker processes; preserves existing npm dependency ecosystem.
- *Cons:* Requires running two services (frontend on port 3000, backend on port 5000) during local development.

---

## 3. Decision
Designate the **Node.js / Express application as the sole authoritative API boundary** for all business logic, document operations, authentication, and background jobs.

1. Unify all endpoints under the versioned prefix `/api/v1`.
2. Deprecate and remove Next.js Route Handlers in `frontend/src/app/api/*`.
3. Reconfigure Next.js to communicate exclusively with the Express API via standard typed client calls (`NEXT_PUBLIC_API_URL`).
4. Reconcile `apiClient.ts` to strictly adhere to the unified OpenAPI specification.

---

## 4. Security Impact
- **Positive:** Closes unauthenticated access holes in Next.js edge routes; enforces uniform JWT verification, tenant isolation, and rate limiting at a single ingress point.
- **Auditing:** All API requests generate consistent structured audit logs with `X-Request-Id`.

---

## 5. Cost & Operational Impact
- Minimal infrastructure cost change; simplifies container deployment by establishing one backend container image and one frontend image.
- Reduces duplicate API gateway rules and unified monitoring under a single APM dashboard.

---

## 6. Rollback Strategy
If runtime integration issues arise during consolidation, Next.js route handlers can temporarily proxy requests to the Express backend using standard reverse proxy rewrite rules in `next.config.mjs` until client calls are fully migrated.

---

## 7. Validation Plan
- Automated integration test suite validating that all documented endpoints in `openapi.yaml` respond accurately through the Express server.
- Verifying that Next.js builds successfully with zero orphaned `/api` routes.
