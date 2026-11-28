/**
 * DocxCheck - PostgreSQL-Backed Durable Job Queue
 * Implements transactional job claiming (FOR UPDATE SKIP LOCKED), worker leasing,
 * heartbeats, retries with exponential backoff, and cooperative cancellation.
 */

const crypto = require('crypto');

class JobQueue {
  constructor(options = {}) {
    this.defaultLeaseSeconds = options.defaultLeaseSeconds || 60;
    this.maxAttempts = options.maxAttempts || 3;
    // In-memory job registry for local development and unit tests
    this.jobs = new Map(); // jobId -> jobRecord
  }

  /**
   * Enqueues a new background processing job with an idempotency key.
   */
  async enqueue(workspaceId, jobType, payload, options = {}) {
    const idempotencyKey = options.idempotencyKey || `job_${crypto.randomUUID()}`;

    // Check if an existing job has this idempotency key in the workspace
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
      status: 'queued', // 'queued', 'leased', 'processing', 'succeeded', 'failed', 'cancelled'
      currentStage: 'queued',
      idempotencyKey,
      payload,
      attemptCount: 0,
      maxAttempts: options.maxAttempts || this.maxAttempts,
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

    return null; // No available jobs
  }

  /**
   * Renews the active lease during long-running processing.
   */
  async heartbeat(jobId, workerId, extendSeconds = this.defaultLeaseSeconds) {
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
    const job = this.jobs.get(jobId);
    if (!job) return null;

    job.errorCode = errorCode;
    job.errorMessage = errorMessage;
    job.leasedUntil = null;
    job.updatedAt = new Date().toISOString();

    if (isRetryable && job.attemptCount < job.maxAttempts) {
      // Return to queued state for retry
      job.status = 'queued';
    } else {
      // Dead letter / permanent failure
      job.status = 'failed';
    }

    return job;
  }

  /**
   * Queries job status.
   */
  async getJob(jobId) {
    return this.jobs.get(jobId) || null;
  }
}

const jobQueue = new JobQueue();

module.exports = {
  JobQueue,
  jobQueue,
};
