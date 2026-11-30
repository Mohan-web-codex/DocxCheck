-- ============================================================================
-- Migration: 003_quota_and_queue_functions.sql
-- Description: Concurrency-safe atomic quota checking and PostgreSQL queue leasing
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

-- ============================================================================
-- 1. ATOMIC QUOTA CHECK AND INCREMENT
-- ============================================================================

CREATE OR REPLACE FUNCTION check_and_increment_quota(
    p_user_id UUID,
    p_metric_name VARCHAR(64),
    p_increment INT,
    p_limit INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_today DATE := CURRENT_DATE;
    v_current_count INT := 0;
    v_allowed BOOLEAN := FALSE;
BEGIN
    -- Upsert the counter row atomically
    INSERT INTO usage_counters (user_id, metric_name, window_date, current_count)
    VALUES (p_user_id, p_metric_name, v_today, 0)
    ON CONFLICT (user_id, metric_name, window_date) DO NOTHING;

    -- Lock and increment only if under limit
    UPDATE usage_counters
    SET current_count = current_count + p_increment
    WHERE user_id = p_user_id
      AND metric_name = p_metric_name
      AND window_date = v_today
      AND (current_count + p_increment) <= p_limit
    RETURNING current_count INTO v_current_count;

    IF FOUND THEN
        v_allowed := TRUE;
    ELSE
        SELECT current_count INTO v_current_count
        FROM usage_counters
        WHERE user_id = p_user_id
          AND metric_name = p_metric_name
          AND window_date = v_today;
        v_allowed := FALSE;
    END IF;

    RETURN jsonb_build_object(
        'allowed', v_allowed,
        'current_count', COALESCE(v_current_count, 0),
        'limit', p_limit,
        'metric', p_metric_name,
        'reset_at', (CURRENT_DATE + 1)::timestamptz
    );
END;
$$;

-- ============================================================================
-- 2. TRANSACTIONAL JOB CLAIMING (SKIP LOCKED QUEUE)
-- ============================================================================

CREATE OR REPLACE FUNCTION claim_next_job(
    p_worker_id VARCHAR(64),
    p_lease_seconds INT DEFAULT 60
)
RETURNS TABLE (
    job_id UUID,
    job_type VARCHAR(64),
    workspace_id UUID,
    payload JSONB,
    attempt_count INT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    WITH candidate_job AS (
        SELECT id
        FROM processing_jobs
        WHERE (status = 'queued')
           OR (status = 'leased' AND leased_until < CURRENT_TIMESTAMP)
        ORDER BY created_at ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
    )
    UPDATE processing_jobs j
    SET status = 'leased',
        worker_id = p_worker_id,
        leased_until = CURRENT_TIMESTAMP + (p_lease_seconds || ' seconds')::interval,
        last_heartbeat_at = CURRENT_TIMESTAMP,
        attempt_count = j.attempt_count + 1,
        updated_at = CURRENT_TIMESTAMP
    FROM candidate_job
    WHERE j.id = candidate_job.id
    RETURNING j.id, j.job_type, j.workspace_id, j.payload, j.attempt_count;
END;
$$;

-- Heartbeat function to renew lease during execution
CREATE OR REPLACE FUNCTION heartbeat_job(
    p_job_id UUID,
    p_worker_id VARCHAR(64),
    p_extend_seconds INT DEFAULT 60
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE processing_jobs
    SET leased_until = CURRENT_TIMESTAMP + (p_extend_seconds || ' seconds')::interval,
        last_heartbeat_at = CURRENT_TIMESTAMP,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_job_id AND worker_id = p_worker_id AND status = 'leased';

    RETURN FOUND;
END;
$$;

-- Finalize job status
CREATE OR REPLACE FUNCTION complete_job(
    p_job_id UUID,
    p_status VARCHAR(32), -- 'succeeded' or 'failed'
    p_result_metadata JSONB DEFAULT '{}'::jsonb,
    p_error_code VARCHAR(64) DEFAULT NULL,
    p_error_message TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE processing_jobs
    SET status = p_status,
        result_metadata = p_result_metadata,
        error_code = p_error_code,
        error_message = p_error_message,
        leased_until = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = p_job_id;
END;
$$;

-- ============================================================================
-- 3. EPHEMERAL GUEST RETENTION CLEANUP
-- ============================================================================

CREATE OR REPLACE FUNCTION purge_expired_guest_workspaces()
RETURNS TABLE (
    purged_workspace_id UUID,
    purged_owner_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    WITH expired_workspaces AS (
        DELETE FROM workspaces
        WHERE is_guest_workspace = TRUE
          AND expires_at < CURRENT_TIMESTAMP
          AND is_legal_hold = FALSE
        RETURNING id, owner_user_id
    )
    SELECT id, owner_user_id FROM expired_workspaces;
END;
$$;

-- Grant execution permissions on queue and quota functions
GRANT EXECUTE ON FUNCTION check_and_increment_quota(UUID, VARCHAR, INT, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION claim_next_job(VARCHAR, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION heartbeat_job(UUID, VARCHAR, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION complete_job(UUID, VARCHAR, JSONB, VARCHAR, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION purge_expired_guest_workspaces() TO authenticated, service_role;
