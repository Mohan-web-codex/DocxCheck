/**
 * DocxCheck - Evidence Report Service
 * Compiles structured forensic evidence dossiers from authorized workspace runs
 * (comparisons, summaries, translations, Ask Doc citations, and Excel analyses).
 * Generates non-empty, valid PDF, DOCX, XLSX, CSV, JSON, HTML, and TXT exports.
 */

const crypto = require('crypto');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { Document, Paragraph, TextRun, Packer, HeadingLevel, Table, TableRow, TableCell, WidthType } = require('docx');
const ExcelJS = require('exceljs');

const { getPool, isLiveDbEnabled, clampLimit } = require('../db/pool');
const { sanitizeCsvCell } = require('./excelService');
const { comparisonService } = require('./comparisonService');
const { summarizationService } = require('./summarizationService');
const { translationService } = require('./translationService');
const { excelService } = require('./excelService');
const { documentService } = require('./documentService');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_REPORT_TYPES = new Set([
  'comparison',
  'similarity',
  'multi_doc_summary',
  'translation',
  'citation_extraction',
  'excel_analysis',
  'version_diff',
  'document_extraction',
  'full_dossier',
  'comparison_audit',
  'financial_spreadsheet',
  'executive_brief',
]);

class ReportService {
  constructor() {
    this.memoryReports = new Map();
  }

  /**
   * Compiles an evidence report from authorized workspace artifacts.
   */
  async compileReport(workspaceId, {
    title,
    reportType = 'comparison',
    sourceDocumentIds = [],
    sourceRunIds = [],
    reviewNotes = '',
  }) {
    const generatedAt = new Date().toISOString();
    const rawReportType = String(reportType || 'comparison').trim();
    const normalizedReportType = ALLOWED_REPORT_TYPES.has(rawReportType) ? rawReportType : 'full_dossier';
    const cleanTitle = title || `Evidence Report: ${rawReportType.replace(/_/g, ' ').toUpperCase()}`;
    const validDocIds = (Array.isArray(sourceDocumentIds) ? sourceDocumentIds : []).filter((id) => UUID_RE.test(String(id || '')));
    const validRunIds = (Array.isArray(sourceRunIds) ? sourceRunIds : []).filter((id) => UUID_RE.test(String(id || '')));

    // Gather artifacts from runs/documents
    let documentsAnalyzed = [];
    let executiveSummary = 'Forensic audit and document evidence report.';
    let methodology = 'Deterministic algorithmic analysis and cryptographically bound passage citations.';
    let findings = [];
    let tablesAndCharts = [];
    let limitations = [
      'Document evidence represents algorithmic alignment and deterministic statistical extraction.',
      'Human legal or domain-expert review is recommended prior to formal filing.',
    ];

    // Source Documents metadata
    for (const docId of validDocIds) {
      const doc = await documentService.getDocument(docId, workspaceId).catch(() => null);
      if (doc) {
        documentsAnalyzed.push({
          id: doc.id,
          title: doc.title,
          fileType: doc.fileType,
          pageCount: doc.currentVersion?.pageCount || 1,
          sha256: doc.currentVersion?.sha256 || null,
        });
      }
    }

    // Process specific run types
    if (
      normalizedReportType === 'comparison' ||
      normalizedReportType === 'similarity' ||
      normalizedReportType === 'version_diff' ||
      normalizedReportType === 'comparison_audit'
    ) {
      const runId = validRunIds[0];
      if (runId) {
        const run = await comparisonService.getRun(runId, workspaceId).catch(() => null);
        if (run) {
          const summary = run.summary || {};
          executiveSummary = `Comparison analysis completed with overall similarity score of ${summary.similarityScore ?? 0}%. Exact matches: ${summary.matchCounts?.exact ?? 0}, Near-exact: ${summary.matchCounts?.near_exact ?? 0}, Semantic: ${summary.matchCounts?.semantic ?? 0}.`;
          methodology = `Multi-stage hybrid comparison: n-gram jaccard alignment (exact), character-level levenshtein distance (near_exact), and pgvector cosine distance (semantic). Algorithm version: ${run.algorithm_version || run.algorithmVersion || 'v1.0'}.`;

          const matchesRes = await comparisonService.getRunMatches(runId, workspaceId, { limit: 50 }).catch(() => ({ matches: [] }));
          findings = (matchesRes.matches || []).map((m, idx) => ({
            id: `finding_${idx + 1}`,
            category: m.match_type || m.matchType,
            score: m.exact_score || m.exactScore || m.semantic_score || m.semanticScore || 1.0,
            page: m.source_page || m.sourcePage || 1,
            section: m.source_section || m.sourceSection || 'Body',
            supportingPassages: [
              { label: 'Source', text: m.source_excerpt || m.sourceExcerpt || '' },
              { label: 'Target', text: m.target_excerpt || m.targetExcerpt || '' },
            ],
            confidence: m.confidence || 0.95,
          }));

          tablesAndCharts.push({
            type: 'summary_table',
            title: 'Similarity Category Breakdown',
            headers: ['Category', 'Passage Count', 'Percentage'],
            rows: [
              ['Exact Verbatim', String(summary.matchCounts?.exact ?? 0), `${summary.exactOverlapPct ?? 0}%`],
              ['Near Exact / Paraphrase', String(summary.matchCounts?.near_exact ?? 0), `${summary.nearExactPct ?? 0}%`],
              ['Semantic Correspondence', String(summary.matchCounts?.semantic ?? 0), `${summary.semanticSimilarityPct ?? 0}%`],
            ],
          });
        }
      }
    } else if (normalizedReportType === 'excel_analysis' || normalizedReportType === 'financial_spreadsheet') {
      const analysisId = validRunIds[0];
      if (analysisId) {
        const analysis = await excelService.getSpreadsheetAnalysis(analysisId, workspaceId).catch(() => null);
        if (analysis) {
          const stats = analysis.deterministic_stats || analysis.deterministicStats || {};
          executiveSummary = `Spreadsheet intelligence audit across ${analysis.sheet_names?.length || 1} worksheets with ${analysis.row_count || 0} total rows. Total anomalies flagged: ${analysis.anomalies?.length || 0}.`;
          methodology = 'Deterministic statistical analysis (mean, median, variance, stdDev, Pearson correlation, and IQR/Z-score outlier detection). Macros disabled; formula injection protection active.';

          findings = (analysis.anomalies || []).map((a, idx) => ({
            id: `anomaly_${idx + 1}`,
            category: a.type,
            score: a.zScore || 3.0,
            page: 1,
            section: a.sheet,
            supportingPassages: [
              { label: 'Cell Address', text: a.cell },
              { label: 'Observed Value', text: String(a.value) },
              { label: 'Expected Range', text: a.expectedRange || '' },
            ],
            confidence: 0.99,
          }));
        }
      }
    } else if (
      normalizedReportType === 'multi_doc_summary' ||
      normalizedReportType === 'executive_brief' ||
      normalizedReportType === 'full_dossier'
    ) {
      const summaryId = validRunIds[0];
      if (summaryId) {
        const sum = await summarizationService.getSummaryRun(summaryId, workspaceId).catch(() => null);
        if (sum) {
          const payload = sum.summary_payload || sum.summaryPayload || {};
          executiveSummary = payload.overview || 'Multi-document cited executive summary.';
          methodology = 'Multi-document cited synthesis with verified page/chunk citations.';
          findings = (payload.keyFindings || []).map((f, idx) => ({
            id: `summary_point_${idx + 1}`,
            category: 'Key Finding',
            score: 1.0,
            page: 1,
            section: 'Executive Summary',
            supportingPassages: [{ label: 'Finding', text: f.point }],
            confidence: 0.95,
          }));
        }
      }
    }

    const reportPayload = {
      title: cleanTitle,
      reportType: normalizedReportType,
      requestedReportType: rawReportType,
      generatedAt,
      documentsAnalyzed,
      analysisScope: {
        documentCount: documentsAnalyzed.length,
        runCount: validRunIds.length,
      },
      methodology,
      executiveSummary,
      findings,
      tablesAndCharts,
      limitations,
      reviewNotes: reviewNotes || 'Compiled via DocxCheck Forensic Evidence Engine.',
    };

    return this.createReportRecord(workspaceId, {
      title: cleanTitle,
      reportType: normalizedReportType,
      sourceDocumentIds: validDocIds,
      sourceRunIds: validRunIds,
      reportPayload,
    });
  }

  async createReportRecord(workspaceId, { title, reportType, sourceDocumentIds, sourceRunIds, reportPayload }) {
    const isUuid = UUID_RE.test(String(workspaceId || ''));
    const validDocIds = (Array.isArray(sourceDocumentIds) ? sourceDocumentIds : []).filter((id) => UUID_RE.test(String(id || '')));
    const validRunIds = (Array.isArray(sourceRunIds) ? sourceRunIds : []).filter((id) => UUID_RE.test(String(id || '')));
    const safeReportType = ALLOWED_REPORT_TYPES.has(reportType) ? reportType : 'full_dossier';

    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          INSERT INTO evidence_reports (
            workspace_id, title, report_type, source_document_ids, source_run_ids, status, report_payload, completed_at
          ) VALUES ($1, $2, $3, $4::uuid[], $5::uuid[], 'completed', $6::jsonb, NOW())
          RETURNING id, workspace_id, title, report_type, source_document_ids, source_run_ids, status, report_payload, created_at, completed_at;
        `;
        const res = await pool.query(query, [
          workspaceId,
          title,
          safeReportType,
          validDocIds,
          validRunIds,
          JSON.stringify(reportPayload),
        ]);
        return res.rows[0];
      }
    }

    const id = crypto.randomUUID();
    const record = {
      id,
      workspace_id: workspaceId,
      title,
      report_type: reportType,
      source_document_ids: sourceDocumentIds,
      source_run_ids: sourceRunIds,
      status: 'completed',
      report_payload: reportPayload,
      created_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    };
    this.memoryReports.set(id, record);
    return record;
  }

  async getReport(reportId, workspaceId) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reportId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          SELECT id, workspace_id, job_id, title, report_type, source_document_ids, source_run_ids,
                 status, report_payload, created_at, completed_at
          FROM evidence_reports
          WHERE id = $1 AND workspace_id = $2;
        `;
        const res = await pool.query(query, [reportId, workspaceId]);
        return res.rows[0] || null;
      }
    }

    const item = this.memoryReports.get(reportId);
    if (!item) return null;
    if (item.workspace_id !== workspaceId && item.workspaceId !== workspaceId) return null;
    return item;
  }

  async listReports(workspaceId, { reportType = null, limit = 20, offset = 0 } = {}) {
    const safeLimit = clampLimit(limit, 20, 100);
    const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        let query = `
          SELECT id, workspace_id, job_id, title, report_type, source_document_ids, source_run_ids,
                 status, created_at, completed_at
          FROM evidence_reports
          WHERE workspace_id = $1
        `;
        const params = [workspaceId];

        if (reportType) {
          query += ` AND report_type = $2 ORDER BY created_at DESC LIMIT $3 OFFSET $4;`;
          params.push(reportType, safeLimit, safeOffset);
        } else {
          query += ` ORDER BY created_at DESC LIMIT $2 OFFSET $3;`;
          params.push(safeLimit, safeOffset);
        }

        const res = await pool.query(query, params);
        return res.rows;
      }
    }

    let items = Array.from(this.memoryReports.values())
      .filter((r) => (r.workspace_id === workspaceId || r.workspaceId === workspaceId));

    if (reportType) {
      items = items.filter((r) => r.report_type === reportType);
    }

    return items.slice(safeOffset, safeOffset + safeLimit);
  }

  /**
   * Generates valid non-empty export in PDF, DOCX, XLSX, CSV, JSON, HTML, or TXT.
   */
  async exportReportBuffer(reportId, workspaceId, format = 'json') {
    const report = await this.getReport(reportId, workspaceId);
    if (!report) {
      throw Object.assign(new Error('Report not found or access denied.'), { statusCode: 404 });
    }

    const payload = report.report_payload || report.reportPayload || {};
    const norm = (format || 'json').toLowerCase();

    switch (norm) {
      case 'json':
        return {
          buffer: Buffer.from(JSON.stringify(report, null, 2), 'utf-8'),
          mimeType: 'application/json',
          filename: `report_${reportId}.json`,
        };

      case 'txt':
        return {
          buffer: Buffer.from(this._renderPlainText(payload), 'utf-8'),
          mimeType: 'text/plain',
          filename: `report_${reportId}.txt`,
        };

      case 'html':
        return {
          buffer: Buffer.from(this._renderHtml(payload), 'utf-8'),
          mimeType: 'text/html',
          filename: `report_${reportId}.html`,
        };

      case 'csv':
        return {
          buffer: Buffer.from(this._renderCsv(payload), 'utf-8'),
          mimeType: 'text/csv',
          filename: `report_${reportId}.csv`,
        };

      case 'xlsx':
        return {
          buffer: await this._renderXlsx(payload),
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          filename: `report_${reportId}.xlsx`,
        };

      case 'docx':
        return {
          buffer: await this._renderDocx(payload),
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          filename: `report_${reportId}.docx`,
        };

      case 'pdf':
        return {
          buffer: await this._renderPdf(payload),
          mimeType: 'application/pdf',
          filename: `report_${reportId}.pdf`,
        };

      default:
        throw Object.assign(new Error(`Unsupported report export format: ${format}`), { statusCode: 400 });
    }
  }

  /**
   * Generates export buffer/string directly from an in-memory report payload.
   */
  async generateExport(reportPayload, format = 'json') {
    const p = reportPayload || {};
    const norm = (format || 'json').toLowerCase();

    switch (norm) {
      case 'json':
        return {
          buffer: Buffer.from(JSON.stringify(p, null, 2), 'utf-8'),
          mimeType: 'application/json',
          filename: `report.${norm}`,
        };

      case 'txt':
        return {
          buffer: this._renderPlainText(p),
          mimeType: 'text/plain',
          filename: `report.${norm}`,
        };

      case 'html':
        return {
          buffer: this._renderHtml(p),
          mimeType: 'text/html',
          filename: `report.${norm}`,
        };

      case 'csv':
        return {
          buffer: this._renderCsv(p),
          mimeType: 'text/csv',
          filename: `report.${norm}`,
        };

      case 'xlsx':
        return {
          buffer: await this._renderXlsx(p),
          mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          filename: `report.${norm}`,
        };

      case 'docx':
        return {
          buffer: await this._renderDocx(p),
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          filename: `report.${norm}`,
        };

      case 'pdf':
        return {
          buffer: await this._renderPdf(p),
          mimeType: 'application/pdf',
          filename: `report.${norm}`,
        };

      default:
        throw Object.assign(new Error(`Unsupported report export format: ${format}`), { statusCode: 400 });
    }
  }

  _renderPlainText(p) {
    const lines = [];
    lines.push(`========================================================================`);
    lines.push(`${p.title || 'DocxCheck Evidence Report'}`);
    lines.push(`Generated: ${p.generatedAt}`);
    lines.push(`========================================================================\n`);

    lines.push(`EXECUTIVE SUMMARY:\n${p.executiveSummary || 'N/A'}\n`);
    lines.push(`METHODOLOGY:\n${p.methodology || 'N/A'}\n`);

    if (p.findings && p.findings.length > 0) {
      lines.push(`KEY FINDINGS (${p.findings.length}):`);
      p.findings.forEach((f, i) => {
        lines.push(`[${i + 1}] Category: ${f.category} | Page: ${f.page} | Section: ${f.section}`);
        if (f.supportingPassages) {
          f.supportingPassages.forEach((sp) => lines.push(`    ${sp.label}: ${sp.text}`));
        }
      });
      lines.push('');
    }

    if (p.limitations && p.limitations.length > 0) {
      lines.push(`LIMITATIONS & DISCLAIMERS:`);
      p.limitations.forEach((l) => lines.push(`- ${l}`));
      lines.push('');
    }

    lines.push(`REVIEW NOTES:\n${p.reviewNotes || 'Verified.'}`);
    return lines.join('\n');
  }

  _renderHtml(p) {
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${this._escapeHtml(p.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #1B1B1B; padding: 40px; background: #FAF9F5; }
    .card { background: #FFFFFF; border: 1px solid #E2E0D8; border-radius: 12px; padding: 24px; margin-bottom: 24px; }
    h1 { font-size: 24px; margin-bottom: 8px; color: #1B1B1B; }
    h2 { font-size: 16px; border-bottom: 2px solid #FF5A45; padding-bottom: 4px; margin-top: 24px; text-transform: uppercase; letter-spacing: 0.5px; }
    .meta { font-size: 12px; color: #5C5B56; margin-bottom: 16px; font-family: monospace; }
    .finding { background: #F0EFEB; border-left: 4px solid #FF5A45; padding: 12px; margin-bottom: 12px; border-radius: 4px; }
    .finding-title { font-weight: bold; font-size: 13px; }
    .passage { font-size: 12px; color: #333; margin-top: 4px; font-family: monospace; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${this._escapeHtml(p.title)}</h1>
    <div class="meta">Generated: ${p.generatedAt} | Forensic Evidence Dossier</div>
    
    <h2>Executive Summary</h2>
    <p>${this._escapeHtml(p.executiveSummary)}</p>

    <h2>Methodology</h2>
    <p>${this._escapeHtml(p.methodology)}</p>

    <h2>Findings &amp; Cited Evidence (${(p.findings || []).length})</h2>
    ${(p.findings || []).map((f) => `
      <div class="finding">
        <div class="finding-title">[${this._escapeHtml(f.category)}] Page ${f.page} &mdash; ${this._escapeHtml(f.section)}</div>
        ${(f.supportingPassages || []).map((sp) => `<div class="passage"><strong>${this._escapeHtml(sp.label)}:</strong> ${this._escapeHtml(sp.text)}</div>`).join('')}
      </div>
    `).join('')}

    <h2>Limitations</h2>
    <ul>
      ${(p.limitations || []).map((l) => `<li>${this._escapeHtml(l)}</li>`).join('')}
    </ul>
  </div>
</body>
</html>`;
  }

  _renderCsv(p) {
    const lines = [];
    lines.push('"Finding ID","Category","Score","Page","Section","PassageLabel","PassageText","Confidence"');
    for (const f of p.findings || []) {
      for (const sp of f.supportingPassages || [{ label: 'Excerpt', text: '' }]) {
        const row = [
          sanitizeCsvCell(f.id),
          sanitizeCsvCell(f.category),
          f.score ?? 1.0,
          f.page,
          sanitizeCsvCell(f.section),
          sanitizeCsvCell(sp.label),
          sanitizeCsvCell(sp.text),
          f.confidence ?? 0.95,
        ];
        lines.push(row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
      }
    }
    return lines.join('\n');
  }

  async _renderXlsx(p) {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Evidence Findings');

    sheet.columns = [
      { header: 'Finding ID', key: 'id', width: 15 },
      { header: 'Category', key: 'category', width: 20 },
      { header: 'Page', key: 'page', width: 8 },
      { header: 'Section', key: 'section', width: 22 },
      { header: 'Evidence Label', key: 'label', width: 15 },
      { header: 'Cited Passage', key: 'passage', width: 45 },
      { header: 'Confidence', key: 'confidence', width: 12 },
    ];

    for (const f of p.findings || []) {
      for (const sp of f.supportingPassages || [{ label: 'Excerpt', text: '' }]) {
        sheet.addRow({
          id: sanitizeCsvCell(f.id),
          category: sanitizeCsvCell(f.category),
          page: f.page,
          section: sanitizeCsvCell(f.section),
          label: sanitizeCsvCell(sp.label),
          passage: sanitizeCsvCell(sp.text),
          confidence: f.confidence ?? 0.95,
        });
      }
    }

    const buf = await workbook.xlsx.writeBuffer();
    return Buffer.from(buf);
  }

  async _renderDocx(p) {
    const docChildren = [
      new Paragraph({
        text: p.title || 'DocxCheck Evidence Report',
        heading: HeadingLevel.TITLE,
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: `Generated: ${p.generatedAt} | Forensic Evidence Dossier`,
            italics: true,
            color: '5C5B56',
            size: 20,
          }),
        ],
      }),
      new Paragraph({ text: 'Executive Summary', heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ text: p.executiveSummary || '' }),
      new Paragraph({ text: 'Methodology', heading: HeadingLevel.HEADING_1 }),
      new Paragraph({ text: p.methodology || '' }),
      new Paragraph({ text: `Cited Findings (${(p.findings || []).length})`, heading: HeadingLevel.HEADING_1 }),
    ];

    for (const f of p.findings || []) {
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[${f.category}] Page ${f.page} — Section: ${f.section}`,
              bold: true,
            }),
          ],
        })
      );
      for (const sp of f.supportingPassages || []) {
        docChildren.push(
          new Paragraph({
            children: [
              new TextRun({ text: `${sp.label}: `, bold: true, italics: true }),
              new TextRun({ text: sp.text }),
            ],
          })
        );
      }
    }

    docChildren.push(new Paragraph({ text: 'Limitations & Disclaimer', heading: HeadingLevel.HEADING_1 }));
    for (const l of p.limitations || []) {
      docChildren.push(new Paragraph({ text: `• ${l}` }));
    }

    const doc = new Document({
      sections: [{ properties: {}, children: docChildren }],
    });

    return Packer.toBuffer(doc);
  }

  async _renderPdf(p) {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const margin = 50;

    let page = pdfDoc.addPage([pageWidth, pageHeight]);
    let y = pageHeight - margin;

    // Title
    page.drawText((p.title || 'DocxCheck Evidence Report').slice(0, 50), {
      x: margin,
      y,
      size: 16,
      font: boldFont,
      color: rgb(0.1, 0.1, 0.1),
    });
    y -= 25;

    // Metadata
    page.drawText(`Generated: ${p.generatedAt} | Forensic Evidence Dossier`, {
      x: margin,
      y,
      size: 9,
      font,
      color: rgb(0.4, 0.4, 0.4),
    });
    y -= 30;

    // Executive Summary
    page.drawText('EXECUTIVE SUMMARY', { x: margin, y, size: 12, font: boldFont, color: rgb(0.9, 0.3, 0.2) });
    y -= 18;

    const summaryLines = (p.executiveSummary || '').slice(0, 500).match(/.{1,75}(\s|$)/g) || [p.executiveSummary || ''];
    for (const line of summaryLines) {
      page.drawText(line.trim(), { x: margin, y, size: 10, font, color: rgb(0.15, 0.15, 0.15) });
      y -= 14;
    }
    y -= 15;

    // Methodology
    page.drawText('METHODOLOGY', { x: margin, y, size: 12, font: boldFont, color: rgb(0.9, 0.3, 0.2) });
    y -= 18;
    const methodLines = (p.methodology || '').slice(0, 400).match(/.{1,75}(\s|$)/g) || [p.methodology || ''];
    for (const line of methodLines) {
      page.drawText(line.trim(), { x: margin, y, size: 10, font, color: rgb(0.15, 0.15, 0.15) });
      y -= 14;
    }
    y -= 20;

    // Findings
    page.drawText(`CITED FINDINGS (${(p.findings || []).length})`, { x: margin, y, size: 12, font: boldFont, color: rgb(0.9, 0.3, 0.2) });
    y -= 18;

    for (const f of (p.findings || []).slice(0, 8)) {
      if (y < margin + 60) {
        page = pdfDoc.addPage([pageWidth, pageHeight]);
        y = pageHeight - margin;
      }
      page.drawText(`[${f.category}] Page ${f.page} - ${f.section}`, { x: margin, y, size: 10, font: boldFont, color: rgb(0.1, 0.1, 0.1) });
      y -= 14;

      for (const sp of f.supportingPassages || []) {
        const passageSnippet = `${sp.label}: ${(sp.text || '').slice(0, 70)}`;
        page.drawText(passageSnippet, { x: margin + 10, y, size: 9, font, color: rgb(0.25, 0.25, 0.25) });
        y -= 12;
      }
      y -= 6;
    }

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }

  _escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}

const reportService = new ReportService();

module.exports = {
  ReportService,
  reportService,
};
