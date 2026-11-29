-- ============================================================================
-- Migration: 001_initial_hybrid_schema.sql
-- Description: Authoritative hybrid guest + registered account PostgreSQL schema
-- Database: Supabase PostgreSQL 16+ with pgvector & pg_trgm
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================================================
-- 1. IDENTITY & PROFILE EXTENSIONS
-- ============================================================================

-- Links directly with Supabase auth.users
CREATE TABLE IF NOT EXISTS profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email VARCHAR(255),
    full_name VARCHAR(128),
    avatar_url TEXT,
    is_anonymous BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS guest_session_signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    installation_id_hash VARCHAR(64) NOT NULL,
    ip_hmac_hash VARCHAR(64) NOT NULL,
    user_agent_hash VARCHAR(64),
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_guest_session_user UNIQUE (user_id)
);

CREATE INDEX IF NOT EXISTS idx_guest_signals_ip ON guest_session_signals(ip_hmac_hash);
CREATE INDEX IF NOT EXISTS idx_guest_signals_inst ON guest_session_signals(installation_id_hash);

CREATE TABLE IF NOT EXISTS account_entitlements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    tier VARCHAR(32) NOT NULL DEFAULT 'guest', -- 'guest', 'registered_free', 'pro', 'enterprise'
    max_documents INT NOT NULL DEFAULT 3,
    max_storage_bytes BIGINT NOT NULL DEFAULT 52428800, -- 50 MB for guest
    max_file_size_bytes BIGINT NOT NULL DEFAULT 10485760, -- 10 MB for guest
    max_pages_per_doc INT NOT NULL DEFAULT 40,
    daily_ai_chat_limit INT NOT NULL DEFAULT 5,
    daily_comparison_limit INT NOT NULL DEFAULT 2,
    daily_translation_limit INT NOT NULL DEFAULT 1,
    daily_summary_limit INT NOT NULL DEFAULT 2,
    daily_conversion_limit INT NOT NULL DEFAULT 3,
    retention_hours INT NOT NULL DEFAULT 24, -- 24h for guest, 0 = indefinite
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_account_entitlement_user UNIQUE (user_id)
);

-- ============================================================================
-- 2. WORKSPACE & TENANCY
-- ============================================================================

CREATE TABLE IF NOT EXISTS workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(128) NOT NULL DEFAULT 'My Workspace',
    owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_guest_workspace BOOLEAN NOT NULL DEFAULT TRUE,
    storage_used_bytes BIGINT NOT NULL DEFAULT 0,
    is_legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ, -- set for guest workspaces: now() + 24 hours
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_workspaces_owner ON workspaces(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_expires ON workspaces(expires_at) WHERE is_guest_workspace = TRUE;

CREATE TABLE IF NOT EXISTS workspace_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL DEFAULT 'owner', -- 'owner', 'editor', 'viewer'
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_workspace_member UNIQUE (workspace_id, user_id)
);

-- ============================================================================
-- 3. DOCUMENTS, VERSIONS & CHUNKS
-- ============================================================================

CREATE TABLE IF NOT EXISTS upload_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    declared_mime_type VARCHAR(128) NOT NULL,
    declared_size_bytes BIGINT NOT NULL,
    client_sha256 VARCHAR(64) NOT NULL,
    quarantine_storage_path TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending', -- 'pending', 'uploaded', 'validated', 'rejected'
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    file_type VARCHAR(32) NOT NULL,
    current_version_number INT NOT NULL DEFAULT 1,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id);

CREATE TABLE IF NOT EXISTS document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    version_number INT NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    storage_path TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    page_count INT NOT NULL DEFAULT 0,
    detected_language VARCHAR(16) DEFAULT 'en',
    ocr_applied BOOLEAN NOT NULL DEFAULT FALSE,
    ocr_confidence NUMERIC(5,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_version UNIQUE (document_id, version_number)
);

CREATE TABLE IF NOT EXISTS document_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    page_number INT NOT NULL,
    raw_text TEXT NOT NULL DEFAULT '',
    normalized_text TEXT NOT NULL DEFAULT '',
    ocr_confidence NUMERIC(5,2),
    has_handwriting BOOLEAN NOT NULL DEFAULT FALSE,
    image_storage_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_page UNIQUE (document_version_id, page_number)
);

CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    page_number INT NOT NULL,
    chunk_ordinal INT NOT NULL,
    start_char_offset INT NOT NULL,
    end_char_offset INT NOT NULL,
    raw_content TEXT NOT NULL,
    normalized_content TEXT NOT NULL,
    token_count INT NOT NULL,
    minhash_signature INT[] NOT NULL DEFAULT '{}',
    tsv_content tsvector GENERATED ALWAYS AS (to_tsvector('english', raw_content)) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_chunk UNIQUE (document_version_id, chunk_ordinal)
);

CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON document_chunks USING GIN(tsv_content);

CREATE TABLE IF NOT EXISTS document_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    model_name VARCHAR(64) NOT NULL,
    embedding vector(768) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_chunk_embedding UNIQUE (chunk_id, model_name)
);

CREATE INDEX IF NOT EXISTS idx_embeddings_hnsw ON document_embeddings USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);

-- ============================================================================
-- 4. DURABLE POSTGRESQL QUEUE & PROCESSING JOBS
-- ============================================================================

CREATE TABLE IF NOT EXISTS processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_type VARCHAR(64) NOT NULL, -- 'document_ingest', 'ocr_processing', 'similarity_compare', 'translation', 'export'
    status VARCHAR(32) NOT NULL DEFAULT 'queued', -- 'queued', 'leased', 'processing', 'succeeded', 'failed', 'cancelled'
    current_stage VARCHAR(64) NOT NULL DEFAULT 'queued',
    idempotency_key VARCHAR(128) NOT NULL,
    total_units INT,
    completed_units INT NOT NULL DEFAULT 0,
    attempt_count INT NOT NULL DEFAULT 0,
    max_attempts INT NOT NULL DEFAULT 3,
    error_code VARCHAR(64),
    error_message TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    result_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    worker_id VARCHAR(64),
    leased_until TIMESTAMPTZ,
    last_heartbeat_at TIMESTAMPTZ,
    created_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_job_idempotency UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_jobs_claim ON processing_jobs(status, leased_until, created_at)
WHERE status IN ('queued', 'leased');

CREATE TABLE IF NOT EXISTS job_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
    attempt_number INT NOT NULL,
    worker_id VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL,
    error_details TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS job_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
    event_type VARCHAR(64) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload JSONB NOT NULL,
    published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_outbox_unpub ON outbox_events(created_at) WHERE published = FALSE;

-- ============================================================================
-- 5. FORENSIC COMPARISONS & MATCH EVIDENCE
-- ============================================================================

CREATE TABLE IF NOT EXISTS comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    mode VARCHAR(16) NOT NULL, -- '1:1', '1:N', 'N:1', 'M:N'
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    created_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS comparison_pairs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    target_document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    similarity_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    exact_match_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    paraphrase_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    citation_score NUMERIC(5,2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_comp_pair UNIQUE (comparison_id, target_document_version_id, source_document_version_id)
);

CREATE TABLE IF NOT EXISTS match_evidence (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_pair_id UUID NOT NULL REFERENCES comparison_pairs(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    target_chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    source_chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    category VARCHAR(32) NOT NULL, -- 'EXACT_OVERLAP', 'NEAR_EXACT', 'SEMANTIC_PARAPHRASE', 'CITATION_QUOTATION', 'OCR_UNCERTAIN'
    target_start_offset INT NOT NULL,
    target_end_offset INT NOT NULL,
    source_start_offset INT NOT NULL,
    source_end_offset INT NOT NULL,
    aligned_target_snippet TEXT NOT NULL,
    aligned_source_snippet TEXT NOT NULL,
    confidence_score NUMERIC(5,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS comparison_annotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_evidence_id UUID NOT NULL REFERENCES match_evidence(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    label VARCHAR(64) NOT NULL,
    note TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 6. AI, CHAT, CITATIONS & ARTIFACTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    role VARCHAR(16) NOT NULL, -- 'user', 'assistant'
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS citations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_message_id UUID REFERENCES chat_messages(id) ON DELETE CASCADE,
    match_evidence_id UUID REFERENCES match_evidence(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    citation_text TEXT NOT NULL,
    page_number INT,
    source_title VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS translation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    target_language VARCHAR(16) NOT NULL,
    translated_storage_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS generated_artifacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    artifact_type VARCHAR(64) NOT NULL, -- 'summary', 'translation', 'export_dossier'
    storage_path TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 7. SPREADSHEET ANALYTICS & REPORTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS spreadsheet_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    analysis_type VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS analysis_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    spreadsheet_analysis_id UUID NOT NULL REFERENCES spreadsheet_analyses(id) ON DELETE CASCADE,
    summary_metrics JSONB NOT NULL,
    charts_config JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS generated_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    report_type VARCHAR(64) NOT NULL,
    storage_path TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 8. USAGE, QUOTAS & ANTI-ABUSE ENGINE
-- ============================================================================

CREATE TABLE IF NOT EXISTS quota_policies (
    tier VARCHAR(32) PRIMARY KEY, -- 'guest', 'registered_free', 'pro'
    daily_uploads_limit INT NOT NULL,
    max_file_size_bytes BIGINT NOT NULL,
    max_pages_per_doc INT NOT NULL,
    daily_pages_limit INT NOT NULL,
    max_concurrent_jobs INT NOT NULL,
    daily_chat_limit INT NOT NULL,
    daily_comparison_limit INT NOT NULL,
    daily_translation_limit INT NOT NULL,
    daily_summary_limit INT NOT NULL,
    daily_conversion_limit INT NOT NULL,
    retention_hours INT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Seed default initial policies
INSERT INTO quota_policies (
    tier, daily_uploads_limit, max_file_size_bytes, max_pages_per_doc, daily_pages_limit,
    max_concurrent_jobs, daily_chat_limit, daily_comparison_limit, daily_translation_limit,
    daily_summary_limit, daily_conversion_limit, retention_hours
) VALUES 
('guest', 3, 10485760, 40, 60, 1, 5, 2, 1, 2, 3, 24),
('registered_free', 10, 26214400, 100, 200, 2, 25, 10, 5, 10, 10, 0)
ON CONFLICT (tier) DO NOTHING;

CREATE TABLE IF NOT EXISTS usage_counters (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    metric_name VARCHAR(64) NOT NULL, -- 'uploads', 'pages', 'chats', 'comparisons', 'translations', 'summaries', 'conversions'
    window_date DATE NOT NULL DEFAULT CURRENT_DATE,
    current_count INT NOT NULL DEFAULT 0,
    CONSTRAINT uq_user_metric_window UNIQUE (user_id, metric_name, window_date)
);

CREATE INDEX IF NOT EXISTS idx_usage_user_window ON usage_counters(user_id, window_date);

CREATE TABLE IF NOT EXISTS usage_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    metric_name VARCHAR(64) NOT NULL,
    quantity INT NOT NULL DEFAULT 1,
    ip_hmac_hash VARCHAR(64) NOT NULL,
    installation_id_hash VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS network_abuse_signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ip_hmac_hash VARCHAR(64) NOT NULL,
    window_hour TIMESTAMPTZ NOT NULL DEFAULT date_trunc('hour', CURRENT_TIMESTAMP),
    guest_sessions_created INT NOT NULL DEFAULT 1,
    failed_attempts INT NOT NULL DEFAULT 0,
    is_throttled BOOLEAN NOT NULL DEFAULT FALSE,
    requires_turnstile BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_ip_window UNIQUE (ip_hmac_hash, window_hour)
);

CREATE TABLE IF NOT EXISTS device_installation_signals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    installation_id_hash VARCHAR(64) NOT NULL UNIQUE,
    associated_user_count INT NOT NULL DEFAULT 1,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 9. AUDIT EVENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action VARCHAR(64) NOT NULL,
    target_type VARCHAR(64) NOT NULL,
    target_id UUID NOT NULL,
    request_id VARCHAR(64) NOT NULL,
    ip_hmac_hash VARCHAR(64),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_workspace ON audit_events(workspace_id, created_at DESC);
