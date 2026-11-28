# Express Server Coexistence & Deprecation Plan

**Document ID:** DOCXCHECK-DEP-001  
**Status:** Approved  
**Author:** Staff Backend Architect & Engineering Lead  
**Last Updated:** 2026-11-28  

---

## 1. Executive Summary

Historically, DocxCheck initiated development with a dual-stack prototype architecture:
1. An Express 5 monolith (`server.js`) managing phone-number OTP authentication, MongoDB Atlas history, and synchronous multipart file comparison.
2. A Next.js 14 App Router frontend (`frontend/`) hosting UI views alongside fragmented Edge API handlers (`/api/chat`, `/api/similarity`, `/api/summarize-translate`).

Under **ADR-007 (Hybrid Guest + Account Access Model)** and **ADR-009 (Next.js Route Handlers as Authoritative Public API Boundary)**, DocxCheck has transitioned to a unified, production-grade architecture:
- **Public API Boundary:** Next.js Route Handlers located at `/api/v1/*` inside the Next.js deployment (Vercel).
- **System of Record:** PostgreSQL 16 + `pgvector` with strict Row-Level Security (RLS).
- **Asynchronous Execution:** Standalone background daemon (`worker/index.js`) leasing jobs via PostgreSQL `FOR UPDATE SKIP LOCKED`.
- **Identity:** Supabase Anonymous Auth transitioning seamlessly to verified accounts without visible login hurdles.

This document outlines the coexistence strategy, migration milestones, and final deprecation checklist for retiring `server.js` and MongoDB dependencies.

---

## 2. Route Migration Mapping

| Legacy Express Route (`server.js`) | Legacy Role | Modern V1 Route (`frontend/src/app/api/v1/*`) | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /api/auth/send-otp` | Phone OTP generation | `POST /api/v1/auth/guest` & `POST /api/v1/auth/link` | Superseded | Replaced by instant zero-login anonymous session + verified magic link |
| `POST /api/auth/verify-otp` | Phone OTP verification & JWT issuance | `POST /api/v1/auth/guest` & `POST /api/v1/auth/link` | Superseded | Issues signed Supabase JWT with `is_anonymous` claim |
| `POST /api/analyze` | Synchronous multipart comparison (Multer) | `POST /api/v1/documents/upload` + `POST /api/v1/comparisons` | Superseded | Pre-signed private quarantine upload + async worker execution |
| `GET /api/history` | MongoDB query for past comparisons | PostgreSQL RLS query on `document_comparisons` | Migrating | Guest workspaces partitioned by 24h retention window |
| `GET /healthz` | Express uptime check | `GET /api/health` (Next.js) | Supported | Legacy endpoint preserved during transition |

---

## 3. Coexistence Phases

### Phase 1: Dual-Stack Stabilization (Current State)
- Express 5 runs independently on `http://localhost:5000` to support legacy unit tests and backwards compatibility.
- Next.js v1 route handlers (`/api/v1/*`) are authoritative for new features (guest auth, quotas, pre-signed uploads, job polling).
- Frontend SDK (`frontend/src/lib/api.ts`) points to `/api/v1/*` with legacy fallback methods intact.

### Phase 2: Route Redirection & Proxying
- Any incoming traffic to `localhost:5000` on deprecated endpoints emits a `Deprecation: true` HTTP response header and links to OpenAPI 3.1 documentation.
- Frontend components cease making direct calls to Express `server.js`.
- MongoDB Atlas usage is phased out; all transactional state is committed to PostgreSQL 16.

### Phase 3: Root Dependency Pruning
- Remove `mongoose`, `twilio`, and `multer` from root `package.json`.
- Consolidate environment variables into Next.js `.env` configuration.
- Verify zero regressions via `npm test`.

### Phase 4: Express Server Decommissioning
- Retire `server.js`.
- Root `npm start` launches the standalone background worker (`node worker/index.js`).
- Web deployment executes solely via Next.js (`npm run start` within `frontend/`).

---

## 4. Verification & Safeguards

Before removing `server.js`:
1. **100% Client Decoupling:** Grep scan confirms zero remaining calls from `frontend/src/` to port `5000`.
2. **Quota Parity:** Verify all guest and registered rate limits are enforced via `quota_policies` and PostgreSQL atomic counters.
3. **Queue Health:** Verify that background worker executes all document ingestion and forensic comparisons without Express involvement.
4. **Automated CI:** Ensure GitHub Actions CI pipeline passes all test suites on pull requests.
