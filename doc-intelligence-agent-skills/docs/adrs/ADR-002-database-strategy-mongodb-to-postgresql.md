# ADR-002: System of Record Database & Migration Strategy (MongoDB to PostgreSQL + pgvector)

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead  

---

## 1. Context & Problem Statement
The current prototype utilizes MongoDB via Mongoose with two flat schemas: `User` (phone, otp) and `History` (flat record of analysis type, docs string, score, details).
The target product scope requires:
- Multi-tenant workspaces with role-based access control (RBAC).
- Document versioning, immutable upload sessions, and page/chunk offset mapping.
- Relational foreign keys ensuring cascading deletion and tenant isolation.
- Dense vector embeddings for semantic candidate retrieval across multi-document collections (up to 100 docs per project).
- Atomic outbox events for reliable background job dispatching.

We must decide whether to retain MongoDB, migrate to PostgreSQL, or run both concurrently.

---

## 2. Alternatives Considered

### Option A: Retain MongoDB & Add Separate Vector Database (e.g. Pinecone / Milvus)
- *Pros:* Keeps existing Mongoose models; avoids schema migration immediately.
- *Cons:* Lacks relational foreign key enforcement, risking orphaned records and cross-tenant data leakage. Introduces dual-database split-brain complexity (MongoDB for documents + Pinecone for embeddings) requiring two-phase commits to maintain consistency, increasing operational overhead and hosting costs.

### Option B: Run MongoDB and PostgreSQL Concurrently
- *Pros:* Allows gradual transition.
- *Cons:* High operational complexity, split-brain entity ownership, distributed transaction failures, and confusing developer ergonomics. Strictly discouraged by core repository rules.

### Option C: Standardize on PostgreSQL 16 with pgvector Extension (Chosen)
- *Pros:*
  - Unifies relational metadata, hierarchical document trees, workspace tenancy, transactional outbox queues, full-text search (`tsvector`), and dense vector embeddings (`pgvector`) within a single ACID-compliant database.
  - Native Row-Level Security (RLS) provides defense-in-depth against IDOR/BOLA attacks.
  - Proven enterprise reliability, zero licensing cost, and widespread managed cloud support (Cloud SQL, AWS RDS).
- *Cons:* Requires executing a migration plan from the initial MongoDB prototype schema to PostgreSQL.

---

## 3. Decision
Adopt **PostgreSQL 16 with pgvector as the single authoritative system of record**.

### Phased Migration Strategy:
1. **Phase 2 (Current):** Author and approve the canonical 27-entity relational DDL schema.
2. **Phase 3 (Foundations):** Configure Prisma or Knex migrations targeting PostgreSQL. Retain MongoDB connection conditionally only for legacy history reads if existing records exist.
3. **Phase 4 (Module Implementation):** Route all new workspace, document, chunk, job, and comparison data directly to PostgreSQL.
4. **Phase 5 (Decommissioning):** Run a one-time data migration script to convert historical prototype MongoDB records into PostgreSQL `audit_events` and `comparisons`, then drop Mongoose dependencies completely.

---

## 4. Security Impact
- **Positive:** Strong relational constraints prevent dangling records. Foreign keys enforce `ON DELETE CASCADE` or `RESTRICT` based on retention policy. Workspace-scoped queries prevent cross-tenant data access.
- **Negative / Risk:** Database connection pool starvation if queries hold open transactions during external AI calls. Mitigated by strict architecture rule: database transactions must never remain open during external model or network calls.

---

## 5. Cost & Operational Impact
- Eliminates SaaS fees for a third-party vector database ($70–$300/month for Pinecone).
- Consolidates backup, restore, replication, and disaster recovery under a single database engine.

---

## 6. Rollback Strategy
The relational schema will be managed via forward-and-backward reversible migration scripts (`up` and `down`). Until MongoDB is decommissioned in Phase 5, the MongoDB connection can be re-enabled if catastrophic issues occur during early PostgreSQL testing.

---

## 7. Validation Plan
- Schema migration verification via automated migration CI runners.
- Benchmark vector similarity search latency on 10,000 chunks (<15ms p95 with IVFFlat / HNSW indexes).
- Integration tests validating foreign key cascading and workspace isolation.
