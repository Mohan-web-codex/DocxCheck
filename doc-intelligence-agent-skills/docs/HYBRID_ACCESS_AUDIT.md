# DocxCheck — Hybrid Guest + Account Backend Architecture Audit

**Audit Date:** 2026-11-28  
**Scope:** Review of current access, authentication, database, queue, and API implementations against the authoritative Hybrid Guest + Registered Account Architecture.  
**Auditor:** Principal Backend Architect, Application Security Engineer & Technical Lead  

---

## 1. Executive Context & Architectural Supersession

This audit reflects the newly mandated access model which strictly supersedes earlier phone-OTP and Express-monolith directions:
- **Default Experience:** Zero-login guest access. Immediate entrance to workspace powered by automated, anonymous identity behind the scenes (Supabase Anonymous Auth).
- **Account Linking:** Transition to registered account upon quota exhaustion or persistent feature request via Email Magic Link, Google OAuth, or verified email account linking without losing guest documents or state.
- **API Boundary:** Next.js Route Handlers as the authoritative short-lived public API boundary on Vercel, backed by Supabase PostgreSQL (with RLS), Supabase Storage, and a standalone, persistent background worker using a PostgreSQL-backed transactional lease queue.

---

## 2. Gap Analysis: Current Implementation vs. Authoritative Target

| Domain | Current Implementation (Inspected) | Authoritative Target Architecture | Gap Severity & Required Remediation |
|---|---|---|---|
| **Access Model** | Phone-number based OTP with Twilio/console fallback in `server.js`. Forces login before usage. | **Hybrid Guest + Account**: Automatic anonymous identity issuance; no visible login required for core features. | **CRITICAL GAP:** Supersede phone OTP. Implement automatic anonymous authentication, persistent session signals, and guest workspace initialization. |
| **Identity Linking** | User identity is strictly tied to `User.phone`. No account linking or conversion exists. | **Identity Linking**: Seamless linking of anonymous Supabase `auth.users` to verified email/OAuth identities while preserving workspace and document ownership. | **CRITICAL GAP:** Implement atomic account linking in PostgreSQL with explicit conflict-resolution and ownership transfer. |
| **API Boundary** | Split between root Express (`server.js`) and Next.js Edge route handlers (`frontend/src/app/api/*`). | **Next.js Route Handlers as Single Public API**: All public endpoints unified under Next.js Route Handlers (`/api/v1/*`), supported by shared core services. | **HIGH GAP:** Migrate business endpoints to Next.js Route Handlers. Retire Express routes after compatibility verification. |
| **Database & Tenancy** | MongoDB / Mongoose with flat schemas (`User`, `History`). No RLS, no tenant isolation. | **Supabase PostgreSQL 16 + pgvector**: Unified system of record with Row-Level Security (RLS) enabled on every exposed table. | **CRITICAL GAP:** Implement version-controlled SQL migrations for all 27+ entities with RLS policies distinguishing anonymous vs registered roles (`auth.uid()`, `auth.jwt() ->> 'is_anonymous'`). |
| **Quotas & Metering** | No quota enforcement. Unbounded requests until API key quota exhaustion. | **Centralized Quota Engine (`quota_policies`)**: Rolling 24h limits for guests (3 docs, 10MB/doc, 40 pgs/doc, 60 pgs/24h, 5 chats, 2 comparisons, 2 summaries, 1 translation). | **CRITICAL GAP:** Implement transactional quota checking and atomic usage increments in PostgreSQL preventing parallel bypass. |
| **Anti-Abuse & Bot Defense**| Only IP-based CORS origin checks in Express. Clearing localStorage/cookies resets client identity. | **Multi-Layer Defense**: Session tracking, hashed browser installation signals, HMAC-hashed client IPs, graduated throttling, and Cloudflare Turnstile token backend verification. | **CRITICAL GAP:** Implement multi-layer anti-abuse service with atomic counters and Turnstile verification. |
| **Queue & Workers** | Synchronous execution inside request handlers; BullMQ/Redis proposed earlier. | **PostgreSQL-Backed Durable Queue**: Transactional job claiming (`FOR UPDATE SKIP LOCKED`), leases, heartbeats, and dead-letter recovery run by an independent worker process. | **HIGH GAP:** Implement PostgreSQL lease-based queue to eliminate Redis operational dependency at current scale while guaranteeing durable, retryable execution. |
| **Document Storage** | In-memory Multer buffering or direct unauthenticated client Firebase Storage uploads. | **Private Supabase Storage**: Signed pre-signed upload URLs to quarantine bucket; post-validation move to immutable versioned storage. | **CRITICAL GAP:** Replace client Firebase storage with server-brokered Supabase Storage pre-signed upload/download URLs. |
| **Retention Lifecycle**| No expiration. History persists indefinitely in MongoDB. | **24-Hour Guest Ephemeral Retention**: Background worker purges expired guest documents, chunks, and derived artifacts 24 hours after last activity. | **HIGH GAP:** Implement automated guest retention sweeper and pre-expiry export controls. |

---

## 3. Migration and Compatibility Roadmap

1. **Database Unification:**
   - Stand up PostgreSQL schema using Supabase migrations (`migrations/001_initial_schema.sql`, `migrations/002_rls_policies.sql`).
   - Retain MongoDB connection in `server.js` purely as read-only legacy path during transitional verification; all new guest/account flows run on PostgreSQL.
2. **Next.js Route Handlers as Authoritative API:**
   - Build versioned `/api/v1` routes in `frontend/src/app/api/v1/`:
     - `/auth/guest` (Anonymous session generation & token issuance)
     - `/auth/link` (Account linking & data preservation)
     - `/quotas` (Entitlements, usage inquiry, and reset timestamps)
     - `/documents/upload` (Signed upload session creation)
     - `/documents/complete` (Quarantine verification & job dispatch)
     - `/documents/[id]` (Document metadata & pre-signed download)
     - `/jobs/[id]` (Asynchronous job status, cancel, and event stream)
     - `/comparisons` (Forensic comparison run creation)
     - `/chat` (Contextual streaming chat with citations)
     - `/translations` & `/summaries` (Durable async requests)
3. **Stand-Alone Background Worker:**
   - Co-locate persistent background worker under `worker/` in the repository, consuming jobs from the PostgreSQL queue using transactional leasing.
