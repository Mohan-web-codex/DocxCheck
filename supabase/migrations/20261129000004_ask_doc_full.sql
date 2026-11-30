-- ============================================================================
-- Migration: 004_ask_doc_full.sql
-- Description: Ask Doc schema alignment & intelligence runs - extends
--              document_chunks, chat_sessions, chat_messages and creates
--              document_intelligence_runs with strict RLS tenant isolation.
-- Database: Supabase PostgreSQL 16+ with pgvector & pg_trgm
-- ============================================================================

-- Ensure pgvector extension exists
CREATE EXTENSION IF NOT EXISTS "vector";

-- ============================================================================
-- 1. DOCUMENT CHUNKS (Structure-Aware with vector(384) Embeddings)
-- ============================================================================

ALTER TABLE document_chunks
    ADD COLUMN IF NOT EXISTS document_id     UUID REFERENCES documents(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS version_id      UUID REFERENCES document_versions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS section_heading TEXT,
    ADD COLUMN IF NOT EXISTS chunk_index     INT,
    ADD COLUMN IF NOT EXISTS content         TEXT,
    ADD COLUMN IF NOT EXISTS content_hash    TEXT,
    ADD COLUMN IF NOT EXISTS embedding       vector(384),
    ADD COLUMN IF NOT EXISTS model_version   TEXT;

-- Make legacy 001 columns optional when new Ask Doc columns are inserted
ALTER TABLE document_chunks
    ALTER COLUMN document_version_id DROP NOT NULL,
    ALTER COLUMN chunk_ordinal DROP NOT NULL,
    ALTER COLUMN start_char_offset DROP NOT NULL,
    ALTER COLUMN end_char_offset DROP NOT NULL,
    ALTER COLUMN raw_content DROP NOT NULL,
    ALTER COLUMN normalized_content DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chunks_workspace_doc_version
    ON document_chunks (workspace_id, document_id, version_id);

CREATE INDEX IF NOT EXISTS idx_chunks_embedding_hnsw
    ON document_chunks USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_chunks_content_hash
    ON document_chunks (content_hash);

ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace members can view chunks" ON document_chunks;
DROP POLICY IF EXISTS "tenant_isolation_document_chunks" ON document_chunks;
CREATE POLICY "tenant_isolation_document_chunks"
    ON document_chunks
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 2. CHAT SESSIONS
-- ============================================================================

ALTER TABLE chat_sessions
    ADD COLUMN IF NOT EXISTS document_scope_ids UUID[] DEFAULT '{}',
    ADD COLUMN IF NOT EXISTS response_language  TEXT DEFAULT 'en',
    ADD COLUMN IF NOT EXISTS updated_at         TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE chat_sessions
    ALTER COLUMN user_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_sessions_workspace
    ON chat_sessions (workspace_id, created_at DESC);

ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own chat sessions" ON chat_sessions;
DROP POLICY IF EXISTS "Users can create chat sessions" ON chat_sessions;
DROP POLICY IF EXISTS "tenant_isolation_chat_sessions" ON chat_sessions;
CREATE POLICY "tenant_isolation_chat_sessions"
    ON chat_sessions
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 3. CHAT MESSAGES
-- ============================================================================

ALTER TABLE chat_messages
    ADD COLUMN IF NOT EXISTS session_id          UUID REFERENCES chat_sessions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS workspace_id        UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS structured_payload  JSONB,
    ADD COLUMN IF NOT EXISTS citations           JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS follow_up_questions JSONB DEFAULT '[]'::JSONB,
    ADD COLUMN IF NOT EXISTS grounded            BOOLEAN DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS model_provider      TEXT,
    ADD COLUMN IF NOT EXISTS model_id            TEXT,
    ADD COLUMN IF NOT EXISTS prompt_version      TEXT,
    ADD COLUMN IF NOT EXISTS latency_ms          INT;

ALTER TABLE chat_messages
    ALTER COLUMN chat_session_id DROP NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_chat_messages_role' AND conrelid = 'chat_messages'::regclass
    ) THEN
        ALTER TABLE chat_messages
            ADD CONSTRAINT chk_chat_messages_role CHECK (role IN ('user', 'assistant'));
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_chat_messages_session
    ON chat_messages (session_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_workspace
    ON chat_messages (workspace_id);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view chat messages" ON chat_messages;
DROP POLICY IF EXISTS "tenant_isolation_chat_messages" ON chat_messages;
CREATE POLICY "tenant_isolation_chat_messages"
    ON chat_messages
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 4. DOCUMENT INTELLIGENCE RUNS (Source Trace & AI Signals)
-- ============================================================================

CREATE TABLE IF NOT EXISTS document_intelligence_runs (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id   UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_id    UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_id     UUID REFERENCES document_versions(id) ON DELETE CASCADE,
    run_type       TEXT CHECK (run_type IN ('source_trace', 'ai_signals')) NOT NULL,
    status         TEXT NOT NULL DEFAULT 'running',
    model_version  TEXT,
    result         JSONB NOT NULL DEFAULT '{}'::JSONB,
    created_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_intel_runs_workspace_doc
    ON document_intelligence_runs (workspace_id, document_id);

ALTER TABLE document_intelligence_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_isolation_intelligence_runs" ON document_intelligence_runs;
CREATE POLICY "tenant_isolation_intelligence_runs"
    ON document_intelligence_runs
    FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id))
    WITH CHECK (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 5. QUOTA POLICY ALIGNMENT & ATOMIC DECREMENT HELPER
-- ============================================================================

UPDATE quota_policies
SET daily_chat_limit = 100, updated_at = NOW()
WHERE tier = 'registered_free';

-- Release reserved quota counter cleanly if upstream provider fails with 502
CREATE OR REPLACE FUNCTION release_quota_increment(
    p_user_id UUID,
    p_metric_name VARCHAR(64),
    p_decrement INT DEFAULT 1
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE usage_counters
    SET current_count = GREATEST(0, current_count - p_decrement)
    WHERE user_id = p_user_id
      AND metric_name = p_metric_name
      AND window_date = CURRENT_DATE;
END;
$$;

-- ============================================================================
-- 6. ROLE GRANTS
-- ============================================================================

GRANT ALL ON document_chunks TO service_role;
GRANT ALL ON chat_sessions TO service_role;
GRANT ALL ON chat_messages TO service_role;
GRANT ALL ON document_intelligence_runs TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON document_chunks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON document_intelligence_runs TO authenticated;

GRANT EXECUTE ON FUNCTION release_quota_increment(UUID, VARCHAR, INT) TO authenticated, service_role;
