# ADR-013: Authoritative Express API Boundary & Next.js Proxy Integration

**Status:** APPROVED (Supersedes ADR-009)
**Date:** 2026-11-28
**Deciders:** Principal Backend Engineer, Technical Lead, Application Security Engineer

---

## 1. Context & Problem Statement
Previous architectural proposals (ADR-009) evaluated moving the public API boundary entirely into Next.js App Router Route Handlers (`frontend/src/app/api/v1/*`).
However, this created an immediate architectural split-brain and duplicated business logic:
1. Express (`server.js`) on port 5000 holds existing authentication, MongoDB connections, middleware, and operational tooling.
2. Duplicating auth, quota enforcement, upload validation, and queue interactions inside Next.js Route Handlers creates parallel implementations, double maintenance, and split ownership.
3. Next.js Route Handlers on Vercel Edge/Serverless run in ephemeral execution environments with strict execution duration limits (15–30 seconds), making them unsuitable for heavy file orchestration or long-lived database connections.

To adhere to the core repository mandate in `AGENTS.md` ("*Keep a modular monolith for the API initially... Keep the current Express API authoritative during migration; do not duplicate business logic in Next.js handlers*"), the architecture must establish a single authoritative API boundary.

---

## 2. Decision

1. **Designate Node.js / Express 5 (`server.js`) as the sole authoritative API boundary** for all business logic, guest authentication, account upgrades, quota enforcement, upload sessions, and background job dispatches.
2. **Mount the versioned `/api/v1` routes in Express** using modular route handlers (`src/routes/v1/auth.js`, `src/routes/v1/quotas.js`, `src/routes/v1/documents.js`, `src/routes/v1/jobs.js`).
3. **Next.js acts strictly as the frontend presentation layer**. In production and local development, Next.js proxies `/api/v1/*` requests to the Express backend via Next.js rewrites in `frontend/next.config.mjs`, or the frontend client calls `NEXT_PUBLIC_API_URL` directly.
4. **No business logic is duplicated in Next.js**. The Next.js Edge route handlers (`api/chat`, `api/similarity`, `api/summarize-translate`) are phased out in favor of the authoritative Express API and background worker.

---

## 3. Runtime Topology in Single Repository

The single DocxCheck repository runs three cooperative processes without introducing microservices:
1. **Web Frontend:** `cd frontend && npm run dev` (Port 3000) — UI rendering, static assets, client bundle.
2. **Authoritative API:** `npm start` (`node server.js`, Port 5000) — Express 5 modular monolith handling `/api/v1/*` and legacy routes.
3. **Durable Worker:** `node worker/index.js` — Standalone daemon claiming processing jobs via PostgreSQL `FOR UPDATE SKIP LOCKED`.

---

## 4. Consequences & Rollback

- **Positive:** Single source of truth for auth tokens, rate limits, and quota counters; zero duplicate validation logic; complete testability using standard Supertest/Node test runner.
- **Rollback:** If proxying via Next.js rewrites experiences routing issues, the frontend client falls back to direct CORS calls to `http://localhost:5000` via `NEXT_PUBLIC_API_URL`.
