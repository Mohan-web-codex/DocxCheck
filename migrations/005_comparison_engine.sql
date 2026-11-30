-- ============================================================================
-- Migration: 005_comparison_engine.sql
-- Description: Hybrid Document Similarity & Comparison Engine schema —
--              creates comparison_runs & comparison_matches with strict RLS
--              tenant isolation, performance indexes, and registered quota update.
-- Database: Supabase PostgreSQL 16+ with pgvector
-- ============================================================================

-- ============================================================================
-- 1. COMPARISON RUNS
-- ============================================================================

CREATE TABLE IF NOT EXISTS comparison_runs (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id            UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    job_id                  UUID REFERENCES processing_jobs(id) ON DELETE SET NULL,
    mode                    TEXT CHECK (mode IN (
                                'one_to_one',
                                'one_to_many',
                                'many_to_one',
                                'many_to_many',
                                'version_diff',
                                'cross_language'
                            )) NOT NULL,
    source_version_ids      UUID[] NOT NULL,
    target_version_ids      UUID[] NOT NULL,
    status                  TEXT NOT NULL DEFAULT 'queued',
    algorithm_version       TEXT NOT NULL,
    embedding_model_version TEXT,
    settings                JSONB DEFAULT '{}'::JSONB,
    summary                 JSONB,
    structural_diff         JSONB,
    contradictions          JSONB DEFAULT '[]'::JSONB,
    created_at              TIMESTAMPTZ DEFAULT NOW(),
    completed_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_comparison_runs_workspace_created
    ON comparison_runs (workspace_id, created_at DESC);

ALTER TABLE comparison_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_comparison_runs" ON comparison_runs;
CREATE POLICY "tenant_isolation_comparison_runs"
    ON comparison_runs
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 2. COMPARISON MATCHES (Passage-Level Evidence with Citations)
-- ============================================================================

CREATE TABLE IF NOT EXISTS comparison_matches (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id             UUID NOT NULL REFERENCES comparison_runs(id) ON DELETE CASCADE,
    workspace_id       UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    source_document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    source_version_id  UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_page        INT,
    source_section     TEXT,
    source_excerpt     TEXT NOT NULL,
    target_document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    target_version_id  UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    target_page        INT,
    target_section     TEXT,
    target_excerpt     TEXT NOT NULL,
    match_type         TEXT CHECK (match_type IN ('exact', 'near_exact', 'semantic', 'modified')) NOT NULL,
    exact_score        NUMERIC(5, 4),
    semantic_score     NUMERIC(5, 4),
    confidence         NUMERIC(5, 4),
    explanation        TEXT,
    created_at         TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comparison_matches_run_type_score
    ON comparison_matches (run_id, match_type, exact_score DESC);

CREATE INDEX IF NOT EXISTS idx_comparison_matches_workspace
    ON comparison_matches (workspace_id);

ALTER TABLE comparison_matches ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_comparison_matches" ON comparison_matches;
CREATE POLICY "tenant_isolation_comparison_matches"
    ON comparison_matches
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 3. QUOTA POLICY ALIGNMENT (Registered Tier Comparison Budget)
-- ============================================================================

UPDATE quota_policies
SET daily_comparison_limit = 25,
    updated_at = NOW()
WHERE tier = 'registered_free';

-- ============================================================================
-- 4. ROLE GRANTS
-- ============================================================================

GRANT ALL ON comparison_runs TO service_role;
GRANT ALL ON comparison_matches TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON comparison_runs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON comparison_matches TO authenticated;
