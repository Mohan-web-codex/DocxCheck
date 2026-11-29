# ADR-009: Next.js Route Handlers as Authoritative Public API Boundary

**Status:** SUPERSEDED BY ADR-013
**Date:** 2026-11-28
**Deciders:** Principal Backend Architect, Staff Backend Engineer, Tech Lead

> [!NOTE]
> This ADR is formally superseded by **ADR-013**. Express 5 (`server.js`) is designated as the sole authoritative API boundary during migration to prevent split-brain logic and duplicated handlers. Next.js routes traffic to Express via Next.js proxy rewrites or direct client calls.

---

## 1. Context & Problem Statement
Earlier architecture evaluations considered retaining the root Express application (`server.js`) as the primary API while using Next.js strictly for UI rendering.
However, in a production deployment targeting Vercel:
- Running a separate Express container alongside Next.js requires dual hosting, multiple domain configurations, complex cross-origin cookies, and duplicate CORS maintenance.
- Next.js 14 App Router Route Handlers (`src/app/api/...`) natively provide serverless edge/node execution, streaming HTTP responses, automatic request routing, and co-location with frontend builds.
- The project prompt explicitly establishes:
  *"Preferred deployment direction: Next.js Route Handlers for the public short-lived API, with shared service modules and a separate background worker. Retire or migrate old Express API routes only after documenting compatibility and testing required behavior."*

---

## 2. Decision
Designate **Next.js App Router Route Handlers (`frontend/src/app/api/v1/...`) as the sole authoritative public API boundary**.

### Architecture Implementation:
1. Public short-lived API requests (auth, uploads, document listing, comparison submission, chat streaming) are served via Next.js Route Handlers deployed on Vercel.
2. Long-running document extraction, OCR, vector embedding, and alignment are offloaded asynchronously to the PostgreSQL-backed queue and executed by the persistent background worker.
3. Express routes in `server.js` are retired after migrating and verifying feature parity in Next.js Route Handlers.
4. Business logic is organized into clean, reusable service modules (`lib/services/*`) shared between Route Handlers and the standalone worker.

---

## 3. Security & Operational Impact
- **Unified Domain:** Frontend and API share the same origin, eliminating cross-site cookie and CORS complexities.
- **Edge WAF Protection:** Next.js Route Handlers benefit directly from Vercel Edge Firewall, DDoS mitigations, and JA4 fingerprinting.
- **Fail-Safe Serverless Execution:** Request handlers complete in $< 500$ ms by delegating heavy processing to asynchronous jobs, preventing serverless function execution timeouts.
