# ADR-015: Queue Technology Evaluation: Supabase Queues / PGMQ vs. PostgreSQL Transactional Leases

**Status:** APPROVED (Extends ADR-008)
**Date:** 2026-11-28
**Deciders:** Principal Backend Engineer, DevOps Engineer, Technical Lead

---

## 1. Context & Problem Statement
DocxCheck requires an asynchronous queue to orchestrate document ingestion, OCR extraction, text indexing, and forensic comparisons.
We must evaluate queue options within PostgreSQL / Supabase:
1. **PGMQ (PostgreSQL Message Queue):** An open-source extension implemented in Rust/C for message queues in PostgreSQL, recently adopted in Supabase as "Supabase Queues".
2. **Native Transactional Leases (`SELECT ... FOR UPDATE SKIP LOCKED`):** Native SQL queue patterns with leasing and worker heartbeats.
3. **External Queue (BullMQ / Redis):** Redis-based distributed queue (evaluated in ADR-003).

---

## 2. Evaluation Matrix

| Metric | PGMQ / Supabase Queues | Native `FOR UPDATE SKIP LOCKED` | BullMQ + Redis |
| :--- | :--- | :--- | :--- |
| **Dependency Requirement** | Requires `pgmq` extension installed by database superuser | **Zero dependencies** (Native ANSI SQL in standard PostgreSQL 16+) | Requires running a separate Redis 7 instance |
| **Portability** | Limited to environments supporting `pgmq` extension (Supabase cloud or custom Docker) | **100% Portable** (Runs on Supabase, AWS RDS, GCP Cloud SQL, local Docker, embedded test DB) | Requires Redis network connection & auth |
| **ACID Atomicity with Data** | High (in-database transaction) | **High (100% atomic)**: Document creation and job enqueuing happen in same transaction | Lower: Requires Transactional Outbox pattern to avoid split-brain |
| **Lease & Heartbeat Control** | Built-in visibility timeout (vt) | **Direct control via `heartbeat_job()` stored procedure** | Built-in lock renewal via BullMQ |
| **Operational Overhead** | Low to moderate | **Minimal** (Simple SQL functions, zero extension compilation) | Moderate (Two databases to monitor, back up, and secure) |
| **Throughput Suitability** | ~1,000–5,000 msgs/sec | ~1,500–4,000 msgs/sec (More than sufficient for initial 100-doc capacity) | ~10,000+ msgs/sec |

---

## 3. Decision

1. **Adopt Native Transactional Leases (`SELECT ... FOR UPDATE SKIP LOCKED`) with Stored Procedures as the default queue implementation**:
   - Implemented via `claim_next_job()`, `heartbeat_job()`, and `complete_job()` in `migrations/003_quota_and_queue_functions.sql`.
   - Runs out-of-the-box on every PostgreSQL 16 instance without requiring elevated extension installation permissions or custom extensions.
2. **Abstract Queue Access via `JobQueue` Service**:
   - The application interfaces with the queue exclusively through `src/services/jobQueue.js`.
   - If a deployment environment enables the `pgmq` extension or needs extreme throughput via BullMQ, the underlying adapter can be swapped with zero impact on controllers or worker processing logic.
