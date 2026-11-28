/**
 * DocxCheck - PostgreSQL-Backed Durable Job Queue
 * Implements transactional job claiming (FOR UPDATE SKIP LOCKED), worker leasing,
 * heartbeats, retries with exponential backoff, and cooperative cancellation.
 * Supports both PostgreSQL pool mode (via DATABASE_URL) and in-memory simulation.
 */

const crypto = require('crypto');

class JobQueue {
  constructor(options = {}) {
    this.defaultLeaseSeconds = options.defaultLeaseSeconds || 60;
    this.maxAttempts = options.maxAttempts || 3;
    this.jobs = new Map(); // in-memory fallback: jobId -> jobRecord
    this.pool = null;

    if (process.env.DATABASE_URL && !options.inMemoryOnly) {
      try {
        const { Pool } = require('pg');
        this.pool = new Pool({
          connectionString: process.env.DATABASE_URL,
          ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
          max: options.maxPoolSize || 10,
          idleTimeoutMillis: 30000,
        });
      } catch (err) {
        console.warn('[JobQueue] PostgreSQL pool initialization skipped, using in-memory queue:', err.message);
      }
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
      const query = `
        INSERT INTO processing_jobs (
          id, workspace_id, job_type, idempotency_key, payload, max_attempts, status, stage
        )
        VALUES ($1, $2, $3, $4, $5, $6, 'queued', 'queued')
        ON CONFLICT (workspace_id, idempotency_key)
        DO UPDATE SET updated_at = CURRENT_TIMESTAMP
        RETURNING id, workspace_id, job_type, idempotency_key, payload, status, attempt_count, max_attempts;
      `;
      try {
        const res = await this.pool.query(query, [
          jobId,
          workspaceId,
          jobType,
          idempotencyKey,
          JSON.stringify(payload),
          maxAttempts,
        ]);
        const isDuplicate = res.rows[0].id !== jobId;
        return { job: res.rows[0], isDuplicate };
      } catch (dbErr) {
        console.error('[JobQueue] DB enqueue error, falling back to memory:', dbErr.message);
      }
    }

    // In-memory fallback
    for (const job of this.jobs.values()) {
      if (job.workspaceId === workspaceId && job.idempotencyKey === idempotencyKey) {
        return { job, isDuplicate: true };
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
    return { job, isDuplicate: false };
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
          return {
            id: row.job_id,
            jobType: row.job_type,
            workspaceId: row.workspace_id,
            payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
            attemptCount: row.attempt_count,
            workerId,
            status: 'leased',
          };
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

        return job;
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
    if (this.pool) {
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
        return { success: true, job: res.rows[0] };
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

    return { success: true, job };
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

    return job;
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

    return job;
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
    if (this.pool) {
      try {
        const res = await this.pool.query('SELECT * FROM processing_jobs WHERE id = $1;', [jobId]);
        return res.rows[0] || null;
      } catch (dbErr) {
        console.error('[JobQueue] DB getJob error:', dbErr.message);
      }
    }
    return this.jobs.get(jobId) || null;
  }

  /**
   * Graceful cleanup of PostgreSQL connection pool.
   */
  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
    }
  }
}

const jobQueue = new JobQueue();

module.exports = {
  JobQueue,
  jobQueue,
};
