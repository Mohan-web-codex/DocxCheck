# ADR-014: Zero-Loss MongoDB to PostgreSQL Migration Strategy (No Dual Writes)

**Status:** APPROVED (Extends ADR-002)
**Date:** 2026-11-28
**Deciders:** Principal Backend Engineer, Database Engineer, Technical Lead

---

## 1. Context & Problem Statement
The DocxCheck prototype currently uses MongoDB with two collections: `User` (phone-based accounts) and `History` (past comparison records).
The target architecture requires PostgreSQL 16 + `pgvector` with multi-tenant workspaces, Row-Level Security (RLS), and relational integrity.
A common failure pattern is implementing "dual writes" (writing concurrently to both MongoDB and PostgreSQL), which creates distributed consistency anomalies, double-failure modes, and ambiguous data ownership.

The mandate states: *"Migrate existing MongoDB data safely before removing MongoDB. No dual writes or split ownership."*

---

## 2. Decision

Adopt a **Phased Batch Migration without Dual Writes**:

1. **Strict Single Ownership:**
   - During Phase 0/1: MongoDB remains the authority for legacy phone accounts and legacy `/api/history` records.
   - All new features (workspaces, documents, versions, upload sessions, processing jobs, quotas) write strictly to PostgreSQL 16.
2. **Idempotent Batch Migration Tool (`scripts/migrate-mongo-to-postgres.js`):**
   - Connects to MongoDB (read-only) and PostgreSQL.
   - Maps each `User` (`phone`) into PostgreSQL `users` (`auth_provider = 'phone'`) and generates a personal `workspace`.
   - Maps each `History` record into PostgreSQL `document_comparisons` linked to the migrated user's workspace.
   - Computes deterministic migration keys (`external_migration_id`) so re-running the script is safe and idempotent.
   - Supports `--dry-run` mode to report projected record transformations and integrity checks without committing changes.
3. **Verification & Cutover Gate:**
   - Execute dry-run, then full migration.
   - Execute validation query comparing source record counts against target table rows.
   - Once verified, switch read queries from MongoDB to PostgreSQL.
   - Retire MongoDB connection and remove `mongoose` only after verification is confirmed.

---

## 3. Rollback Strategy
Because the migration process is non-destructive and read-only against MongoDB, rolling back during the transition requires zero data restoration: MongoDB data remains completely intact throughout the verification period.
