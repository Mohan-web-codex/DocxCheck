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
    await queue.fail(job.id, 'worker_1', 'PARSE_ERR', 'Malformed header', true);
    assert.equal(job.status, 'queued');

    // Attempt 2 fails (reaches maxAttempts 2 -> dead letter)
    await queue.claimNextJob('worker_2');
    await queue.fail(job.id, 'worker_2', 'PARSE_ERR', 'Permanent corrupt file', true);
    assert.equal(job.status, 'failed');
  });
});
