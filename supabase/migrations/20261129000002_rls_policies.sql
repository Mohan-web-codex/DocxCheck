-- ============================================================================
-- Migration: 002_rls_policies.sql
-- Description: Complete Row-Level Security (RLS) policies for hybrid guest + account access
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- 1. Enable RLS on every user-data table
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE guest_session_signals ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE upload_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE comparisons ENABLE ROW LEVEL SECURITY;
ALTER TABLE comparison_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE comparison_annotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE citations ENABLE ROW LEVEL SECURITY;
ALTER TABLE translation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE spreadsheet_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE generated_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

-- Helper check function: Check if current auth.uid() has access to a given workspace
CREATE OR REPLACE FUNCTION user_has_workspace_access(p_workspace_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM workspaces WHERE id = p_workspace_id AND owner_user_id = auth.uid()
        UNION
        SELECT 1 FROM workspace_members WHERE workspace_id = p_workspace_id AND user_id = auth.uid()
    );
$$;

-- ============================================================================
-- 2. POLICIES: PROFILES & ENTITLEMENTS
-- ============================================================================

CREATE POLICY "Users can read own profile"
    ON profiles FOR SELECT
    TO authenticated
    USING (id = auth.uid());

CREATE POLICY "Users can update own profile"
    ON profiles FOR UPDATE
    TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

CREATE POLICY "Users can view own entitlements"
    ON account_entitlements FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

-- ============================================================================
-- 3. POLICIES: WORKSPACES & MEMBERS
-- ============================================================================

CREATE POLICY "Users can view own workspaces"
    ON workspaces FOR SELECT
    TO authenticated
    USING (owner_user_id = auth.uid() OR id IN (
        SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
    ));

CREATE POLICY "Users can create workspaces"
    ON workspaces FOR INSERT
    TO authenticated
    WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "Workspace owners can update workspaces"
    ON workspaces FOR UPDATE
    TO authenticated
    USING (owner_user_id = auth.uid())
    WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY "Workspace owners can delete workspaces"
    ON workspaces FOR DELETE
    TO authenticated
    USING (owner_user_id = auth.uid());

-- ============================================================================
-- 4. POLICIES: DOCUMENTS, VERSIONS & CHUNKS
-- ============================================================================

CREATE POLICY "Workspace members can view documents"
    ON documents FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Workspace members can insert documents"
    ON documents FOR INSERT
    TO authenticated
    WITH CHECK (user_has_workspace_access(workspace_id) AND owner_user_id = auth.uid());

CREATE POLICY "Document owners can update documents"
    ON documents FOR UPDATE
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Document owners can delete documents"
    ON documents FOR DELETE
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Workspace members can view versions"
    ON document_versions FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Workspace members can view pages"
    ON document_pages FOR SELECT
    TO authenticated
    USING (document_version_id IN (
        SELECT id FROM document_versions WHERE user_has_workspace_access(workspace_id)
    ));

CREATE POLICY "Workspace members can view chunks"
    ON document_chunks FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Workspace members can view embeddings"
    ON document_embeddings FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 5. POLICIES: PROCESSING JOBS
-- ============================================================================

CREATE POLICY "Users can view own workspace jobs"
    ON processing_jobs FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Users can create jobs in own workspace"
    ON processing_jobs FOR INSERT
    TO authenticated
    WITH CHECK (user_has_workspace_access(workspace_id) AND created_by_user_id = auth.uid());

CREATE POLICY "Users can cancel own jobs"
    ON processing_jobs FOR UPDATE
    TO authenticated
    USING (user_has_workspace_access(workspace_id) AND created_by_user_id = auth.uid());

CREATE POLICY "Users can view job events"
    ON job_events FOR SELECT
    TO authenticated
    USING (job_id IN (
        SELECT id FROM processing_jobs WHERE user_has_workspace_access(workspace_id)
    ));

-- ============================================================================
-- 6. POLICIES: COMPARISONS & EVIDENCE
-- ============================================================================

CREATE POLICY "Users can view comparisons in workspace"
    ON comparisons FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Users can create comparisons in workspace"
    ON comparisons FOR INSERT
    TO authenticated
    WITH CHECK (user_has_workspace_access(workspace_id) AND created_by_user_id = auth.uid());

CREATE POLICY "Users can view comparison pairs"
    ON comparison_pairs FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Users can view match evidence"
    ON match_evidence FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Users can manage annotations"
    ON comparison_annotations FOR ALL
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 7. POLICIES: CHAT & ARTIFACTS
-- ============================================================================

CREATE POLICY "Users can view own chat sessions"
    ON chat_sessions FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

CREATE POLICY "Users can create chat sessions"
    ON chat_sessions FOR INSERT
    TO authenticated
    WITH CHECK (user_has_workspace_access(workspace_id) AND user_id = auth.uid());

CREATE POLICY "Users can view chat messages"
    ON chat_messages FOR SELECT
    TO authenticated
    USING (chat_session_id IN (
        SELECT id FROM chat_sessions WHERE user_has_workspace_access(workspace_id)
    ));

CREATE POLICY "Users can view generated artifacts"
    ON generated_artifacts FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));

-- ============================================================================
-- 8. POLICIES: USAGE & AUDIT
-- ============================================================================

CREATE POLICY "Users can view own usage counters"
    ON usage_counters FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY "Users can view workspace audit events"
    ON audit_events FOR SELECT
    TO authenticated
    USING (user_has_workspace_access(workspace_id));
