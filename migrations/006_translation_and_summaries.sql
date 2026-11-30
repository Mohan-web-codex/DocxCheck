-- ============================================================================
-- Migration: 006_translation_and_summaries.sql
-- Description: Structure-preserving translation jobs & aligned segments, plus
--              multi-document summarization runs with strict RLS tenant isolation
--              and guest/registered quota limits alignment.
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- ============================================================================
-- 1. TRANSLATION JOBS (Extends 001 translation_jobs safely)
-- ============================================================================

ALTER TABLE translation_jobs
    ALTER COLUMN document_version_id DROP NOT NULL,
    ALTER COLUMN target_language TYPE TEXT;

ALTER TABLE translation_jobs
    ADD COLUMN IF NOT EXISTS job_id          UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS document_id     UUID REFERENCES documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS version_id      UUID REFERENCES document_versions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS source_language TEXT NOT NULL DEFAULT 'auto',
    ADD COLUMN IF NOT EXISTS scope           TEXT DEFAULT 'full',
    ADD COLUMN IF NOT EXISTS scope_spec      JSONB DEFAULT '{}'::JSONB,
    ADD COLUMN IF NOT EXISTS glossary        JSONB DEFAULT '{}'::JSONB,
    ADD COLUMN IF NOT EXISTS status          TEXT NOT NULL DEFAULT 'queued',
    ADD COLUMN IF NOT EXISTS model_provider  TEXT,
    ADD COLUMN IF NOT EXISTS model_version   TEXT,
    ADD COLUMN IF NOT EXISTS quality_summary JSONB,
    ADD COLUMN IF NOT EXISTS completed_at    TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_translation_jobs_scope' AND conrelid = 'translation_jobs'::regclass
    ) THEN
        ALTER TABLE translation_jobs
            ADD CONSTRAINT chk_translation_jobs_scope CHECK (scope IN ('full', 'pages', 'section'));
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_translation_jobs_workspace_created
    ON translation_jobs (workspace_id, created_at DESC);

ALTER TABLE translation_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_translation_jobs" ON translation_jobs;
CREATE POLICY "tenant_isolation_translation_jobs"
    ON translation_jobs
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 2. TRANSLATION SEGMENTS (Structure-Preserving Aligned Rows)
-- ============================================================================

CREATE TABLE IF NOT EXISTS translation_segments (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    translation_job_id UUID NOT NULL REFERENCES translation_jobs(id) ON DELETE CASCADE,
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    segment_index      INT NOT NULL,
    page_number        INT,
    section_heading    TEXT,
    segment_type       TEXT CHECK (segment_type IN ('heading', 'paragraph', 'table_row', 'list_item')) DEFAULT 'paragraph',
    source_text        TEXT NOT NULL,
    translated_text    TEXT NOT NULL,
    confidence         NUMERIC(4, 3),
    flags              JSONB DEFAULT '[]'::JSONB,
    reviewed           BOOLEAN DEFAULT FALSE,
    updated_at         TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_translation_segments_job_idx
    ON translation_segments (translation_job_id, segment_index);

CREATE INDEX IF NOT EXISTS idx_translation_segments_workspace
    ON translation_segments (workspace_id);

ALTER TABLE translation_segments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_translation_segments" ON translation_segments;
CREATE POLICY "tenant_isolation_translation_segments"
    ON translation_segments
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 3. SUMMARY RUNS (Single & Multi-Document Structured Synthesis)
-- ============================================================================

CREATE TABLE IF NOT EXISTS summary_runs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id    UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id          UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    document_ids    UUID[] NOT NULL,
    version_ids     UUID[] NOT NULL,
    style           TEXT CHECK (style IN ('executive', 'detailed', 'action_items', 'multi_doc_synthesis')) NOT NULL,
    length_preset   TEXT CHECK (length_preset IN ('concise', 'balanced', 'comprehensive')) DEFAULT 'balanced',
    output_language TEXT DEFAULT 'en',
    status          TEXT NOT NULL DEFAULT 'queued',
    model_provider  TEXT,
    model_version   TEXT,
    summary_payload JSONB,
    citations       JSONB DEFAULT '[]'::JSONB,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_summary_runs_workspace_created
    ON summary_runs (workspace_id, created_at DESC);

ALTER TABLE summary_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_summary_runs" ON summary_runs;
CREATE POLICY "tenant_isolation_summary_runs"
    ON summary_runs
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 4. QUOTA POLICY ALIGNMENT & GRANTS
-- ============================================================================

UPDATE quota_policies
SET daily_translation_limit = 1,
    daily_summary_limit = 2,
    updated_at = NOW()
WHERE tier = 'guest';

UPDATE quota_policies
SET daily_translation_limit = 20,
    daily_summary_limit = 30,
    updated_at = NOW()
WHERE tier = 'registered_free';

GRANT ALL ON translation_jobs TO service_role;
GRANT ALL ON translation_segments TO service_role;
GRANT ALL ON summary_runs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON translation_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON translation_segments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON summary_runs TO authenticated;
