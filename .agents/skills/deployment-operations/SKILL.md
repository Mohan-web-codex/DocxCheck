---
name: deployment-operations
description: Prepare and verify DocxCheck deployment, workers, secrets, health checks, backups, recovery, and production readiness.
---

# Deployment Operations

Canonical detailed guidance: [deployment-operations SKILL.md](file:///C:/PROJECTS/DocxCheck/doc-intelligence-agent-skills/.agent/skills/deployment-operations/SKILL.md)

## Core Principles
1. **Runtime Process Separation:**
   - **Frontend:** Next.js on Vercel (`cd frontend && npm run dev` / `npm run build`).
   - **Authoritative API:** Express 5 modular monolith (`node server.js` / `npm start`).
   - **Durable Worker:** Independent Node.js daemon (`node worker/index.js`).
   - Heavy document extraction and OCR must NEVER execute inside short-lived API handlers or serverless execution requests.

2. **Durable Queues & Worker Leases:**
   - PostgreSQL-backed transactional queue using `SELECT ... FOR UPDATE SKIP LOCKED`.
   - Worker leasing with 60s visibility timeout and active heartbeats every 15s.
   - Max 3 attempts with exponential backoff before transitioning to `failed`/dead-letter state.
   - Cooperative cancellation and graceful worker draining on SIGTERM/SIGINT.

3. **Secrets & Environment Discipline:**
   - Strict validation via `src/config/env.js`; fail fast if `JWT_SECRET` is $< 32$ characters.
   - Never print or leak secret values in logs, console output, or client bundles.
   - Maintain `.env.example` templates; never commit `.env` files.

4. **Health & Diagnostics Probes:**
   - `/healthz`: Liveness probe returning process uptime and timestamp.
   - `/readyz`: Dependency-aware readiness probe verifying PostgreSQL/database connectivity.

5. **Backups & Disaster Recovery:**
   - PostgreSQL daily snapshots and WAL archiving (Point-In-Time Recovery).
   - S3-compatible private object storage versioning and cross-region replication for documents.
   - Drills must verify restoration before claiming backup compliance.
