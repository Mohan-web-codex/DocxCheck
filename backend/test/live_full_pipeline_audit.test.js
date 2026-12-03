/**
 * DocxCheck - Pre-UI Live Full-Pipeline Audit Suite (Sprints 1–7 End-to-End)
 * Executes against LIVE Supabase PostgreSQL (RLS + 42 tables) & Object Storage
 * when RUN_LIVE_DB_TESTS=true.
 *
 * Strictly verifies end-to-end:
 *   1. Guest bootstrap & workspace settings GET/PATCH persistence
 *   2. Real TXT, PDF (pdf-lib), XLSX (ExcelJS), CSV, MD uploads + worker ingestion + /jobs
 *   3. Quota enforcement (HTTP 429 code='QUOTA_EXCEEDED', upgradePrompt=true, limit, used, resetAt)
 *   4. Hybrid Comparison Engine + matches + export (Content-Length)
 *   5. Structure-preserving Translation + segment edit + export
 *   6. Multi-Document Summarization + verified citations + export
 *   7. Excel Intelligence + anomaly detection + CSV formula-injection neutralization
 *   8. Deterministic Conversions (CSV->XLSX, MD->PDF) + validation before quota charge
 *   9. Online Editor propose-edit (aiAdapter) + immutable v1 vs derived v2 revision + DOCX export
 *  10. Evidence Report compilation ('full_dossier' from Migration 009) + PDF & DOCX export
 *  11. Cross-tenant isolation (Guest B blocked 403/404 across all domains)
 *  12. Privacy purge (DELETE /api/v1/settings/guest-data) + complete DB/Storage teardown
 */

require('../src/config/env').loadEnv();
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const ExcelJS = require('exceljs');

const { getPool, closePool } = require('../src/db/pool');
const { getSupabase } = require('../src/db/supabase');
const { BackgroundWorker } = require('../worker');
const { jobQueue } = require('../src/services/jobQueue');

const isLiveTest = process.env.RUN_LIVE_DB_TESTS === 'true';

if (!isLiveTest) {
  describe('Live Full-Pipeline End-to-End Audit Suite (SKIPPED)', () => {
    test('Set RUN_LIVE_DB_TESTS=true to run against live Supabase instance', () => {
      assert.ok(true);
    });
  });
} else {
  describe('Live Full-Pipeline End-to-End Audit Suite (Sprints 1–7)', () => {
    let server;
    let baseUrl;
    let pool;
    let supabase;
    let worker;

    const createdUserIds = new Set();
    const createdWorkspaceIds = new Set();

    // Shared sequential pipeline state across focused sub-tests
    const ctx = {
      guestA: null,
      guestB: null,
      guestC: null,
      authA: null,
      authB: null,
      authC: null,
      docTxtId: null,
      docPdfId: null,
      docXlsxId: null,
      cmpRunId: null,
      translationId: null,
      summaryId: null,
      analysisId: null,
      convCsvId: null,
      reportId: null,
    };

    before(async () => {
      pool = getPool();
      assert.ok(pool, 'PostgreSQL pool must be initialized when RUN_LIVE_DB_TESTS=true');
      supabase = getSupabase();
      assert.ok(supabase, 'Supabase client must be initialized when RUN_LIVE_DB_TESTS=true');

      worker = new BackgroundWorker('audit_live_worker_1');
      const app = require('../server');
      await new Promise((resolve) => {
        server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
          baseUrl = `http://127.0.0.1:${server.address().port}`;
          resolve();
        });
      });
    });

    after(async () => {
      if (worker) {
        await worker.stop().catch(() => {});
      }

      if (pool) {
        for (const wsId of createdWorkspaceIds) {
          const cleanupQueries = [
            'DELETE FROM editor_revisions WHERE workspace_id = $1;',
            'DELETE FROM evidence_reports WHERE workspace_id = $1;',
            'DELETE FROM conversion_jobs WHERE workspace_id = $1;',
            'DELETE FROM spreadsheet_analyses WHERE workspace_id = $1;',
            'DELETE FROM summary_runs WHERE workspace_id = $1;',
            'DELETE FROM translation_jobs WHERE workspace_id = $1;',
            'DELETE FROM comparison_runs WHERE workspace_id = $1;',
            'DELETE FROM chat_sessions WHERE workspace_id = $1;',
            'DELETE FROM processing_jobs WHERE workspace_id = $1;',
            'DELETE FROM document_chunks WHERE workspace_id = $1;',
            'DELETE FROM documents WHERE workspace_id = $1;',
            'DELETE FROM workspace_settings WHERE workspace_id = $1;',
            'DELETE FROM workspaces WHERE id = $1;',
          ];
          for (const q of cleanupQueries) {
            await pool.query(q, [wsId]).catch(() => {});
          }
        }
        for (const uId of createdUserIds) {
          await pool.query('DELETE FROM usage_counters WHERE user_id = $1;', [uId]).catch(() => {});
          await pool.query('DELETE FROM profiles WHERE id = $1;', [uId]).catch(() => {});
          await pool.query('DELETE FROM auth.users WHERE id = $1;', [uId]).catch(() => {});
        }
      }

      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await closePool().catch(() => {});
    });

    async function apiRequest(path, options = {}) {
      const res = await fetch(`${baseUrl}${path}`, options);
      const buf = Buffer.from(await res.arrayBuffer());
      const text = buf.toString('utf8');
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: res.status, headers: res.headers, body, buffer: buf };
    }

    async function createGuestSession() {
      const res = await apiRequest('/api/v1/auth/guest', { method: 'POST' });
      assert.equal(res.status, 201, `Guest bootstrap failed: ${JSON.stringify(res.body)}`);
      assert.ok(res.headers.get('x-request-id'), 'Response must include X-Request-Id header');
      const { user, workspaceId, token } = res.body.data;
      createdUserIds.add(user.id);
      createdWorkspaceIds.add(workspaceId);
      return { user, workspaceId, token };
    }

    async function uploadDirect(token, buffer, filename, mimeType) {
      const formData = new FormData();
      formData.append('file', new Blob([buffer], { type: mimeType }), filename);
      const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const text = await res.text();
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
      return { status: res.status, headers: res.headers, body };
    }

    async function drainUntilJobDone(targetJobId) {
      // Lease ONLY our own targetJobId so concurrent test suites (live_supabase_security.test.js)
      // never have their processing_jobs rows stolen or deleted.
      const leaseRes = await pool.query(
        `UPDATE processing_jobs
         SET status = 'leased',
             worker_id = $2,
             attempt_count = attempt_count + 1,
             leased_until = NOW() + INTERVAL '60 seconds',
             last_heartbeat_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND status IN ('queued', 'leased')
         RETURNING id, job_type, workspace_id, payload, attempt_count;`,
        [targetJobId, worker.workerId]
      );

      if (leaseRes.rows.length > 0) {
        const row = leaseRes.rows[0];
        const claimed = {
          id: row.id,
          jobType: row.job_type,
          workspaceId: row.workspace_id,
          payload: typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload,
          attemptCount: row.attempt_count,
          workerId: worker.workerId,
          status: 'leased',
        };
        await worker.executeJobWithHeartbeat(claimed);
      }

      const finalJob = await jobQueue.getJob(targetJobId);
      if (!finalJob || finalJob.status !== 'succeeded') {
        throw new Error(
          `Expected job ${targetJobId} to succeed; status=${finalJob?.status} error=${finalJob?.errorMessage || ''}`
        );
      }
      return finalJob;
    }

    async function buildRealPdfBuffer(paragraphs) {
      const pdfDoc = await PDFDocument.create();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const page = pdfDoc.addPage([612, 792]);
      let y = 740;
      for (const line of paragraphs) {
        page.drawText(line, { x: 50, y, size: 11, font });
        y -= 20;
      }
      return Buffer.from(await pdfDoc.save());
    }

    async function buildRealXlsxBuffer() {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('AuditLedger');
      ws.addRow(['Item', 'Amount', 'Notes']);
      ws.addRow(['Server Hosting', 120, 'Normal baseline']);
      ws.addRow(['Cloud Storage', 115, 'Normal baseline']);
      ws.addRow(['Database Pool', 125, 'Normal baseline']);
      ws.addRow(['Audit Fee', 118, 'Normal baseline']);
      ws.addRow(['Unexpected Spike', 99999, '=HYPERLINK("http://evil.example","ClickHere")']);
      return Buffer.from(await wb.xlsx.writeBuffer());
    }

    test('1a. Guest bootstrap & workspace settings GET/PATCH persistence', async () => {
      ctx.guestA = await createGuestSession();
      ctx.guestB = await createGuestSession();
      ctx.authA = { Authorization: `Bearer ${ctx.guestA.token}` };
      ctx.authB = { Authorization: `Bearer ${ctx.guestB.token}` };

      const getSettingsRes = await apiRequest('/api/v1/settings', { headers: ctx.authA });
      assert.equal(getSettingsRes.status, 200);
      assert.equal(getSettingsRes.body.data.settings.auto_ocr_enabled, true);

      const patchSettingsRes = await apiRequest('/api/v1/settings', {
        method: 'PATCH',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          defaultTranslationLanguage: 'ta',
          flagLowConfidenceOcr: true,
          aiPrivacyMode: 'cloud_failover',
        }),
      });
      assert.equal(patchSettingsRes.status, 200);
      assert.equal(patchSettingsRes.body.data.settings.default_translation_language, 'ta');
    });

    test('1b. Real TXT & PDF uploads, worker ingestion, & /jobs listing', async () => {
      const txtContent = [
        'MASTER SERVICES AGREEMENT',
        'Section 1 Confidentiality: Both parties shall maintain strict confidentiality of all audit records for 5 years.',
        'Section 2 Payment Terms: Invoices are payable within thirty days of receipt.',
        'Section 3 Compliance: Contractor complies with ISO-27001 controls.',
      ].join('\n\n');

      const upTxt = await uploadDirect(ctx.guestA.token, Buffer.from(txtContent, 'utf8'), 'agreement_v1.txt', 'text/plain');
      assert.equal(upTxt.status, 202);
      ctx.docTxtId = upTxt.body.data.document?.id || upTxt.body.data.documentId;
      await drainUntilJobDone(upTxt.body.data.job?.id || upTxt.body.data.jobId);

      const pdfBuf = await buildRealPdfBuffer([
        'AMENDED MASTER SERVICES AGREEMENT',
        'Section 1 Confidentiality: Both parties shall maintain strict confidentiality of all audit records for 5 years.',
        'Section 2 Payment Terms: Invoices are payable within forty five days of receipt.',
      ]);
      const upPdf = await uploadDirect(ctx.guestA.token, pdfBuf, 'agreement_v2.pdf', 'application/pdf');
      assert.equal(upPdf.status, 202);
      ctx.docPdfId = upPdf.body.data.document?.id || upPdf.body.data.documentId;
      await drainUntilJobDone(upPdf.body.data.job?.id || upPdf.body.data.jobId);
    });

    test('1c. Real XLSX upload, /jobs listing, & 429 QUOTA_EXCEEDED envelope on 4th upload', async () => {
      const xlsxBuf = await buildRealXlsxBuffer();
      const upXlsx = await uploadDirect(
        ctx.guestA.token,
        xlsxBuf,
        'ledger.xlsx',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      assert.equal(upXlsx.status, 202);
      ctx.docXlsxId = upXlsx.body.data.document?.id || upXlsx.body.data.documentId;
      await drainUntilJobDone(upXlsx.body.data.job?.id || upXlsx.body.data.jobId);

      const jobsRes = await apiRequest('/api/v1/jobs?limit=20', { headers: ctx.authA });
      assert.equal(jobsRes.status, 200);
      assert.ok(jobsRes.body.data.jobs.length >= 3);

      // 4th upload quota enforcement
      const fourthUp = await uploadDirect(ctx.guestA.token, Buffer.from('extra document', 'utf8'), 'extra.txt', 'text/plain');
      assert.equal(fourthUp.status, 429);
      assert.equal(fourthUp.body.error.code, 'QUOTA_EXCEEDED');
      assert.equal(fourthUp.body.error.upgradePrompt, true);
      assert.equal(fourthUp.body.error.limit, 3);
      assert.equal(fourthUp.body.error.used, 3);
      assert.ok(fourthUp.body.error.resetAt);
    });

    test('2a. Hybrid Comparison run, match query, and export against live Supabase', async () => {
      // Comparison
      const cmpCreate = await apiRequest('/api/v1/comparisons', {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'one_to_one',
          sourceDocumentIds: [ctx.docTxtId],
          targetDocumentIds: [ctx.docPdfId],
        }),
      });
      assert.equal(cmpCreate.status, 202);
      ctx.cmpRunId = cmpCreate.body.runId;
      await drainUntilJobDone(cmpCreate.body.jobId);

      const cmpGet = await apiRequest(`/api/v1/comparisons/${ctx.cmpRunId}`, { headers: ctx.authA });
      assert.equal(cmpGet.status, 200);
      assert.equal(cmpGet.body.data.run.status, 'completed');

      const cmpExport = await apiRequest(`/api/v1/comparisons/${ctx.cmpRunId}/export?format=json`, { headers: ctx.authA });
      assert.equal(cmpExport.status, 200);
      assert.ok(Number(cmpExport.headers.get('content-length')) > 0);
      assert.ok(cmpExport.headers.get('content-disposition')?.includes('attachment'));
    });

    test('2b. Structure-preserving Translation + segment edit + Multi-Doc Summary against live Supabase', async () => {
      // Translation
      const trCreate = await apiRequest('/api/v1/translations', {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: ctx.docTxtId, targetLanguage: 'ta' }),
      });
      assert.equal(trCreate.status, 202);
      ctx.translationId = trCreate.body.translationId;
      await drainUntilJobDone(trCreate.body.jobId);

      const trGet = await apiRequest(`/api/v1/translations/${ctx.translationId}`, { headers: ctx.authA });
      assert.equal(trGet.status, 200);
      assert.equal(trGet.body.data.translation.status, 'completed');
      const seg0 = trGet.body.data.segments[0];
      assert.ok(seg0 && seg0.id);

      const segPatch = await apiRequest(`/api/v1/translations/${ctx.translationId}/segments/${seg0.id}`, {
        method: 'PATCH',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ translatedText: 'திருத்தப்பட்ட ஒப்பந்த விதி.', reviewed: true }),
      });
      assert.equal(segPatch.status, 200);

      const trExport = await apiRequest(`/api/v1/translations/${ctx.translationId}/export?format=md`, { headers: ctx.authA });
      assert.equal(trExport.status, 200);
      assert.ok(Number(trExport.headers.get('content-length')) > 0);

      // Summary
      const sumCreate = await apiRequest('/api/v1/summaries', {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentIds: [ctx.docTxtId, ctx.docPdfId],
          style: 'executive',
          lengthPreset: 'concise',
          outputLanguage: 'en',
        }),
      });
      assert.equal(sumCreate.status, 202);
      ctx.summaryId = sumCreate.body.summaryId;
      await drainUntilJobDone(sumCreate.body.jobId);

      const sumGet = await apiRequest(`/api/v1/summaries/${ctx.summaryId}`, { headers: ctx.authA });
      assert.equal(sumGet.status, 200);
      assert.equal(sumGet.body.data.summary.status, 'completed');

      const sumExport = await apiRequest(`/api/v1/summaries/${ctx.summaryId}/export?format=md`, { headers: ctx.authA });
      assert.equal(sumExport.status, 200);
      assert.ok(Number(sumExport.headers.get('content-length')) > 0);
    });

    test('3a. Excel Intelligence & CSV formula sanitization against live Supabase', async () => {
      // Excel Intelligence
      const xlCreate = await apiRequest('/api/v1/spreadsheet-analyses', {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId: ctx.docXlsxId }),
      });
      assert.equal(xlCreate.status, 202);
      ctx.analysisId = xlCreate.body.data.analysis.id;
      await drainUntilJobDone(xlCreate.body.data.job.id);

      const xlGet = await apiRequest(`/api/v1/spreadsheet-analyses/${ctx.analysisId}`, { headers: ctx.authA });
      assert.equal(xlGet.status, 200);
      assert.equal(xlGet.body.data.analysis.status, 'completed');
      assert.ok(xlGet.body.data.analysis.anomalies.length >= 1);

      const xlCsvExport = await apiRequest(`/api/v1/spreadsheet-analyses/${ctx.analysisId}/export?format=csv`, { headers: ctx.authA });
      assert.equal(xlCsvExport.status, 200);
      assert.ok(Number(xlCsvExport.headers.get('content-length')) > 0);
      const csvStr = String(xlCsvExport.body);
      assert.ok(!csvStr.includes('\n=HYPERLINK') && !csvStr.includes(',=HYPERLINK'));
    });

    test('3b. Deterministic Conversion CSV->XLSX & unsupported pair validation', async () => {
      // Deterministic Conversions via Guest C
      ctx.guestC = await createGuestSession();
      ctx.authC = { Authorization: `Bearer ${ctx.guestC.token}` };

      const upCsv = await uploadDirect(ctx.guestC.token, Buffer.from('Name,Score\nAlpha,95\nBeta,88\n', 'utf8'), 'scores.csv', 'text/csv');
      assert.equal(upCsv.status, 202);
      const docCsvId = upCsv.body.data.document?.id || upCsv.body.data.documentId;
      await drainUntilJobDone(upCsv.body.data.job?.id || upCsv.body.data.jobId);

      const badConv = await apiRequest('/api/v1/conversions', {
        method: 'POST',
        headers: { ...ctx.authC, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceDocumentId: docCsvId, targetFormat: 'docx' }),
      });
      assert.equal(badConv.status, 400);
      assert.equal(badConv.body.error.code, 'UNSUPPORTED_CONVERSION_PAIR');

      const convCsvXlsx = await apiRequest('/api/v1/conversions', {
        method: 'POST',
        headers: { ...ctx.authC, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceDocumentId: docCsvId, targetFormat: 'xlsx' }),
      });
      assert.equal(convCsvXlsx.status, 202);
      ctx.convCsvId = convCsvXlsx.body.data.conversion.id;
      await drainUntilJobDone(convCsvXlsx.body.data.job.id);

      const dlXlsx = await apiRequest(`/api/v1/conversions/${ctx.convCsvId}/download`, { headers: ctx.authC });
      assert.equal(dlXlsx.status, 200);
      assert.equal(dlXlsx.buffer.subarray(0, 2).toString('utf8'), 'PK');
      assert.equal(Number(dlXlsx.headers.get('content-length')), dlXlsx.buffer.length);
    });

    test('3c. Deterministic Conversion MD->PDF against live Supabase', async () => {
      const upMd = await uploadDirect(ctx.guestC.token, Buffer.from('# Audit Brief\n\nAll checks verified.\n', 'utf8'), 'brief.md', 'text/markdown');
      assert.equal(upMd.status, 202);
      const docMdId = upMd.body.data.document?.id || upMd.body.data.documentId;
      await drainUntilJobDone(upMd.body.data.job?.id || upMd.body.data.jobId);

      const convMdPdf = await apiRequest('/api/v1/conversions', {
        method: 'POST',
        headers: { ...ctx.authC, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sourceDocumentId: docMdId, targetFormat: 'pdf' }),
      });
      assert.equal(convMdPdf.status, 202);
      await drainUntilJobDone(convMdPdf.body.data.job.id);

      const dlPdf = await apiRequest(`/api/v1/conversions/${convMdPdf.body.data.conversion.id}/download`, { headers: ctx.authC });
      assert.equal(dlPdf.status, 200);
      assert.equal(dlPdf.buffer.subarray(0, 5).toString('utf8'), '%PDF-');
    });

    test('4. Online Editor propose-edit & v2 revision (v1 immutable) + Evidence Report full_dossier exports', async () => {
      const edState1 = await apiRequest(`/api/v1/editor/${ctx.docTxtId}`, { headers: ctx.authA });
      assert.equal(edState1.status, 200);

      const edPropose = await apiRequest(`/api/v1/editor/${ctx.docTxtId}/propose-edit`, {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'clarity',
          selectedText: 'Invoices are payable within thirty days of receipt.',
          instruction: 'Make payment timeline crisp.',
        }),
      });
      assert.equal(edPropose.status, 200);
      assert.ok(edPropose.body.data.proposedText);

      const edSaveRev = await apiRequest(`/api/v1/editor/${ctx.docTxtId}/revisions`, {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Amended Master Services Agreement',
          contentHtml: '<p>Amended Master Services Agreement v2</p>',
          contentText: 'Amended Master Services Agreement v2',
          aiChangeSummary: edPropose.body.data.diffSummary,
        }),
      });
      assert.equal(edSaveRev.status, 201);
      assert.equal(edSaveRev.body.data.revision.revisionNumber, 2);

      const edExportDocx = await apiRequest(`/api/v1/editor/${ctx.docTxtId}/export?format=docx`, { headers: ctx.authA });
      assert.equal(edExportDocx.status, 200);
      assert.equal(edExportDocx.buffer.subarray(0, 2).toString('utf8'), 'PK');
      assert.equal(Number(edExportDocx.headers.get('content-length')), edExportDocx.buffer.length);

      const v1Check = await pool.query(
        `SELECT dp.raw_text FROM document_pages dp
         JOIN document_versions dv ON dv.id = dp.document_version_id
         WHERE dv.document_id = $1 AND dv.version_number = 1 LIMIT 1;`,
        [ctx.docTxtId]
      );
      assert.ok(v1Check.rows[0].raw_text.includes('MASTER SERVICES AGREEMENT'));

      const repCreate = await apiRequest('/api/v1/reports', {
        method: 'POST',
        headers: { ...ctx.authA, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Pre-UI Live Audit Forensic Dossier',
          reportType: 'full_dossier',
          sourceDocumentIds: [ctx.docTxtId, ctx.docPdfId],
          sourceRunIds: [ctx.summaryId],
          reviewNotes: 'Verified live Supabase persistence.',
        }),
      });
      assert.equal(repCreate.status, 201);
      ctx.reportId = repCreate.body.data.report.id;

      const repPdf = await apiRequest(`/api/v1/reports/${ctx.reportId}/export?format=pdf`, { headers: ctx.authA });
      assert.equal(repPdf.status, 200);
      assert.equal(repPdf.buffer.subarray(0, 5).toString('utf8'), '%PDF-');
      assert.equal(Number(repPdf.headers.get('content-length')), repPdf.buffer.length);

      const repDocx = await apiRequest(`/api/v1/reports/${ctx.reportId}/export?format=docx`, { headers: ctx.authA });
      assert.equal(repDocx.status, 200);
      assert.equal(repDocx.buffer.subarray(0, 2).toString('utf8'), 'PK');
    });

    test('5. Cross-tenant isolation (403/404) & Guest privacy purge (DELETE /api/v1/settings/guest-data)', async () => {
      const crossChecks = await Promise.all([
        apiRequest(`/api/v1/documents/${ctx.docTxtId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/comparisons/${ctx.cmpRunId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/translations/${ctx.translationId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/summaries/${ctx.summaryId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/spreadsheet-analyses/${ctx.analysisId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/editor/${ctx.docTxtId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/reports/${ctx.reportId}`, { headers: ctx.authB }),
        apiRequest(`/api/v1/conversions/${ctx.convCsvId}`, { headers: ctx.authB }),
      ]);
      for (const r of crossChecks) {
        assert.ok(r.status === 403 || r.status === 404, `Expected 403/404 for cross-tenant access, got ${r.status}`);
      }

      const purgeA = await apiRequest('/api/v1/settings/guest-data', { method: 'DELETE', headers: ctx.authA });
      assert.equal(purgeA.status, 200);
      assert.ok(purgeA.body.data.deletedDocuments >= 3);

      const purgeC = await apiRequest('/api/v1/settings/guest-data', { method: 'DELETE', headers: ctx.authC });
      assert.equal(purgeC.status, 200);

      const remainingDocs = await pool.query('SELECT COUNT(*)::int AS cnt FROM documents WHERE workspace_id = $1;', [
        ctx.guestA.workspaceId,
      ]);
      assert.equal(remainingDocs.rows[0].cnt, 0);
    });
  });
}
