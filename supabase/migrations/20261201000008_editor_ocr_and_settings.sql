-- ============================================================================
-- Migration: 008_editor_ocr_and_settings.sql
-- Description: Online Editor derived revisions (immutable original v1),
--              workspace settings & Auto-OCR preferences, and page-level
--              OCR confidence/low-confidence span tracking with strict RLS.
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- ============================================================================
-- 1. EDITOR REVISIONS (Derived edits keeping original v1 immutable)
-- ============================================================================

CREATE TABLE IF NOT EXISTS editor_revisions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id      UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_id       UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    base_version_id   UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    revision_number   INT NOT NULL,
    title             TEXT NOT NULL,
    content_html      TEXT NOT NULL,
    content_text      TEXT NOT NULL,
    ai_change_summary TEXT,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_editor_doc_revision UNIQUE (document_id, revision_number)
);

CREATE INDEX IF NOT EXISTS idx_editor_revisions_workspace_doc
    ON editor_revisions (workspace_id, document_id, revision_number DESC);

ALTER TABLE editor_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_editor_revisions" ON editor_revisions;
CREATE POLICY "tenant_isolation_editor_revisions"
    ON editor_revisions
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 2. WORKSPACE SETTINGS (Language, Auto-OCR, Privacy, Accessibility)
-- ============================================================================

CREATE TABLE IF NOT EXISTS workspace_settings (
    workspace_id                 UUID PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
    ui_language                  TEXT NOT NULL DEFAULT 'en',
    default_ai_language          TEXT NOT NULL DEFAULT 'en',
    default_translation_language TEXT NOT NULL DEFAULT 'ta',
    auto_ocr_enabled             BOOLEAN NOT NULL DEFAULT TRUE,
    ocr_languages                TEXT[] NOT NULL DEFAULT '{eng,tam}',
    flag_low_confidence_ocr      BOOLEAN NOT NULL DEFAULT TRUE,
    ai_privacy_mode              TEXT NOT NULL CHECK (ai_privacy_mode IN ('cloud_failover', 'local_only')) DEFAULT 'cloud_failover',
    reduced_motion               BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at                   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE workspace_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_workspace_settings" ON workspace_settings;
CREATE POLICY "tenant_isolation_workspace_settings"
    ON workspace_settings
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 3. EXTEND DOCUMENT_PAGES FOR AUTO-OCR METADATA
-- ============================================================================

ALTER TABLE document_pages
    ADD COLUMN IF NOT EXISTS ocr_applied BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(5,2),
    ADD COLUMN IF NOT EXISTS ocr_low_confidence_spans JSONB NOT NULL DEFAULT '[]'::JSONB;
