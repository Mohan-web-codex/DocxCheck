# ADR-003: Durable Asynchronous Job Queue & Worker Architecture

**Status:** SUPERSEDED BY ADR-008 & ADR-015
**Date:** 2026-11-28
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead

> [!NOTE]
> The Redis 7 + BullMQ dependency from this ADR has been superseded by PostgreSQL Transactional Leases (`SELECT ... FOR UPDATE SKIP LOCKED`) in **ADR-008** and evaluated in **ADR-015** to eliminate extra infrastructure dependencies during Phase 0 and Phase 1.

---

## 1. Context & Problem Statement
Currently, `server.js` processes document uploads, file parsing, and Google Gemini API calls synchronously inside Express route handlers.
Processing 50-page PDFs or executing many-to-many comparisons across 100 documents takes minutes. Synchronous HTTP execution causes:
- Client request timeouts (30-second gateway limits).
- Server thread blocking and CPU exhaustion.
- Lost work when connections drop or the server restarts mid-analysis.
- Absence of retry mechanisms, progress reporting, or job cancellation.

---

## 2. Alternatives Considered

### Option A: In-Memory Node.js Event Loop / SetImmediate / Promises
- *Pros:* Zero external dependencies.
- *Cons:* Non-durable. If the Node.js process crashes or restarts, all running jobs and queues are permanently lost. No worker clustering, no distributed rate limiting, and impossible to scale horizontally across multiple servers.

### Option B: RabbitMQ / Apache Kafka
- *Pros:* Extreme message throughput; enterprise streaming capabilities.
- *Cons:* Excessive operational overhead for current scale (up to 100 documents per project); steep learning curve; complex dead-letter and job retry tracking compared to dedicated task queue solutions.

### Option C: Redis 7 + BullMQ with Transactional Outbox (Chosen)
- *Pros:*
  - Battle-tested, high-performance distributed job queue for Node.js.
  - Native support for job priorities, delays, rate-limiting, retries with exponential backoff, progress reporting, and cooperative cancellation.
  - BullMQ operates seamlessly with Redis, which is also utilized for API rate limiting and session caching.
  - Combines with the PostgreSQL Transactional Outbox pattern to guarantee zero lost jobs even during network partitions.
- *Cons:* Requires managing a Redis instance.

---

## 3. Decision
Implement a **Durable Asynchronous Worker Architecture using Redis 7 and BullMQ**, coupled with a **Transactional Outbox in PostgreSQL**.

### Architecture Workflow:
1. API handler receives request, creates a `processing_jobs` row in PostgreSQL with status `queued`, and writes an outbox message within the same transaction.
2. Background outbox publisher enqueues the job into BullMQ.
3. Isolated worker processes consume jobs from distinct prioritized queues:
   - `queue:ingestion` (Validation, parsing, text extraction)
   - `queue:ocr` (OCR processing, handwriting analysis)
   - `queue:comparison` (Candidate retrieval, passage alignment)
   - `queue:generation` (Summarization, translation, reports)
4. Workers update `processing_jobs` state: `queued` -> `validating` -> `extracting` -> `ocr` -> `indexing` -> `analyzing` -> `succeeded` / `failed`.
5. Clients query job progress via `GET /api/v1/jobs/{jobId}` or listen to Server-Sent Events (SSE).

---

## 4. Security Impact
- Workers run in isolated execution sandboxes with no direct inbound internet ports.
- Job payloads contain only IDs (`job_id`, `workspace_id`, `document_version_id`), never raw credentials, signed URLs, or confidential document text.

---

## 5. Cost & Operational Impact
- Redis consumes minimal RAM (~50–100 MB for thousands of concurrent jobs).
- Permits elastic worker autoscaling (scale to 0 during idle periods; scale up during large batch comparison runs).

---

## 6. Rollback Strategy
If Redis becomes unavailable in early development, a database-polling worker queue (using `SELECT ... FOR UPDATE SKIP LOCKED` on `processing_jobs`) can serve as an emergency fallback without changing the public API contract.

---

## 7. Validation Plan
- Test worker crash recovery: terminate worker process mid-job and verify BullMQ lock expiration and job re-assignment.
- Verify cancellation: invoke `POST /api/v1/jobs/{id}/cancel` and confirm worker halts subsequent chunk processing.
