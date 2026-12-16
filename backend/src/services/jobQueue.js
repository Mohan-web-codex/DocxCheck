/**
 * DocxCheck - PostgreSQL-Backed Durable Job Queue
 * Implements transactional job claiming (FOR UPDATE SKIP LOCKED), worker leasing,
 * heartbeats, retries with exponential backoff, and cooperative cancellation.
 * Supports both PostgreSQL pool mode (via DATABASE_URL) and in-memory simulation.
 */

const crypto = require('crypto');
const { getPool, closePool, isLiveDbEnabled, clampLimit } = require('../db/pool');

class JobQueue {
  constructor(options = {}) {
    this.defaultLeaseSeconds = options.defaultLeaseSeconds || 60;
    this.maxAttempts = options.maxAttempts || 3;
    this.inMemoryOnly = Boolean(options.inMemoryOnly);
    this.jobs = new Map(); // in-memory fallback: jobId -> jobRecord
    this._onEnqueue = null;
  }

  setOnEnqueue(callback) {
    this._onEnqueue = typeof callback === 'function' ? callback : null;
  }

  notifyEnqueue() {
    if (this._onEnqueue) {
      try {
        this._onEnqueue();
      } catch {
        // non-fatal wake-up error
      }
    }
  }

  get pool() {
    if (this.inMemoryOnly || !isLiveDbEnabled()) return null;
    try {
      return getPool();
    } catch (err) {
      console.warn('[JobQueue] PostgreSQL pool lookup failed, using in-memory queue:', err.message);
      return null;
    }
  }

  /**
   * Enqueues a new background processing job with an idempotency key.
   */
  async enqueue(workspaceId, jobType, payload, options = {}) {
    const idempotencyKey = options.idempotencyKey || `job_${crypto.randomUUID()}`;
    const maxAttempts = options.maxAttempts || this.maxAttempts;

    if (this.pool) {
      const jobId = crypto.randomUUID();
      try {
        let userId = options.userId || payload.userId || payload.created_by_user_id;
        if (!userId) {
          const ownerRes = await this.pool.query('SELECT owner_user_id FROM workspaces WHERE id = $1;', [workspaceId]);
          userId = ownerRes.rows[0]?.owner_user_id;
        }

        const query = `
          INSERT INTO processing_jobs (
            id, workspace_id, job_type, idempotency_key, payload, max_attempts, status, current_stage, created_by_user_id
          )
          VALUES ($1, $2, $3, $4, $5, $6, 'queued', 'queued', $7)
          ON CONFLICT (workspace_id, idempotency_key)
          DO UPDATE SET updated_at = CURRENT_TIMESTAMP
          RETURNING id, workspace_id, job_type, idempotency_key, payload, status, attempt_count, max_attempts;
        `;
        const res = await this.pool.query(query, [
          jobId,
          workspaceId,
          jobType,
          idempotencyKey,
          JSON.stringify(payload),
          maxAttempts,
          userId,
        ]);
        const isDuplicate = res.rows[0].id !== jobId;
        if (!isDuplicate) {
          this.notifyEnqueue();
        }
        return { job: this._normalizeJob(res.rows[0]), isDuplicate };
      } catch (dbErr) {
        console.error('[JobQueue] DB enqueue error, falling back to memory:', dbErr.message);
      }
    }

    // In-memory fallback
    for (const job of this.jobs.values()) {
      if (job.workspaceId === workspaceId && job.idempotencyKey === idempotencyKey) {
        return { job: this._normalizeJob(job), isDuplicate: true };
      }
    }

    const jobId = crypto.randomUUID();
    const now = new Date();

    const job = {
      id: jobId,
      workspaceId,
      jobType,
      status: 'queued',
      currentStage: 'queued',
      idempotencyKey,
      payload,
      attemptCount: 0,
      maxAttempts,
      totalUnits: options.totalUnits || null,
      completedUnits: 0,
      workerId: null,
      leasedUntil: null,
      lastHeartbeatAt: null,
      errorCode: null,
      errorMessage: null,
      resultMetadata: {},
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };

    this.jobs.set(jobId, job);
    this.notifyEnqueue();
    return { job: this._normalizeJob(job), isDuplicate: false };
  }

  /**
   * Claims the next available or expired leased job (equivalent to FOR UPDATE SKIP LOCKED).
   */
  async claimNextJob(workerId, leaseSeconds = this.defaultLeaseSeconds) {
    if (this.pool) {
      const query = 'SELECT job_id, job_type, workspace_id, payload, attempt_count FROM claim_next_job($1, $2);';
      try {
        const res = await this.pool.query(query, [workerId, leaseSeconds]);
        if (res.rows.length > 0) {
          const row = res.rows[0];
          return this._normalizeJob({
            id: row.job_id,
            job_type: row.job_type,
            workspace_id: row.workspace_id,
            payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
            attempt_count: row.attempt_count,
            worker_id: workerId,
            status: 'leased',
          });
        }
        return null;
      } catch (dbErr) {
        console.error('[JobQueue] DB claimNextJob error, falling back to memory:', dbErr.message);
      }
    }

    // In-memory fallback
    const now = new Date();
    for (const job of this.jobs.values()) {
      const isQueued = job.status === 'queued';
      const isLeaseExpired = job.status === 'leased' && job.leasedUntil && new Date(job.leasedUntil) < now;

      if ((isQueued || isLeaseExpired) && job.attemptCount < job.maxAttempts) {
        job.status = 'leased';
        job.workerId = workerId;
        job.attemptCount += 1;
        job.leasedUntil = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
        job.lastHeartbeatAt = now.toISOString();
        job.updatedAt = now.toISOString();

        return this._normalizeJob(job);
      }
    }

    return null;
  }

  /**
   * Renews the active lease during long-running processing.
   */
  async heartbeat(jobId, workerId, extendSeconds = this.defaultLeaseSeconds) {
    if (this.pool) {
      try {
        const res = await this.pool.query('SELECT heartbeat_job($1, $2, $3) as renewed;', [
          jobId,
          workerId,
          extendSeconds,
        ]);
        return res.rows[0]?.renewed ?? false;
      } catch (dbErr) {
        console.error('[JobQueue] DB heartbeat error:', dbErr.message);
      }
    }

    const job = this.jobs.get(jobId);
    if (!job || job.workerId !== workerId || job.status !== 'leased') {
      return false;
    }

    const now = new Date();
    job.leasedUntil = new Date(now.getTime() + extendSeconds * 1000).toISOString();
    job.lastHeartbeatAt = now.toISOString();
    job.updatedAt = now.toISOString();
    return true;
  }

  /**
   * Cooperatively cancels a job.
   */
  async cancel(jobId, reason = 'User requested cancellation') {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId);
    if (this.pool && isUuid) {
      try {
        const res = await this.pool.query(
          `UPDATE processing_jobs
           SET status = 'cancelled', error_message = $2, leased_until = NULL, updated_at = CURRENT_TIMESTAMP
           WHERE id = $1 AND status NOT IN ('succeeded', 'failed')
           RETURNING *;`,
          [jobId, reason]
        );
        if (res.rows.length === 0) {
          return { success: false, message: 'Job not found or already in terminal state.' };
        }
        return { success: true, job: this._normalizeJob(res.rows[0]) };
      } catch (dbErr) {
        console.error('[JobQueue] DB cancel error:', dbErr.message);
      }
    }

    const job = this.jobs.get(jobId);
    if (!job) return null;

    if (job.status === 'succeeded' || job.status === 'failed') {
      return { success: false, message: `Cannot cancel a ${job.status} job.` };
    }

    job.status = 'cancelled';
    job.errorMessage = reason;
    job.leasedUntil = null;
    job.updatedAt = new Date().toISOString();

    return { success: true, job: this._normalizeJob(job) };
  }

  /**
   * Marks a job as completed.
   */
  async complete(jobId, workerId, resultMetadata = {}) {
    if (this.pool) {
      try {
        await this.pool.query('SELECT complete_job($1, $2, $3, NULL, NULL);', [
          jobId,
          'succeeded',
          JSON.stringify(resultMetadata),
        ]);
        return { id: jobId, status: 'succeeded', resultMetadata };
      } catch (dbErr) {
        console.error('[JobQueue] DB complete error:', dbErr.message);
      }
    }

    const job = this.jobs.get(jobId);
    if (!job || job.workerId !== workerId) {
      throw new Error(`Cannot complete job ${jobId}: worker mismatch or job not found.`);
    }

    job.status = 'succeeded';
    job.currentStage = 'completed';
    job.leasedUntil = null;
    job.resultMetadata = resultMetadata;
    job.updatedAt = new Date().toISOString();

    return this._normalizeJob(job);
  }

  /**
   * Records a job failure, triggering backoff retry or entering failed/dead-letter state.
   */
  async fail(jobId, workerId, errorCode, errorMessage, isRetryable = true) {
    if (this.pool) {
      try {
        await this.pool.query('SELECT complete_job($1, $2, $3, $4, $5);', [
          jobId,
          isRetryable ? 'queued' : 'failed',
          '{}',
          errorCode,
          errorMessage,
        ]);
        return { id: jobId, status: isRetryable ? 'queued' : 'failed', errorCode, errorMessage };
      } catch (dbErr) {
        console.error('[JobQueue] DB fail error:', dbErr.message);
      }
    }

    const job = this.jobs.get(jobId);
    if (!job) return null;

    job.errorCode = errorCode;
    job.errorMessage = errorMessage;
    job.leasedUntil = null;
    job.updatedAt = new Date().toISOString();

    if (isRetryable && job.attemptCount < job.maxAttempts) {
      job.status = 'queued';
    } else {
      job.status = 'failed';
    }

    return this._normalizeJob(job);
  }

  /**
   * Purges expired guest workspaces older than 24h retention period.
   */
  async purgeExpiredGuestWorkspaces() {
    if (this.pool) {
      try {
        const res = await this.pool.query('SELECT purged_workspace_id, purged_owner_id FROM purge_expired_guest_workspaces();');
        return res.rows;
      } catch (dbErr) {
        console.error('[JobQueue] DB purgeExpiredGuestWorkspaces error:', dbErr.message);
      }
    }
    return [];
  }

  /**
   * Queries job status.
   */
  async getJob(jobId) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId);
    if (this.pool && isUuid) {
      try {
        const res = await this.pool.query(
          `SELECT id, workspace_id, job_type, status, current_stage, idempotency_key,
                  payload, attempt_count, max_attempts, total_units, completed_units,
                  worker_id, leased_until, last_heartbeat_at, error_code, error_message,
                  result_metadata, created_at, updated_at
           FROM processing_jobs
           WHERE id = $1;`,
          [jobId]
        );
        if (res && res.rows.length > 0) {
          return this._normalizeJob(res.rows[0]);
        }
      } catch (dbErr) {
        console.error('[JobQueue] DB getJob error:', dbErr.message);
      }
    }
    return this._normalizeJob(this.jobs.get(jobId));
  }

  /**
   * Lists jobs for a workspace with status filtering and pagination.
   */
  async listJobs(workspaceId, { status = 'all', limit = 20, offset = 0 } = {}) {
    const safeLimit = clampLimit(limit, 20, 100);
    const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId);
    if (this.pool && isUuid) {
      try {
        let query = `
          SELECT id, workspace_id, job_type, status, current_stage, idempotency_key,
                 payload, attempt_count, max_attempts, total_units, completed_units,
                 worker_id, leased_until, last_heartbeat_at, error_code, error_message,
                 result_metadata, created_at, updated_at
          FROM processing_jobs
          WHERE workspace_id = $1
        `;
        const params = [workspaceId];

        if (status === 'running') {
          query += ` AND status IN ('leased', 'processing')`;
        } else if (status === 'completed') {
          query += ` AND status IN ('succeeded', 'completed')`;
        } else if (status === 'failed') {
          query += ` AND status IN ('failed', 'cancelled')`;
        } else if (status && status !== 'all') {
          query += ` AND status = $2`;
          params.push(status);
        }

        query += ` ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2};`;
        params.push(safeLimit, safeOffset);

        const res = await this.pool.query(query, params);
        return res.rows.map((row) => this._normalizeJob(row));
      } catch (dbErr) {
        console.error('[JobQueue] DB listJobs error:', dbErr.message);
      }
    }

    // In-memory fallback
    const all = Array.from(this.jobs.values())
      .filter((j) => (j.workspaceId === workspaceId || j.workspace_id === workspaceId));

    const filtered = all.filter((j) => {
      if (!status || status === 'all') return true;
      if (status === 'running') return j.status === 'leased' || j.status === 'processing';
      if (status === 'completed') return j.status === 'succeeded' || j.status === 'completed';
      if (status === 'failed') return j.status === 'failed' || j.status === 'cancelled';
      return j.status === status;
    });

    return filtered
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(safeOffset, safeOffset + safeLimit)
      .map((j) => this._normalizeJob(j));
  }

  /**
   * Normalizes raw database rows (snake_case) or in-memory job records into canonical shape
   * providing both canonical camelCase and backwards-compatible aliases.
   */
  _normalizeJob(job) {
    if (!job) return null;

    const workspaceId = job.workspaceId || job.workspace_id || null;
    const jobType = job.jobType || job.job_type || null;
    const idempotencyKey = job.idempotencyKey || job.idempotency_key || null;

    let payload = job.payload;
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch {
        payload = {};
      }
    } else if (!payload) {
      payload = {};
    }

    let resultMetadata = job.resultMetadata || job.result_metadata;
    if (typeof resultMetadata === 'string') {
      try {
        resultMetadata = JSON.parse(resultMetadata);
      } catch {
        resultMetadata = {};
      }
    } else if (!resultMetadata) {
      resultMetadata = {};
    }

    return {
      id: job.id || job.job_id,
      workspaceId,
      workspace_id: workspaceId,
      jobType,
      job_type: jobType,
      status: job.status,
      currentStage: job.currentStage || job.stage || job.status,
      stage: job.stage || job.currentStage || job.status,
      idempotencyKey,
      idempotency_key: idempotencyKey,
      payload,
      attemptCount: job.attemptCount !== undefined ? job.attemptCount : (job.attempt_count !== undefined ? job.attempt_count : 0),
      attempt_count: job.attempt_count !== undefined ? job.attempt_count : (job.attemptCount !== undefined ? job.attemptCount : 0),
      maxAttempts: job.maxAttempts !== undefined ? job.maxAttempts : (job.max_attempts !== undefined ? job.max_attempts : this.maxAttempts),
      max_attempts: job.max_attempts !== undefined ? job.max_attempts : (job.maxAttempts !== undefined ? job.maxAttempts : this.maxAttempts),
      totalUnits: job.totalUnits !== undefined ? job.totalUnits : (job.total_units !== undefined ? job.total_units : null),
      completedUnits: job.completedUnits !== undefined ? job.completedUnits : (job.completed_units !== undefined ? job.completed_units : 0),
      workerId: job.workerId || job.worker_id || null,
      leasedUntil: job.leasedUntil || job.leased_until || null,
      lastHeartbeatAt: job.lastHeartbeatAt || job.last_heartbeat_at || null,
      errorCode: job.errorCode || job.error_code || null,
      errorMessage: job.errorMessage || job.error_message || null,
      resultMetadata,
      result_metadata: resultMetadata,
      createdAt: job.createdAt || job.created_at || new Date().toISOString(),
      updatedAt: job.updatedAt || job.updated_at || new Date().toISOString(),
    };
  }

  /**
   * Graceful cleanup of PostgreSQL connection pool.
   */
  async close() {
    await closePool();
  }
}

const jobQueue = new JobQueue();

module.exports = {
  JobQueue,
  jobQueue,
};
