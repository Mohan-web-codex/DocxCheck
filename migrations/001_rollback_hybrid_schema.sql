-- ============================================================================
-- Migration: 001_rollback_hybrid_schema.sql
-- Description: Reversible rollback for DocxCheck hybrid schema, RLS, and functions
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- 1. Drop Stored Procedures and Queue Functions
DROP FUNCTION IF EXISTS purge_expired_guest_workspaces();
DROP FUNCTION IF EXISTS complete_job(UUID, VARCHAR, JSONB, VARCHAR, TEXT);
DROP FUNCTION IF EXISTS heartbeat_job(UUID, VARCHAR, INT);
DROP FUNCTION IF EXISTS claim_next_job(VARCHAR, INT);
DROP FUNCTION IF EXISTS check_and_increment_quota(UUID, VARCHAR, INT, INT);

-- 2. Drop Relational Tables (in reverse dependency order)
DROP TABLE IF EXISTS audit_events CASCADE;
DROP TABLE IF EXISTS device_installation_signals CASCADE;
DROP TABLE IF EXISTS network_abuse_signals CASCADE;
DROP TABLE IF EXISTS usage_events CASCADE;
DROP TABLE IF EXISTS usage_counters CASCADE;
DROP TABLE IF EXISTS quota_policies CASCADE;

DROP TABLE IF EXISTS generated_reports CASCADE;
DROP TABLE IF EXISTS analysis_results CASCADE;
DROP TABLE IF EXISTS spreadsheet_analyses CASCADE;
DROP TABLE IF EXISTS generated_artifacts CASCADE;
DROP TABLE IF EXISTS translation_jobs CASCADE;
DROP TABLE IF EXISTS citations CASCADE;
DROP TABLE IF EXISTS chat_messages CASCADE;
DROP TABLE IF EXISTS chat_sessions CASCADE;

DROP TABLE IF EXISTS comparison_annotations CASCADE;
DROP TABLE IF EXISTS match_evidence CASCADE;
DROP TABLE IF EXISTS comparison_pairs CASCADE;
DROP TABLE IF EXISTS comparisons CASCADE;

DROP TABLE IF EXISTS outbox_events CASCADE;
DROP TABLE IF EXISTS job_events CASCADE;
DROP TABLE IF EXISTS job_attempts CASCADE;
DROP TABLE IF EXISTS processing_jobs CASCADE;

DROP TABLE IF EXISTS document_embeddings CASCADE;
DROP TABLE IF EXISTS document_chunks CASCADE;
DROP TABLE IF EXISTS document_pages CASCADE;
DROP TABLE IF EXISTS document_versions CASCADE;
DROP TABLE IF EXISTS documents CASCADE;
DROP TABLE IF EXISTS upload_sessions CASCADE;

DROP TABLE IF EXISTS workspace_members CASCADE;
DROP TABLE IF EXISTS workspaces CASCADE;
DROP TABLE IF EXISTS account_entitlements CASCADE;
DROP TABLE IF EXISTS guest_session_signals CASCADE;
DROP TABLE IF EXISTS profiles CASCADE;
