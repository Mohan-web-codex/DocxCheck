# DocxCheck — Relational Database Schema Specification

**Target Database:** PostgreSQL 16+ with `pgvector` & `pg_trgm` extensions  
**Status:** APPROVED ARCHITECTURAL BASELINE  
**Author:** Staff Backend Engineer & Principal Software Architect  

---

## 1. Schema Design Principles

1. **Strict Multi-Tenant Isolation:** Every top-level entity is partitioned by `workspace_id`. Child entities enforce referential integrity to their parent workspace.
2. **Immutable Evidence Chain:** Original documents (`documents`, `document_versions`) are strictly write-once. Derived extractions, chunking, OCR revisions, translations, and analyses are stored as separate versioned artifacts.
3. **Auditability & Provenance:** Every table includes `created_at` (UTC timestamp) and actor attribution (`created_by_user_id`). Critical lifecycle transitions emit records to `audit_events`.
4. **Resilient Asynchronous Outbox:** All background jobs use the Transactional Outbox pattern (`outbox_events`) to eliminate split-brain inconsistencies between database transactions and Redis/BullMQ queues.
5. **Vector & Lexical Search Co-Location:** High-dimensional vector embeddings (`vector(768)`) and trigram/full-text indexes (`tsvector`, `gin_trgm_ops`) reside directly within PostgreSQL, removing the need for external vector databases.

---

## 2. Complete Entity-Relationship Overview

```mermaid
erDiagram
    WORKSPACES ||--o{ WORKSPACE_MEMBERS : contains
    WORKSPACES ||--o{ COLLECTIONS : organizes
    WORKSPACES ||--o{ DOCUMENTS : owns
    WORKSPACES ||--o{ PROCESSING_JOBS : executes
    WORKSPACES ||--o{ COMPARISONS : runs
    WORKSPACES ||--o{ CHAT_SESSIONS : hosts
    WORKSPACES ||--o{ AUDIT_EVENTS : records

    USERS ||--o{ WORKSPACE_MEMBERS : participates
    USERS ||--o{ AUDIT_EVENTS : triggers

    COLLECTIONS ||--o{ DOCUMENTS : groups

    DOCUMENTS ||--o{ DOCUMENT_VERSIONS : tracks
    DOCUMENT_VERSIONS ||--o{ EXTRACTED_PAGES : extracts
    EXTRACTED_PAGES ||--o{ DOCUMENT_CHUNKS : splits
    DOCUMENT_CHUNKS ||--o{ EMBEDDINGS : vectors

    PROCESSING_JOBS ||--o{ JOB_ATTEMPTS : retries
    PROCESSING_JOBS ||--o{ OUTBOX_EVENTS : triggers

    COMPARISONS ||--o{ COMPARISON_RUNS : executes
    COMPARISON_RUNS ||--o{ MATCHING_PASSAGES : discovers
    MATCHING_PASSAGES ||--o{ CITATIONS : references
    MATCHING_PASSAGES ||--o{ ANNOTATIONS : reviews

    CHAT_SESSIONS ||--o{ CHAT_MESSAGES : sends
    DOCUMENT_VERSIONS ||--o{ TRANSLATION_JOBS : translates
    DOCUMENT_VERSIONS ||--o{ SPREADSHEET_ANALYSES : analyzes
    DOCUMENT_VERSIONS ||--o{ GENERATED_ARTIFACTS : derives
    WORKSPACES ||--o{ EXPORTS : compiles
    DOCUMENT_VERSIONS ||--o{ DOCUMENT_REVISIONS : corrects
```

---

## 3. Detailed Data Definition Language (DDL)

```sql
-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- ============================================================================
-- 1. TENANCY, IDENTITY & ACCESS CONTROL
-- ============================================================================

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    phone_e164 VARCHAR(32) UNIQUE,
    email VARCHAR(255) UNIQUE,
    password_hash VARCHAR(255),
    full_name VARCHAR(128),
    avatar_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_superadmin BOOLEAN NOT NULL DEFAULT FALSE,
    otp_hash VARCHAR(255),
    otp_expires_at TIMESTAMPTZ,
    otp_attempts_count INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE workspaces (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(128) NOT NULL,
    slug VARCHAR(128) NOT NULL UNIQUE,
    owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    retention_days INT NOT NULL DEFAULT 365,
    max_documents INT NOT NULL DEFAULT 100,
    max_storage_bytes BIGINT NOT NULL DEFAULT 5368709120, -- 5 GB
    storage_used_bytes BIGINT NOT NULL DEFAULT 0,
    is_legal_hold BOOLEAN NOT NULL DEFAULT FALSE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE roles_and_permissions (
    id VARCHAR(32) PRIMARY KEY, -- 'owner', 'admin', 'editor', 'reviewer', 'viewer'
    description TEXT NOT NULL,
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE workspace_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role_id VARCHAR(32) NOT NULL REFERENCES roles_and_permissions(id) ON DELETE RESTRICT,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_workspace_member UNIQUE (workspace_id, user_id)
);

CREATE INDEX idx_workspace_members_user ON workspace_members(user_id);
CREATE INDEX idx_workspace_members_workspace ON workspace_members(workspace_id);

-- ============================================================================
-- 2. COLLECTIONS, DOCUMENTS & IMMUTABLE VERSIONS
-- ============================================================================

CREATE TABLE collections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    name VARCHAR(128) NOT NULL,
    description TEXT,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_workspace_collection_name UNIQUE (workspace_id, name)
);

CREATE TABLE upload_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    uploader_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    filename VARCHAR(255) NOT NULL,
    declared_mime_type VARCHAR(128) NOT NULL,
    declared_size_bytes BIGINT NOT NULL,
    client_sha256 VARCHAR(64) NOT NULL,
    quarantine_storage_key TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'pending', -- 'pending', 'uploaded', 'validated', 'rejected', 'expired'
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    collection_id UUID REFERENCES collections(id) ON DELETE SET NULL,
    title VARCHAR(255) NOT NULL,
    file_type VARCHAR(32) NOT NULL, -- 'pdf', 'docx', 'xlsx', 'txt', 'image'
    current_version_number INT NOT NULL DEFAULT 1,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_documents_workspace ON documents(workspace_id, is_deleted);
CREATE INDEX idx_documents_collection ON documents(collection_id);

CREATE TABLE document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    version_number INT NOT NULL,
    sha256 VARCHAR(64) NOT NULL,
    storage_bucket VARCHAR(64) NOT NULL,
    storage_key TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    page_count INT,
    detected_primary_language VARCHAR(16),
    is_ocr_applied BOOLEAN NOT NULL DEFAULT FALSE,
    ocr_confidence_score NUMERIC(5,2),
    extractor_version VARCHAR(64) NOT NULL,
    provenance_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_version UNIQUE (document_id, version_number)
);

CREATE INDEX idx_doc_versions_workspace ON document_versions(workspace_id);
CREATE INDEX idx_doc_versions_sha256 ON document_versions(sha256);

-- ============================================================================
-- 3. EXTRACTION, CHUNKS & VECTOR EMBEDDINGS
-- ============================================================================

CREATE TABLE extracted_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    page_number INT NOT NULL,
    raw_text TEXT NOT NULL,
    normalized_text TEXT NOT NULL,
    has_handwriting BOOLEAN NOT NULL DEFAULT FALSE,
    ocr_confidence NUMERIC(5,2),
    layout_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
    image_storage_key TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_version_page UNIQUE (document_version_id, page_number)
);

CREATE TABLE document_chunks (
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
    language_code VARCHAR(16) NOT NULL DEFAULT 'en',
    sha256_hash VARCHAR(64) NOT NULL,
    minhash_signature INT[] NOT NULL,
    tsv_content tsvector GENERATED ALWAYS AS (to_tsvector('english', raw_content)) STORED,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_doc_chunk_ordinal UNIQUE (document_version_id, chunk_ordinal)
);

CREATE INDEX idx_chunks_workspace ON document_chunks(workspace_id);
CREATE INDEX idx_chunks_tsv ON document_chunks USING GIN(tsv_content);
CREATE INDEX idx_chunks_sha256 ON document_chunks(sha256_hash);

CREATE TABLE embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    model_name VARCHAR(64) NOT NULL, -- e.g. 'text-embedding-004'
    dimensions INT NOT NULL DEFAULT 768,
    embedding vector(768) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_chunk_model UNIQUE (chunk_id, model_name)
);

CREATE INDEX idx_embeddings_workspace ON embeddings(workspace_id);
-- HNSW index for sub-15ms approximate nearest neighbor search
CREATE INDEX idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops) WITH (m = 16, ef_construction = 64);

-- ============================================================================
-- 4. DURABLE JOBS, ATTEMPTS & OUTBOX PATTERN
-- ============================================================================

CREATE TABLE processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_type VARCHAR(64) NOT NULL, -- 'document_ingest', 'ocr_processing', 'similarity_compare', 'translation', 'export'
    status VARCHAR(32) NOT NULL DEFAULT 'queued', -- 'queued', 'processing', 'succeeded', 'failed', 'cancelled', 'needs_review'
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
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_workspace_idempotency UNIQUE (workspace_id, idempotency_key)
);

CREATE INDEX idx_jobs_workspace_status ON processing_jobs(workspace_id, status);

CREATE TABLE job_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES processing_jobs(id) ON DELETE CASCADE,
    attempt_number INT NOT NULL,
    worker_id VARCHAR(64) NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    finished_at TIMESTAMPTZ,
    status VARCHAR(32) NOT NULL, -- 'succeeded', 'failed', 'timed_out'
    error_details TEXT,
    duration_ms INT,
    tokens_consumed INT,
    estimated_cost_usd NUMERIC(8,6)
);

CREATE TABLE outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(64) NOT NULL, -- 'job', 'document', 'comparison'
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(64) NOT NULL, -- 'JOB_CREATED', 'JOB_CANCELLED'
    payload JSONB NOT NULL,
    published_to_queue BOOLEAN NOT NULL DEFAULT FALSE,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_outbox_unprocessed ON outbox_events(created_at) WHERE published_to_queue = FALSE;

-- ============================================================================
-- 5. COMPARISONS, MATCHING PASSAGES & EVIDENCE
-- ============================================================================

CREATE TABLE comparisons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    mode VARCHAR(16) NOT NULL, -- '1:1', '1:N', 'N:1', 'M:N'
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE comparison_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_id UUID NOT NULL REFERENCES comparisons(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    target_document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    overall_similarity_score NUMERIC(5,2) NOT NULL,
    verbatim_overlap_score NUMERIC(5,2) NOT NULL,
    paraphrase_score NUMERIC(5,2) NOT NULL,
    citation_score NUMERIC(5,2) NOT NULL,
    algorithm_version VARCHAR(64) NOT NULL,
    execution_time_ms INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_comparison_pair UNIQUE (comparison_id, target_document_version_id, source_document_version_id)
);

CREATE INDEX idx_comparison_runs_workspace ON comparison_runs(workspace_id);

CREATE TABLE matching_passages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_run_id UUID NOT NULL REFERENCES comparison_runs(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    target_chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    source_chunk_id UUID NOT NULL REFERENCES document_chunks(id) ON DELETE CASCADE,
    match_category VARCHAR(32) NOT NULL, -- 'EXACT_OVERLAP', 'NEAR_EXACT', 'SEMANTIC_PARAPHRASE', 'CITATION_QUOTATION', 'OCR_UNCERTAIN'
    target_start_offset INT NOT NULL,
    target_end_offset INT NOT NULL,
    source_start_offset INT NOT NULL,
    source_end_offset INT NOT NULL,
    aligned_target_snippet TEXT NOT NULL,
    aligned_source_snippet TEXT NOT NULL,
    confidence_score NUMERIC(5,2) NOT NULL,
    is_user_verified BOOLEAN NOT NULL DEFAULT FALSE,
    user_verdict VARCHAR(32), -- 'VALID_MATCH', 'FALSE_POSITIVE', 'APPROVED_QUOTE'
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_matching_passages_run ON matching_passages(comparison_run_id);
CREATE INDEX idx_matching_passages_category ON matching_passages(match_category);

CREATE TABLE citations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    matching_passage_id UUID REFERENCES matching_passages(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    citation_text TEXT NOT NULL,
    source_title VARCHAR(255),
    source_url TEXT,
    source_doi VARCHAR(128),
    confidence_level NUMERIC(5,2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE annotations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    matching_passage_id UUID NOT NULL REFERENCES matching_passages(id) ON DELETE CASCADE,
    author_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    label VARCHAR(64) NOT NULL, -- 'Reviewed', 'Disputed', 'Requires Legal Opinion'
    note TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 6. CHAT, TRANSLATIONS, SPREADSHEET ANALYTICS & ARTIFACTS
-- ============================================================================

CREATE TABLE chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    collection_id UUID REFERENCES collections(id) ON DELETE SET NULL,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    sender_role VARCHAR(16) NOT NULL, -- 'user', 'assistant'
    content TEXT NOT NULL,
    referenced_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    tokens_used INT,
    model_version VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE translation_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_language VARCHAR(16) NOT NULL,
    target_language VARCHAR(16) NOT NULL,
    glossary_id UUID,
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    translated_storage_key TEXT,
    created_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE spreadsheet_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    analysis_type VARCHAR(64) NOT NULL, -- 'summary_statistics', 'trend_forecast', 'formula_audit'
    summary_metrics JSONB NOT NULL,
    charts_config JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE generated_artifacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    source_document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    artifact_type VARCHAR(64) NOT NULL, -- 'summary_executive', 'translation_draft', 'excel_report'
    storage_key TEXT NOT NULL,
    mime_type VARCHAR(128) NOT NULL,
    model_provider VARCHAR(64) NOT NULL,
    prompt_template_version VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE exports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    export_type VARCHAR(32) NOT NULL, -- 'pdf_dossier', 'excel_matrix', 'json_evidence'
    status VARCHAR(32) NOT NULL DEFAULT 'processing',
    storage_key TEXT,
    file_size_bytes BIGINT,
    download_expiry_at TIMESTAMPTZ,
    requested_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE document_revisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    applied_by_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    diff_payload JSONB NOT NULL,
    change_summary TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE audit_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    actor_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(64) NOT NULL, -- 'DOCUMENT_UPLOADED', 'COMPARISON_RUN', 'EXPORT_DOWNLOADED', 'MEMBER_INVITED'
    target_type VARCHAR(64) NOT NULL,
    target_id UUID NOT NULL,
    request_id VARCHAR(64) NOT NULL,
    ip_address INET,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_audit_workspace_action ON audit_events(workspace_id, action, created_at DESC);
```
