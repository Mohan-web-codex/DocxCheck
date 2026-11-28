# ADR-008: PostgreSQL-Backed Durable Job Queue & Standalone Worker

**Status:** APPROVED (Supersedes ADR-003 Redis dependency)  
**Date:** 2026-11-28  
**Deciders:** Principal Backend Architect, DevOps Engineer, Tech Lead  

---

## 1. Context & Problem Statement
DocxCheck requires durable background processing for document extraction, OCR, vector embedding, and forensic comparison.
ADR-003 previously recommended Redis 7 + BullMQ. While BullMQ is robust, introducing Redis at this stage adds an extra stateful infrastructure component, separate hosting costs, additional VPC peering complexity, and potential split-brain failure modes between PostgreSQL transactions and Redis queues.
PostgreSQL 16 provides `SELECT ... FOR UPDATE SKIP LOCKED`, which allows high-concurrency, ACID-compliant, durable queue processing directly inside the primary database.

---

## 2. Alternatives Considered

### Option A: External Redis 7 + BullMQ (from ADR-003)
- *Pros:* High throughput; native UI tools (Bull-Board).
- *Cons:* Additional infrastructure dependency; separate billing; potential distributed transaction inconsistencies (queue enqueued but DB transaction rolled back).

### Option B: Serverless Functions Triggered via Webhooks / Inngest
- *Pros:* Managed serverless orchestration.
- *Cons:* Vendor lock-in; execution duration limits (Vercel has 15s to 300s caps); expensive at scale.

### Option C: PostgreSQL Transactional Queue with Worker Heartbeats & Leases (Chosen)
- *Pros:*
  - Zero extra infrastructure: Leverages existing Supabase PostgreSQL.
  - 100% ACID consistency: Enqueueing a job and inserting a document occur in the same database transaction, eliminating outbox synchronization lag.
  - High concurrency: `SELECT ... FOR UPDATE SKIP LOCKED` allows dozens of worker threads to claim distinct jobs concurrently with sub-millisecond overhead.
  - Resilient leasing: If a worker process crashes, its lease expires, and another worker automatically claims the job without data loss.
  - Standalone worker: The worker runs as an independent persistent Node.js process (e.g. on Railway, Render, Fly.io, or container cluster), decoupled from Vercel function timeouts.
- *Cons:* Slightly lower peak throughput than Redis (PostgreSQL handles $\approx 2,000$ jobs/sec easily, which far exceeds DocxCheck's initial target of hundreds of jobs/sec).

---

## 3. Decision
Implement a **PostgreSQL-Backed Durable Job Queue with Transactional Leases** and an **Independent Worker Process**:
1. `processing_jobs` stores job metadata, stage status, lease timeouts, heartbeats, and attempt counters.
2. The database function `claim_next_job(p_worker_id, p_lease_seconds)` atomically claims the next pending or expired job using `FOR UPDATE SKIP LOCKED`.
3. An independent worker process continuously claims jobs, refreshes heartbeats during execution, and marks jobs `succeeded` or `failed`.
4. If a job fails due to a transient error, it retries with exponential backoff up to `max_attempts` (default 3), after which it enters the `dead_letter` / `failed` state.

---

## 4. Security Impact
Workers authenticate to PostgreSQL using dedicated, least-privileged service roles (`docxcheck_worker`) restricted to job tables and document artifact storage.

---

## 5. Rollback Strategy
The `ProcessingQueue` interface in the application abstracts job submission. If message throughput eventually exceeds PostgreSQL capacity (e.g. $> 5,000$ concurrent jobs/min), the queue adapter can be swapped for BullMQ/Redis without modifying business controllers.
