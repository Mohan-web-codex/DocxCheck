const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { JobQueue } = require('../src/services/jobQueue');

describe('PostgreSQL-Backed Durable Queue (Unit)', () => {
  let queue;

  beforeEach(() => {
    queue = new JobQueue({ defaultLeaseSeconds: 2, maxAttempts: 3 });
  });

  test('enqueues job and enforces idempotency key within workspace', async () => {
    const ws = 'workspace_abc';
    const payload = { documentId: 'doc_1' };

    const first = await queue.enqueue(ws, 'document_ingest', payload, {
      idempotencyKey: 'idem_key_001',
    });
    assert.equal(first.isDuplicate, false);
    assert.equal(first.job.status, 'queued');

    // Duplicate enqueue with same key returns existing job without creating a new one
    const second = await queue.enqueue(ws, 'document_ingest', payload, {
      idempotencyKey: 'idem_key_001',
    });
    assert.equal(second.isDuplicate, true);
    assert.equal(second.job.id, first.job.id);
  });

  test('atomically claims jobs with worker leasing and prevents dual-execution', async () => {
    const ws = 'workspace_abc';
    await queue.enqueue(ws, 'similarity_compare', { pair: 1 });

    // Worker 1 claims job
    const job1 = await queue.claimNextJob('worker_alpha', 10);
    assert.ok(job1);
    assert.equal(job1.status, 'leased');
    assert.equal(job1.workerId, 'worker_alpha');

    // Worker 2 attempts to claim next job immediately -> queue should be empty (job is leased)
    const job2 = await queue.claimNextJob('worker_beta', 10);
    assert.equal(job2, null);
  });

  test('recovers job if lease expires without completion', async () => {
    const ws = 'workspace_abc';
    await queue.enqueue(ws, 'translation', { targetLang: 'de' });

    // Worker 1 claims with 0-second lease (immediately expired)
    const claimed = await queue.claimNextJob('worker_crashed', 0);
    assert.ok(claimed);

    // Wait 10ms to ensure lease expiration
    await new Promise((resolve) => setTimeout(resolve, 15));

    // Worker 2 should be able to claim the abandoned job
    const recovered = await queue.claimNextJob('worker_survivor', 10);
    assert.ok(recovered);
    assert.equal(recovered.id, claimed.id);
    assert.equal(recovered.workerId, 'worker_survivor');
    assert.equal(recovered.attemptCount, 2);
  });

  test('supports heartbeat renewal and cooperative cancellation', async () => {
    const ws = 'workspace_abc';
    const { job } = await queue.enqueue(ws, 'ocr_processing', { pages: 5 });

    const claimed = await queue.claimNextJob('worker_active', 5);
    const renewed = await queue.heartbeat(claimed.id, 'worker_active', 30);
    assert.equal(renewed, true);

    // Cancellation
    const cancelRes = await queue.cancel(claimed.id, 'User stopped analysis');
    assert.equal(cancelRes.success, true);
    assert.equal(cancelRes.job.status, 'cancelled');
  });

  test('enters failed/dead-letter state after reaching max attempts', async () => {
    const ws = 'workspace_abc';
    const { job } = await queue.enqueue(ws, 'document_ingest', { corrupt: true }, { maxAttempts: 2 });

    // Attempt 1 fails (retryable)
    await queue.claimNextJob('worker_1');
    const firstFail = await queue.fail(job.id, 'worker_1', 'PARSE_ERR', 'Malformed header', true);
    assert.equal(firstFail.status, 'queued');

    // Attempt 2 fails (reaches maxAttempts 2 -> dead letter)
    await queue.claimNextJob('worker_2');
    const secondFail = await queue.fail(job.id, 'worker_2', 'PARSE_ERR', 'Permanent corrupt file', true);
    assert.equal(secondFail.status, 'failed');

    const finalJob = await queue.getJob(job.id);
    assert.equal(finalJob.status, 'failed');
  });

  test('normalizes raw PostgreSQL snake_case rows and in-memory shapes into canonical format', () => {
    // 1. Raw PostgreSQL row with snake_case fields and stringified JSON
    const rawPgRow = {
      id: 'job_pg_123',
      workspace_id: 'ws_tenant_pg',
      job_type: 'extraction',
      stage: 'processing',
      status: 'leased',
      idempotency_key: 'idem_pg_456',
      payload: JSON.stringify({ documentId: 'doc_999', flags: ['ocr'] }),
      attempt_count: 2,
      max_attempts: 5,
      total_units: 10,
      completed_units: 4,
      worker_id: 'worker_node_1',
      leased_until: '2026-11-29T12:00:00.000Z',
      last_heartbeat_at: '2026-11-29T11:55:00.000Z',
      result_metadata: JSON.stringify({ pages: 10, extractedWords: 1500 }),
      error_code: null,
      error_message: null,
      created_at: '2026-11-29T11:50:00.000Z',
      updated_at: '2026-11-29T11:55:00.000Z',
    };

    const normalized = queue._normalizeJob(rawPgRow);

    // Verify canonical camelCase fields
    assert.equal(normalized.id, 'job_pg_123');
    assert.equal(normalized.workspaceId, 'ws_tenant_pg');
    assert.equal(normalized.jobType, 'extraction');
    assert.equal(normalized.status, 'leased');
    assert.equal(normalized.currentStage, 'processing');
    assert.equal(normalized.attemptCount, 2);
    assert.equal(normalized.maxAttempts, 5);
    assert.equal(normalized.totalUnits, 10);
    assert.equal(normalized.completedUnits, 4);
    assert.equal(normalized.workerId, 'worker_node_1');
    assert.deepEqual(normalized.payload, { documentId: 'doc_999', flags: ['ocr'] });
    assert.deepEqual(normalized.resultMetadata, { pages: 10, extractedWords: 1500 });

    // Verify backwards-compatible snake_case aliases are also present
    assert.equal(normalized.workspace_id, 'ws_tenant_pg');
    assert.equal(normalized.job_type, 'extraction');
    assert.equal(normalized.attempt_count, 2);
    assert.equal(normalized.max_attempts, 5);
    assert.deepEqual(normalized.result_metadata, { pages: 10, extractedWords: 1500 });
  });

  test('safely handles null/missing workspace and corrupt JSON in _normalizeJob without throwing', () => {
    const rawBrokenRow = {
      id: 'job_broken_1',
      workspace_id: null,
      workspaceId: undefined,
      payload: 'invalid-json-string',
      result_metadata: 'also-invalid-json',
    };

    const normalized = queue._normalizeJob(rawBrokenRow);
    assert.equal(normalized.id, 'job_broken_1');
    assert.equal(normalized.workspaceId, null);
    assert.equal(normalized.workspace_id, null);
    assert.deepEqual(normalized.payload, {});
    assert.deepEqual(normalized.resultMetadata, {});

    // Null input returns null
    assert.equal(queue._normalizeJob(null), null);
    assert.equal(queue._normalizeJob(undefined), null);
  });
});
