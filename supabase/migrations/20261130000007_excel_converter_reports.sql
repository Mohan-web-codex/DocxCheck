-- ============================================================================
-- Migration: 007_excel_converter_reports.sql
-- Description: Excel workbook intelligence analyses, deterministic file
--              conversion jobs, and compiled evidence reports with composite
--              workspace indexes, strict RLS policies, and quota alignment.
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- ============================================================================
-- 1. SPREADSHEET ANALYSES (Extends 001 spreadsheet_analyses safely)
-- ============================================================================

CREATE TABLE IF NOT EXISTS spreadsheet_analyses (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id              UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    document_id         UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_id          UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    document_version_id UUID REFERENCES document_versions(id) ON DELETE CASCADE,
    analysis_type       VARCHAR(64) DEFAULT 'full_workbook',
    status              TEXT NOT NULL DEFAULT 'queued',
    sheet_names         TEXT[] DEFAULT '{}',
    row_count           INT,
    security_checks     JSONB DEFAULT '{}'::JSONB,
    deterministic_stats JSONB,
    anomalies           JSONB DEFAULT '[]'::JSONB,
    chart_specs         JSONB DEFAULT '[]'::JSONB,
    ai_explanation      JSONB,
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    completed_at        TIMESTAMPTZ
);

ALTER TABLE spreadsheet_analyses
    ALTER COLUMN document_version_id DROP NOT NULL,
    ALTER COLUMN analysis_type DROP NOT NULL,
    ALTER COLUMN analysis_type SET DEFAULT 'full_workbook';

ALTER TABLE spreadsheet_analyses
    ADD COLUMN IF NOT EXISTS job_id              UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS document_id         UUID REFERENCES documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS version_id          UUID REFERENCES document_versions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS status              TEXT NOT NULL DEFAULT 'queued',
    ADD COLUMN IF NOT EXISTS sheet_names         TEXT[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS row_count           INT,
    ADD COLUMN IF NOT EXISTS security_checks     JSONB DEFAULT '{}'::JSONB,
    ADD COLUMN IF NOT EXISTS deterministic_stats JSONB,
    ADD COLUMN IF NOT EXISTS anomalies           JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS chart_specs         JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS ai_explanation      JSONB,
    ADD COLUMN IF NOT EXISTS completed_at        TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM spreadsheet_analyses WHERE document_id IS NULL) THEN
        ALTER TABLE spreadsheet_analyses ALTER COLUMN document_id SET NOT NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM spreadsheet_analyses WHERE version_id IS NULL) THEN
        ALTER TABLE spreadsheet_analyses ALTER COLUMN version_id SET NOT NULL;
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_spreadsheet_analyses_workspace_created
    ON spreadsheet_analyses (workspace_id, created_at DESC);

ALTER TABLE spreadsheet_analyses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_spreadsheet_analyses" ON spreadsheet_analyses;
CREATE POLICY "tenant_isolation_spreadsheet_analyses"
    ON spreadsheet_analyses
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 2. CONVERSION JOBS (Deterministic File Converter)
-- ============================================================================

CREATE TABLE IF NOT EXISTS conversion_jobs (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id             UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    source_document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    source_version_id  UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_format      TEXT NOT NULL,
    target_format      TEXT NOT NULL,
    options            JSONB DEFAULT '{}'::JSONB,
    status             TEXT NOT NULL DEFAULT 'queued',
    output_storage_key TEXT,
    output_mime_type   TEXT,
    output_size_bytes  BIGINT,
    warnings           JSONB DEFAULT '[]'::JSONB,
    created_at         TIMESTAMPTZ DEFAULT NOW(),
    completed_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_conversion_jobs_workspace_created
    ON conversion_jobs (workspace_id, created_at DESC);

ALTER TABLE conversion_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_conversion_jobs" ON conversion_jobs;
CREATE POLICY "tenant_isolation_conversion_jobs"
    ON conversion_jobs
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 3. EVIDENCE REPORTS (Structured Reports & Insights)
-- ============================================================================

CREATE TABLE IF NOT EXISTS evidence_reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id        UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id              UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    title               TEXT NOT NULL,
    report_type         TEXT CHECK (report_type IN (
                            'comparison',
                            'similarity',
                            'multi_doc_summary',
                            'translation',
                            'citation_extraction',
                            'excel_analysis',
                            'version_diff',
                            'document_extraction'
                        )) NOT NULL,
    source_document_ids UUID[] DEFAULT '{}',
    source_run_ids      UUID[] DEFAULT '{}',
    status              TEXT NOT NULL DEFAULT 'queued',
    report_payload      JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at          TIMESTAMPTZ DEFAULT NOW(),
    completed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_evidence_reports_workspace_created
    ON evidence_reports (workspace_id, created_at DESC);

ALTER TABLE evidence_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_evidence_reports" ON evidence_reports;
CREATE POLICY "tenant_isolation_evidence_reports"
    ON evidence_reports
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 4. QUOTA POLICY ALIGNMENT & GRANTS
-- ============================================================================

ALTER TABLE quota_policies
    ADD COLUMN IF NOT EXISTS daily_excel_limit  INT NOT NULL DEFAULT 2,
    ADD COLUMN IF NOT EXISTS daily_report_limit INT NOT NULL DEFAULT 3;

UPDATE quota_policies
SET daily_conversion_limit = 3,
    daily_excel_limit = 2,
    daily_report_limit = 3,
    updated_at = NOW()
WHERE tier = 'guest';

UPDATE quota_policies
SET daily_conversion_limit = 50,
    daily_excel_limit = 30,
    daily_report_limit = 50,
    updated_at = NOW()
WHERE tier = 'registered_free';

GRANT ALL ON spreadsheet_analyses TO service_role;
GRANT ALL ON conversion_jobs TO service_role;
GRANT ALL ON evidence_reports TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON spreadsheet_analyses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON conversion_jobs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON evidence_reports TO authenticated;
