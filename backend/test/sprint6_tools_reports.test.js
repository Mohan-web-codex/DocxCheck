/**
 * DocxCheck - Sprint 6 Verification Test Suite
 * Excel Intelligence, Deterministic File Converter, Recent Activity, and Evidence Reports
 *
 * Anti-Hang & Anti-Crash Rules:
 *  - Uses node:test with strictly timed assertions
 *  - Uses shared src/db/pool.js
 *  - Stops worker, closes HTTP server, and ends pool in after() hook
 */

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_environment_secure_jwt_secret_32_chars_minimum!';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const ExcelJS = require('exceljs');
const { PDFDocument, StandardFonts } = require('pdf-lib');
const { Document: DocxDocument, Packer, Paragraph, TextRun } = require('docx');

const app = require('../server');
const { BackgroundWorker } = require('../worker');
const { excelService } = require('../src/services/excelService');
const { converterService } = require('../src/services/converterService');
const { reportService } = require('../src/services/reportService');
const { quotaEngine } = require('../src/services/quotaEngine');
const { jobQueue } = require('../src/services/jobQueue');
const { closePool } = require('../src/db/pool');

describe('Sprint 6: Excel Intelligence, Deterministic Converter, Reports & Activity', () => {
  let server;
  let baseUrl;
  let worker;

  async function apiJson(method, path, body, token) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, headers: res.headers, body: json };
  }

  async function uploadDirectDoc(token, filename, content, mimeType = 'text/plain') {
    const formData = new FormData();
    formData.append(
      'file',
      new Blob([Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')], { type: mimeType }),
      filename
    );
    const res = await fetch(`${baseUrl}/api/v1/documents/upload-direct`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    const json = await res.json();
    return { status: res.status, data: json.data };
  }

  async function drainUntilJob(targetJobId, maxRounds = 30) {
    for (let i = 0; i < maxRounds; i++) {
      const claimed = await jobQueue.claimNextJob(worker.workerId, 30);
      if (!claimed) return false;
      await worker.executeJobWithHeartbeat(claimed);
      if (claimed.id === targetJobId) return true;
    }
    return false;
  }

  before(async () => {
    worker = new BackgroundWorker(`sprint6_test_worker_${Date.now()}`);
    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    quotaEngine.resetMemoryCounters();
  });

  after(async () => {
    if (worker) {
      await worker.stop();
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await closePool();
  });

  describe('1. Excel Deterministic Mathematical Engine & Security', () => {
    it('computes exact ground-truth statistics without floating drift', async () => {
      // Build test XLSX workbook in memory with known values
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Sales');
      sheet.addRow(['Month', 'Revenue', 'Units']);
      sheet.addRow(['Jan', 100, 10]);
      sheet.addRow(['Feb', 200, 20]);
      sheet.addRow(['Mar', 300, 30]);
      sheet.addRow(['Apr', 400, 40]);
      sheet.addRow(['May', 500, 50]);

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const result = await excelService.analyzeWorkbook(buffer, { fileName: 'sales.xlsx' });
      assert.ok(result);
      assert.ok(result.rowCount >= 5);
      const sheets = result.sheets || result.deterministicStats?.sheets || [];
      assert.equal(sheets.length, 1);

      const salesSheet = sheets[0];
      assert.equal(salesSheet.sheetName, 'Sales');
      assert.equal(salesSheet.columnCount, 3);

      const revenueCol = salesSheet.columns.find((c) => c.headerName === 'Revenue');
      assert.ok(revenueCol);
      assert.ok(revenueCol.inferredType === 'numeric' || revenueCol.inferredType === 'number');
      assert.ok(revenueCol.stats);
      assert.equal(revenueCol.stats.count, 5);
      assert.equal(revenueCol.stats.sum, 1500);
      assert.equal(revenueCol.stats.average, 300);
      assert.equal(revenueCol.stats.median, 300);
      assert.equal(revenueCol.stats.min, 100);
      assert.equal(revenueCol.stats.max, 500);
      assert.equal(revenueCol.stats.variance, 25000);
      assert.ok(Math.abs(revenueCol.stats.stdDev - 158.1139) < 0.01);

      // Verify Pearson correlation between Revenue and Units is exactly 1.0
      assert.ok(salesSheet.correlationMatrix);
      const corr = salesSheet.correlationMatrix.find(
        (c) => (c.columnA === 'Revenue' && c.columnB === 'Units') || (c.columnA === 'Units' && c.columnB === 'Revenue')
      );
      assert.ok(corr);
      assert.ok(Math.abs(corr.pearsonR - 1.0) < 0.001);
      assert.ok(corr.strength === 'strong' || corr.strength === 'very strong positive');
    });

    it('detects statistical outliers and anomalies with exact Sheet!Cell coordinates', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Sensors');
      sheet.addRow(['Timestamp', 'Temperature']);
      // Normal values ~20-25, one massive anomaly 999 at row 7
      sheet.addRow(['T1', 20]);
      sheet.addRow(['T2', 21]);
      sheet.addRow(['T3', 22]);
      sheet.addRow(['T4', 21]);
      sheet.addRow(['T5', 23]);
      sheet.addRow(['T6', 999]); // Row 7 in Excel (header is row 1)

      const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
      const result = await excelService.analyzeWorkbook(buffer, { fileName: 'sensors.xlsx' });

      assert.ok(result.anomalies.length > 0);
      const tempAnomaly = result.anomalies.find(
        (a) => a.sheet === 'Sensors' && (a.cell === 'B7' || a.cell?.includes('B7') || a.cellAddress?.includes('B7'))
      );
      assert.ok(tempAnomaly, 'Expected anomaly at cell B7');
      assert.equal(tempAnomaly.value, 999);
      assert.ok(tempAnomaly.severity === 'high' || tempAnomaly.severity === 'medium');
      assert.ok(tempAnomaly.zScore > 2.0);
    });

    it('neutralizes CSV formula injection attempts with single-quote escaping', () => {
      assert.equal(excelService.sanitizeCsvFormulaInjection('=SUM(A1:A10)'), "'=SUM(A1:A10)");
      assert.equal(excelService.sanitizeCsvFormulaInjection("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
      assert.equal(excelService.sanitizeCsvFormulaInjection('-2+3'), "'-2+3");
      assert.equal(excelService.sanitizeCsvFormulaInjection('@dangerous()'), "'@dangerous()");
      assert.equal(excelService.sanitizeCsvFormulaInjection('\tcmd'), "'\tcmd");
      assert.equal(excelService.sanitizeCsvFormulaInjection('Normal Text'), 'Normal Text');
      assert.equal(excelService.sanitizeCsvFormulaInjection(12345), 12345);
    });

    it('rejects corrupt, empty or malformed spreadsheet buffers', async () => {
      await assert.rejects(
        async () => {
          await excelService.analyzeWorkbook(Buffer.from('not an excel file at all!'), { fileName: 'bad.xlsx' });
        },
        /(Unable to parse spreadsheet|Failed to parse spreadsheet)/
      );
    });
  });

  describe('2. Deterministic File Converter Engine', () => {
    it('converts CSV to valid formatted XLSX workbook', async () => {
      const csvData = 'Product,Price,Quantity\nLaptop,1200,5\nMouse,25,50\nKeyboard,75,20';
      const csvBuffer = Buffer.from(csvData, 'utf8');

      const converted = await converterService.convertDocument(csvBuffer, {
        sourceFormat: 'csv',
        targetFormat: 'xlsx',
      });

      assert.ok(converted.buffer);
      assert.equal(converted.mimeType, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

      // Verify the output buffer parses cleanly as an Excel workbook
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(converted.buffer);
      const sheet = wb.getWorksheet(1);
      assert.ok(sheet);
      assert.equal(sheet.rowCount, 4);
      assert.equal(sheet.getRow(1).getCell(1).value, 'Product');
      assert.equal(sheet.getRow(2).getCell(1).value, 'Laptop');
    });

    it('converts XLSX to CSV with formula injection sanitization', async () => {
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Data');
      sheet.addRow(['ID', 'FormulaPayload']);
      sheet.addRow(['1', '=CMD|calc']);
      sheet.addRow(['2', 'SafeValue']);

      const xlsxBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

      const converted = await converterService.convertDocument(xlsxBuffer, {
        sourceFormat: 'xlsx',
        targetFormat: 'csv',
      });

      assert.ok(converted.buffer);
      assert.equal(converted.mimeType, 'text/csv');
      const csvOutput = converted.buffer.toString('utf8');
      assert.ok(csvOutput.includes("'=CMD|calc"), 'Formula injection must be escaped with single-quote');
      assert.ok(csvOutput.includes('SafeValue'));
    });

    it('converts Markdown to PDF with deterministic styling', async () => {
      const mdContent = '# Audit Report\n\nThis is an automated structural test.\n\n- Finding 1\n- Finding 2';
      const mdBuffer = Buffer.from(mdContent, 'utf8');

      const converted = await converterService.convertDocument(mdBuffer, {
        sourceFormat: 'md',
        targetFormat: 'pdf',
      });

      assert.ok(converted.buffer);
      assert.equal(converted.mimeType, 'application/pdf');
      assert.ok(converted.buffer.toString('latin1', 0, 5).startsWith('%PDF-'));
    });

    it('attaches mandatory layout disclaimer when converting PDF to DOCX', async () => {
      // Create a genuine minimal 1-page PDF using pdf-lib
      const pdfDoc = await PDFDocument.create();
      const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
      const page = pdfDoc.addPage([600, 400]);
      page.drawText('Sample PDF content for structural reconstruction', {
        x: 50,
        y: 350,
        size: 14,
        font,
      });
      const pdfBytes = await pdfDoc.save();
      const pdfBuffer = Buffer.from(pdfBytes);

      const converted = await converterService.convertDocument(pdfBuffer, {
        sourceFormat: 'pdf',
        targetFormat: 'docx',
      });

      assert.ok(converted.buffer);
      assert.equal(
        converted.mimeType,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      assert.ok(converted.warnings && converted.warnings.length > 0);
      assert.ok(
        converted.warnings.some((w) =>
          w.includes('Complex PDF layouts use approximate structural reconstruction')
        ),
        'PDF->DOCX must include the mandatory layout approximation disclaimer'
      );
    });

    it('rejects unsupported conversion format pairs cleanly', async () => {
      await assert.rejects(
        async () => {
          await converterService.convertDocument(Buffer.from('hello'), {
            sourceFormat: 'exe',
            targetFormat: 'docx',
          });
        },
        /Unsupported conversion/
      );
    });
  });

  describe('3. Evidence Reports & Multi-Format Exports', () => {
    it('compiles comprehensive dossier and generates all 7 deterministic formats', async () => {
      const reportPayload = {
        title: 'Q4 Master Verification Dossier',
        reportType: 'full_dossier',
        generatedAt: new Date().toISOString(),
        documentsAnalyzed: [
          { id: 'doc_1', title: 'Financial_Statement.xlsx', fileType: 'xlsx', pageCount: 1 },
          { id: 'doc_2', title: 'Contract_Agreement.docx', fileType: 'docx', pageCount: 4 },
        ],
        analysisScope: { documentCount: 2, runCount: 1 },
        methodology: 'Deterministic mathematical calculation and semantic embedding comparison.',
        executiveSummary: 'All statistical sums match the balance sheet within 0.00% variance.',
        findings: [
          {
            id: 'find_1',
            category: 'Math Validation',
            score: 1.0,
            page: 1,
            section: 'Balance Sheet',
            supportingPassages: [{ label: 'Row 14', text: 'Total Assets = $1,500,000' }],
            confidence: 1.0,
          },
        ],
        tablesAndCharts: [],
        limitations: ['Unaudited preliminary ledger.'],
        reviewNotes: 'Verified by autonomous agent.',
      };

      // 1. PDF
      const pdfExport = await reportService.generateExport(reportPayload, 'pdf');
      assert.equal(pdfExport.mimeType, 'application/pdf');
      assert.ok(Buffer.isBuffer(pdfExport.buffer));
      assert.ok(pdfExport.buffer.toString('latin1', 0, 5).startsWith('%PDF-'));

      // 2. DOCX
      const docxExport = await reportService.generateExport(reportPayload, 'docx');
      assert.equal(
        docxExport.mimeType,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      assert.ok(Buffer.isBuffer(docxExport.buffer));
      // Word documents are ZIP archives (magic bytes: PK)
      assert.equal(docxExport.buffer[0], 0x50);
      assert.equal(docxExport.buffer[1], 0x4b);

      // 3. XLSX
      const xlsxExport = await reportService.generateExport(reportPayload, 'xlsx');
      assert.equal(
        xlsxExport.mimeType,
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      assert.ok(Buffer.isBuffer(xlsxExport.buffer));
      assert.equal(xlsxExport.buffer[0], 0x50);
      assert.equal(xlsxExport.buffer[1], 0x4b);

      // 4. CSV (formula safe)
      const csvExport = await reportService.generateExport(reportPayload, 'csv');
      assert.equal(csvExport.mimeType, 'text/csv');
      assert.ok(typeof csvExport.buffer === 'string');
      assert.ok(csvExport.buffer.includes('Finding ID') && csvExport.buffer.includes('Category'));

      // 5. TXT
      const txtExport = await reportService.generateExport(reportPayload, 'txt');
      assert.equal(txtExport.mimeType, 'text/plain');
      assert.ok(typeof txtExport.buffer === 'string');
      assert.ok(txtExport.buffer.includes('Q4 Master Verification Dossier'));

      // 6. JSON
      const jsonExport = await reportService.generateExport(reportPayload, 'json');
      assert.equal(jsonExport.mimeType, 'application/json');
      const parsedJson = JSON.parse(jsonExport.buffer);
      assert.equal(parsedJson.title, 'Q4 Master Verification Dossier');

      // 7. HTML
      const htmlExport = await reportService.generateExport(reportPayload, 'html');
      assert.equal(htmlExport.mimeType, 'text/html');
      assert.ok(htmlExport.buffer.includes('<!DOCTYPE html>'));
      assert.ok(htmlExport.buffer.includes('Q4 Master Verification Dossier'));
    });
  });

  describe('4. Authoritative Express v1 Routes & Worker Pipeline', () => {
    let tokenA;
    let wsA;
    let tokenB;
    let wsB;
    let uploadedCsvDocId;
    let uploadedDocxDocId;

    before(async () => {
      // Guest A
      const resA = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s6_a' });
      tokenA = resA.body.data.token;
      wsA = resA.body.data.workspace.id;

      // Guest B (for tenant isolation)
      const resB = await apiJson('POST', '/api/v1/auth/guest', { installationId: 'inst_s6_b' });
      tokenB = resB.body.data.token;
      wsB = resB.body.data.workspace.id;

      // Upload CSV Document to Workspace A
      const csvContent = 'Region,Sales,Expenses\nNorth,500,200\nSouth,800,400\nEast,300,150';
      const upCsv = await uploadDirectDoc(tokenA, 'sales_data.csv', csvContent, 'text/csv');
      assert.ok(upCsv.status === 201 || upCsv.status === 202);
      uploadedCsvDocId = upCsv.data.document.id;

      // Upload DOCX Document to Workspace A
      const docxDoc = new DocxDocument({
        sections: [
          {
            children: [
              new Paragraph({
                children: [new TextRun('Contract terms and executive overview.')],
              }),
            ],
          },
        ],
      });
      const docxBuffer = await Packer.toBuffer(docxDoc);
      const upDocx = await uploadDirectDoc(
        tokenA,
        'contract.docx',
        docxBuffer,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      assert.ok(upDocx.status === 201 || upDocx.status === 202);
      uploadedDocxDocId = upDocx.data.document.id;
    });

    it('enforces quota indicators on GET /api/v1/quotas', async () => {
      const res = await apiJson('GET', '/api/v1/quotas', undefined, tokenA);
      assert.equal(res.status, 200);
      const q = res.body.data || res.body;
      assert.ok(q.policy);
      assert.equal(q.policy.dailyExcelLimit, 2);
      assert.equal(q.policy.dailyConversionLimit, 3);
      assert.equal(q.policy.dailyReportLimit, 3);
      assert.ok(q.usage);
      assert.equal(q.usage.excelAnalyses, 0);
      assert.equal(q.usage.conversions, 0);
      assert.equal(q.usage.reports, 0);
    });

    it('processes spreadsheet analysis through worker and exposes results', async () => {
      // 1. Submit analysis
      const postRes = await apiJson(
        'POST',
        '/api/v1/spreadsheet-analyses',
        { documentId: uploadedCsvDocId, analysisType: 'full' },
        tokenA
      );
      assert.equal(postRes.status, 202);
      const postData = postRes.body.data || postRes.body;
      const analysisId = postData.analysis.id;
      const jobId = postData.job.id;
      assert.ok(analysisId);
      assert.ok(jobId);

      // 2. Worker executes job
      const drained = await drainUntilJob(jobId);
      assert.ok(drained, 'Worker must drain spreadsheet analysis job');

      // 3. GET /api/v1/spreadsheet-analyses/:id
      const getRes = await apiJson('GET', `/api/v1/spreadsheet-analyses/${analysisId}`, undefined, tokenA);
      assert.equal(getRes.status, 200);
      const getData = getRes.body.data || getRes.body;
      const analysis = getData.analysis || getData;
      assert.equal(analysis.status, 'completed');
      const stats = analysis.deterministic_stats || analysis.deterministicStats;
      assert.ok(stats);
      assert.ok(stats.totalRowCount >= 3);
      assert.ok((analysis.chart_specs || analysis.chartSpecs).length > 0);

      // 4. Safe CSV export
      const exportRes = await fetch(`${baseUrl}/api/v1/spreadsheet-analyses/${analysisId}/export?format=csv`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(exportRes.status, 200);
      assert.ok(exportRes.headers.get('content-type').startsWith('text/csv'));
      const csvBody = await exportRes.text();
      assert.ok(csvBody.includes('Region'));

      // 5. Cross-tenant isolation: Workspace B cannot read Workspace A analysis
      const tenantRes = await apiJson('GET', `/api/v1/spreadsheet-analyses/${analysisId}`, undefined, tokenB);
      assert.ok(tenantRes.status === 403 || tenantRes.status === 404);
    });

    it('processes file conversion through worker and allows secure download', async () => {
      // 1. Submit DOCX -> TXT conversion
      const postRes = await apiJson(
        'POST',
        '/api/v1/conversions',
        { sourceDocumentId: uploadedDocxDocId, targetFormat: 'txt' },
        tokenA
      );
      assert.equal(postRes.status, 202);
      const postData = postRes.body.data || postRes.body;
      const conversionId = postData.conversion.id;
      const jobId = postData.job.id;
      assert.ok(conversionId);
      assert.ok(jobId);

      // 2. Drain worker
      const drained = await drainUntilJob(jobId);
      assert.ok(drained, 'Worker must drain conversion job');

      // 3. Check status
      const getRes = await apiJson('GET', `/api/v1/conversions/${conversionId}`, undefined, tokenA);
      assert.equal(getRes.status, 200);
      const getData = getRes.body.data || getRes.body;
      const conversion = getData.conversion || getData;
      assert.equal(conversion.status, 'completed');

      // 4. Download converted file
      const downloadRes = await fetch(`${baseUrl}/api/v1/conversions/${conversionId}/download`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(downloadRes.status, 200);
      const outputText = await downloadRes.text();
      assert.ok(outputText.includes('Contract terms'));

      // 5. Cross-tenant isolation: Workspace B cannot download Workspace A conversion
      const crossDownload = await fetch(`${baseUrl}/api/v1/conversions/${conversionId}/download`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert.ok(crossDownload.status === 403 || crossDownload.status === 404);
    });

    it('compiles evidence report, exposes multi-format exports, and blocks tenant leakage', async () => {
      // 1. Create Report
      const postRes = await apiJson(
        'POST',
        '/api/v1/reports',
        {
          title: 'Live Integration Evidence Report',
          reportType: 'full_dossier',
          sourceDocumentIds: [uploadedCsvDocId, uploadedDocxDocId],
          reviewNotes: 'Strict tenant test verified.',
        },
        tokenA
      );
      assert.equal(postRes.status, 201);
      const postData = postRes.body.data || postRes.body;
      const report = postData.report || postData;
      const reportId = report.id;
      assert.ok(reportId);
      assert.equal(report.status, 'completed');

      // 2. Export PDF
      const exportPdf = await fetch(`${baseUrl}/api/v1/reports/${reportId}/export?format=pdf`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(exportPdf.status, 200);
      assert.equal(exportPdf.headers.get('content-type'), 'application/pdf');
      const pdfBlob = await exportPdf.arrayBuffer();
      assert.ok(pdfBlob.byteLength > 100);

      // 3. Export XLSX
      const exportXlsx = await fetch(`${baseUrl}/api/v1/reports/${reportId}/export?format=xlsx`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert.equal(exportXlsx.status, 200);
      assert.equal(
        exportXlsx.headers.get('content-type'),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );

      // 4. Cross-tenant check: Workspace B cannot read or export Workspace A report
      const crossGet = await apiJson('GET', `/api/v1/reports/${reportId}`, undefined, tokenB);
      assert.ok(crossGet.status === 403 || crossGet.status === 404);
    });

    it('surfaces workspace jobs via GET /api/v1/jobs with tenant isolation', async () => {
      const resA = await apiJson('GET', '/api/v1/jobs?status=all', undefined, tokenA);
      assert.equal(resA.status, 200);
      const dataA = resA.body.data || resA.body;
      const jobsA = dataA.jobs || [];
      assert.ok(jobsA.length >= 2);
      assert.ok(jobsA.every((j) => j.status === 'completed' || j.status === 'succeeded' || j.status === 'queued'));

      // Check durationMs and targetResource populated
      const completedJob = jobsA.find((j) => j.status === 'completed' || j.status === 'succeeded');
      assert.ok(completedJob);
      assert.ok(completedJob.durationMs !== undefined);

      // Workspace B should see 0 jobs
      const resB = await apiJson('GET', '/api/v1/jobs?status=all', undefined, tokenB);
      assert.equal(resB.status, 200);
      const dataB = resB.body.data || resB.body;
      const jobsB = dataB.jobs || [];
      assert.equal(jobsB.length, 0);
    });

    it('enforces daily guest quota limit and returns 429 QUOTA_EXCEEDED when exceeded', async () => {
      // Excel limit for guest is 2/day.
      // Run analysis 1:
      const res1 = await apiJson(
        'POST',
        '/api/v1/spreadsheet-analyses',
        { documentId: uploadedCsvDocId },
        tokenA
      );
      assert.equal(res1.status, 202);

      // Run analysis 2 (reaches limit of 2):
      const res2 = await apiJson(
        'POST',
        '/api/v1/spreadsheet-analyses',
        { documentId: uploadedCsvDocId },
        tokenA
      );
      assert.equal(res2.status, 202);

      // Run analysis 3 (exceeds budget of 2):
      const res3 = await apiJson(
        'POST',
        '/api/v1/spreadsheet-analyses',
        { documentId: uploadedCsvDocId },
        tokenA
      );
      assert.equal(res3.status, 429);
      assert.ok(res3.body.error.code === 'QUOTA_EXCEEDED' || res3.body.error.code === 'GUEST_QUOTA_EXCEEDED');
      assert.ok(res3.body.error.message.includes('excel_analyses') || res3.body.error.message.includes('Daily quota reached'));
    });
  });
});
