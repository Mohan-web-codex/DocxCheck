const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { BackgroundWorker } = require('../worker/index.js');
const { jobQueue } = require('../src/services/jobQueue');
const { documentService } = require('../src/services/documentService');
const { comparisonService } = require('../src/services/comparisonService');

describe('Standalone Background Worker (Unit)', () => {
  it('instantiates worker daemon with unique id', () => {
    const worker = new BackgroundWorker('test_worker_1');
    assert.equal(worker.workerId, 'test_worker_1');
    assert.equal(worker.isRunning, false);
  });

  it('handles document ingestion jobs successfully', async () => {
    const worker = new BackgroundWorker('test_worker_ingest');
    const job = {
      id: 'job_test_ingest_1',
      jobType: 'document_ingest',
      payload: {
        storagePath: 'quarantine/ws_1/doc_1/sample.pdf',
        workspaceId: 'ws_1',
        filename: 'sample.pdf',
      },
    };

    const result = await worker.handleDocumentIngest(job);
    assert.equal(result.status, 'ingested');
    assert.equal(result.filename, 'sample.pdf');
    assert.ok(result.promotedStoragePath.startsWith('documents/ws_1/'));
    assert.ok(result.completedAt);
  });

  it('handles similarity comparison jobs successfully', async () => {
    const worker = new BackgroundWorker('test_worker_compare');
    const wsId = 'ws_worker_cmp_test';
    const docSrc = await documentService.createDocument(wsId, 'u_worker', { title: 'Source.txt', fileType: 'txt' });
    const verSrc = await documentService.createDocumentVersion(docSrc.id, wsId, { storagePath: 'q/s.txt', fileSizeBytes: 100 });
    await documentService.saveExtractedPages(verSrc.id, [
      { pageNumber: 1, rawText: 'The vendor must maintain strict confidentiality for all client audit materials.' },
    ], 'The vendor must maintain strict confidentiality for all client audit materials.');

    const docTgt = await documentService.createDocument(wsId, 'u_worker', { title: 'Target.txt', fileType: 'txt' });
    const verTgt = await documentService.createDocumentVersion(docTgt.id, wsId, { storagePath: 'q/t.txt', fileSizeBytes: 100 });
    await documentService.saveExtractedPages(verTgt.id, [
      { pageNumber: 1, rawText: 'The vendor must maintain strict confidentiality for all client audit materials.' },
    ], 'The vendor must maintain strict confidentiality for all client audit materials.');

    const run = await comparisonService.createRun(wsId, {
      mode: 'one_to_one',
      sourceVersionIds: [verSrc.id],
      targetVersionIds: [verTgt.id],
    });

    const job = {
      id: 'job_test_compare_1',
      workspaceId: wsId,
      jobType: 'similarity_compare',
      payload: {
        runId: run.id,
        workspaceId: wsId,
      },
    };

    const result = await worker.handleSimilarityCompare(job);
    assert.equal(result.status, 'compared');
    assert.equal(result.runId, run.id);
    assert.equal(result.exactMatchScore, 100);
    assert.ok(result.matchedPassagesCount >= 1);
    assert.ok(result.completedAt);
  });

  it('handles guest retention purge jobs', async () => {
    const worker = new BackgroundWorker('test_worker_purge');
    const job = {
      id: 'job_test_purge_1',
      jobType: 'guest_retention_purge',
      payload: {},
    };

    const result = await worker.handleRetentionPurge(job);
    assert.equal(result.status, 'purged');
    assert.ok(Array.isArray(result.purgedIds));
    assert.ok(result.timestamp);
  });

  it('processes queued job through complete lifecycle', async () => {
    const worker = new BackgroundWorker('test_worker_e2e');
    const { job } = await jobQueue.enqueue('ws_worker_test', 'document_ingest', {
      storagePath: 'quarantine/ws_worker_test/file.docx',
      filename: 'file.docx',
    });

    const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
    assert.ok(claimed);
    assert.equal(claimed.id, job.id);

    await worker.executeJobWithHeartbeat(claimed);

    const completed = await jobQueue.getJob(job.id);
    assert.equal(completed.status, 'succeeded');
    assert.equal(completed.resultMetadata.status, 'ingested');
  });

  it('handles worker shutdown gracefully', async () => {
    const worker = new BackgroundWorker('test_worker_stop');
    worker.isRunning = true;
    await worker.stop();
    assert.equal(worker.isRunning, false);
  });
});
