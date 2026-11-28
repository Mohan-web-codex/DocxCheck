# DocxCheck — Backup and Disaster Recovery (DR) Plan

**Target RTO (Recovery Time Objective):** $< 1$ hour  
**Target RPO (Recovery Point Objective):** $< 5$ minutes  
**Author:** Principal DevOps & Database Architect  

---

## 1. Backup Strategy Overview

| Tier | Component | Backup Mechanism | Frequency | Retention | Storage Location |
|---|---|---|---|---|---|
| **Database** | Supabase PostgreSQL | WAL (Write-Ahead Logging) Continuous Archival + Daily LSN snapshot (`pg_dump`) | Real-time continuous + Daily at 02:00 UTC | 30 days | Encrypted secondary object storage (multi-region) |
| **Object Storage** | `documents-private` | S3 Cross-Region Versioning & Replication (CRR) | Continuous real-time | Permanent for registered; 24h lifecycle rule for guest | Secondary cloud bucket |
| **Quarantine** | `quarantine-private` | Ephemeral lifecycle purge | Purged automatically after 2 hours | 2 hours | Primary bucket |
| **Configuration** | Git & Secrets | Version-controlled migrations in Git; encrypted secrets in Cloud Key Vault | On every commit | Indefinite | GitHub private repo + AWS KMS / GCP Secret Manager |

---

## 2. Step-by-Step Restoration Verification

### Database Restore Procedure:
1. Identify target recovery timestamp (e.g., prior to catastrophic failure or corrupted migration).
2. Launch a standby PostgreSQL instance or execute Supabase Point-in-Time Recovery (PITR):
   ```bash
   # Emergency cold-restore using pg_restore
   createdb -h localhost -U postgres docxcheck_recovery
   pg_restore -h localhost -U postgres -d docxcheck_recovery -v docxcheck_backup_latest.dump
   ```
3. Re-verify Row-Level Security:
   ```sql
   SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public';
   -- Must return rowsecurity = true for all tables
   ```
4. Verify RLS isolation by executing query as `anon` role.

---

## 3. Worker Crash & Queue Recovery

1. If worker process crashes mid-extraction:
   - The job's `leased_until` timestamp naturally expires in PostgreSQL within 60 seconds.
   - The next available worker calling `claim_next_job()` atomically re-claims the job (`attempt_count` increments).
   - If the crash was caused by a fatal poison-pill file (e.g. parser vulnerability), `attempt_count` hits `max_attempts` (3) and moves the job to `status = 'failed'` (dead-letter queue) without taking down the worker cluster.

---

## 4. Ephemeral Guest Lifecycle & Retention

1. Guest documents and workspaces expire 24 hours after last activity.
2. The database function `purge_expired_guest_workspaces()` runs every hour via pg_cron or worker cron.
3. Cascading foreign keys (`ON DELETE CASCADE`) automatically wipe:
   `workspaces` $\rightarrow$ `documents` $\rightarrow$ `document_versions` $\rightarrow$ `document_chunks` $\rightarrow$ `document_embeddings` $\rightarrow$ `comparisons`.
4. Storage worker purges matching object keys from `documents-private`.
