/**
 * DocxCheck - Deterministic File Converter Service
 * Pure-JS multi-format file conversion engine without OS-level LibreOffice or Python binaries.
 * Preserves original file immutability, writes converted artifacts to private storage,
 * sanitizes against CSV formula injection, and attaches explicit layout approximation warnings.
 */

const crypto = require('crypto');
const stream = require('stream');
const AdmZip = require('adm-zip');
const ExcelJS = require('exceljs');
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
const { Document, Paragraph, TextRun, Packer, HeadingLevel } = require('docx');

const { getPool, isLiveDbEnabled, clampLimit } = require('../db/pool');
const { storageService } = require('./storageService');
const { extractionService } = require('./extractionService');
const { sanitizeCsvCell } = require('./excelService');

const SUPPORTED_CONVERSIONS = new Set([
  'docx->txt',
  'docx->html',
  'docx->pdf',
  'pdf->txt',
  'pdf->docx',
  'xlsx->csv',
  'csv->xlsx',
  'md->html',
  'md->docx',
  'md->pdf',
  'html->txt',
  'html->docx',
  'txt->pdf',
  'txt->docx',
]);

const MIME_MAP = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
  html: 'text/html',
  md: 'text/markdown',
  json: 'application/json',
};

class ConverterService {
  constructor() {
    this.memoryJobs = new Map();
  }

  isSupportedPair(sourceFormat, targetFormat) {
    const key = `${(sourceFormat || '').toLowerCase()}->${(targetFormat || '').toLowerCase()}`;
    return SUPPORTED_CONVERSIONS.has(key);
  }

  /**
   * Alias for convert.
   */
  async convertDocument(buffer, { sourceFormat, targetFormat, options = {} } = {}) {
    return this.convert({ buffer, sourceFormat, targetFormat, options });
  }

  /**
   * Core pure-JS deterministic conversion engine.
   */
  async convert({ buffer, sourceFormat, targetFormat, options = {} }) {
    if (!buffer || buffer.length === 0) {
      throw Object.assign(new Error('Cannot convert zero-byte file.'), { statusCode: 422, code: 'EMPTY_FILE' });
    }

    const src = (sourceFormat || '').toLowerCase().replace('.', '');
    const tgt = (targetFormat || '').toLowerCase().replace('.', '');
    const pair = `${src}->${tgt}`;

    if (!SUPPORTED_CONVERSIONS.has(pair)) {
      throw Object.assign(
        new Error(`Unsupported conversion pair: ${src.toUpperCase()} to ${tgt.toUpperCase()}.`),
        { statusCode: 400, code: 'UNSUPPORTED_CONVERSION' }
      );
    }

    const warnings = [];

    // PDF -> DOCX layout approximation disclaimer per Master Product Specification
    if (src === 'pdf' && tgt === 'docx') {
      warnings.push('Complex PDF layouts use approximate structural reconstruction; verify formatting before final use.');
    }

    let outputBuffer;

    switch (pair) {
      case 'docx->txt':
        outputBuffer = await this._docxToTxt(buffer);
        break;
      case 'docx->html':
        outputBuffer = await this._docxToHtml(buffer);
        break;
      case 'docx->pdf':
        outputBuffer = await this._docxToPdf(buffer);
        break;
      case 'pdf->txt':
        outputBuffer = await this._pdfToTxt(buffer, options);
        break;
      case 'pdf->docx':
        outputBuffer = await this._pdfToDocx(buffer, options);
        break;
      case 'xlsx->csv':
        outputBuffer = await this._xlsxToCsv(buffer);
        break;
      case 'csv->xlsx':
        outputBuffer = await this._csvToXlsx(buffer);
        break;
      case 'md->html':
        outputBuffer = await this._mdToHtml(buffer);
        break;
      case 'md->docx':
        outputBuffer = await this._mdToDocx(buffer);
        break;
      case 'md->pdf':
        outputBuffer = await this._mdToPdf(buffer);
        break;
      case 'html->txt':
        outputBuffer = await this._htmlToTxt(buffer);
        break;
      case 'html->docx':
        outputBuffer = await this._htmlToDocx(buffer);
        break;
      case 'txt->pdf':
        outputBuffer = await this._txtToPdf(buffer);
        break;
      case 'txt->docx':
        outputBuffer = await this._txtToDocx(buffer);
        break;
      default:
        throw Object.assign(new Error(`Conversion handler for ${pair} not implemented`), { statusCode: 500 });
    }

    return {
      buffer: outputBuffer,
      mimeType: MIME_MAP[tgt] || 'application/octet-stream',
      targetFormat: tgt,
      sizeBytes: outputBuffer.length,
      warnings,
    };
  }

  // --- Handlers for Individual Formats ---

  async _docxToTxt(buffer) {
    const extracted = await extractionService.extractFromDocx(buffer);
    return Buffer.from(extracted.fullText, 'utf-8');
  }

  async _docxToHtml(buffer) {
    const zip = new AdmZip(buffer);
    const docEntry = zip.getEntries().find((e) => e.entryName === 'word/document.xml');
    if (!docEntry) throw new Error('Invalid DOCX: missing word/document.xml');

    const xml = zip.readAsText(docEntry);
    const rawParas = xml.split(/<\/w:p>/);
    const htmlParas = [];

    for (const pXml of rawParas) {
      const text = pXml
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .trim();

      if (text) {
        htmlParas.push(`<p>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`);
      }
    }

    const html = `<!DOCTYPE html>\n<html>\n<head><meta charset="utf-8"><title>Converted Document</title></head>\n<body>\n${htmlParas.join('\n')}\n</body>\n</html>`;
    return Buffer.from(html, 'utf-8');
  }

  async _docxToPdf(buffer) {
    const extracted = await extractionService.extractFromDocx(buffer);
    return this._renderTextToPdf(extracted.fullText, 'Document');
  }

  async _pdfToTxt(buffer, options = {}) {
    const extracted = await extractionService.extractFromPdf(buffer);
    let pages = extracted.pages || [];

    if (options.pageRange) {
      pages = this._filterPagesByRange(pages, options.pageRange);
    }

    const text = pages.map((p) => `--- Page ${p.pageNumber} ---\n${p.rawText}`).join('\n\n');
    return Buffer.from(text, 'utf-8');
  }

  async _pdfToDocx(buffer, options = {}) {
    const extracted = await extractionService.extractFromPdf(buffer);
    let pages = extracted.pages || [];

    if (options.pageRange) {
      pages = this._filterPagesByRange(pages, options.pageRange);
    }

    const docChildren = [];
    docChildren.push(
      new Paragraph({
        children: [
          new TextRun({
            text: 'Reconstructed Document from PDF (Approximate Structural Layout)',
            bold: true,
            size: 28,
          }),
        ],
        heading: HeadingLevel.HEADING_1,
      })
    );

    for (const page of pages) {
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[Page ${page.pageNumber}]`,
              italics: true,
              color: '5C5B56',
              size: 20,
            }),
          ],
        })
      );

      const lines = (page.rawText || '').split('\n');
      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed) {
          docChildren.push(
            new Paragraph({
              children: [new TextRun({ text: trimmed, size: 22 })],
            })
          );
        }
      }
    }

    const doc = new Document({
      sections: [{ properties: {}, children: docChildren }],
    });

    return Packer.toBuffer(doc);
  }

  async _xlsxToCsv(buffer) {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      return Buffer.from('', 'utf-8');
    }

    const lines = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const rowVals = [];
      row.eachCell({ includeEmpty: true }, (cell) => {
        let val = cell.value;
        if (val && typeof val === 'object') {
          val = val.result !== undefined ? val.result : val.text || '';
        }
        // CSV formula injection guard applied to every cell
        rowVals.push(sanitizeCsvCell(val));
      });
      lines.push(rowVals.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    });

    return Buffer.from(lines.join('\n'), 'utf-8');
  }

  async _csvToXlsx(buffer) {
    const workbook = new ExcelJS.Workbook();
    const bufferStream = new stream.PassThrough();
    bufferStream.end(buffer);
    await workbook.csv.read(bufferStream);

    const xlsxBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(xlsxBuffer);
  }

  async _mdToHtml(buffer) {
    const md = buffer.toString('utf-8');
    const htmlLines = [];

    for (const line of md.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('# ')) {
        htmlLines.push(`<h1>${this._escapeHtml(trimmed.slice(2))}</h1>`);
      } else if (trimmed.startsWith('## ')) {
        htmlLines.push(`<h2>${this._escapeHtml(trimmed.slice(3))}</h2>`);
      } else if (trimmed.startsWith('### ')) {
        htmlLines.push(`<h3>${this._escapeHtml(trimmed.slice(4))}</h3>`);
      } else if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        htmlLines.push(`<li>${this._escapeHtml(trimmed.slice(2))}</li>`);
      } else if (trimmed) {
        htmlLines.push(`<p>${this._escapeHtml(trimmed)}</p>`);
      }
    }

    const html = `<!DOCTYPE html>\n<html>\n<head><meta charset="utf-8"></head>\n<body>\n${htmlLines.join('\n')}\n</body>\n</html>`;
    return Buffer.from(html, 'utf-8');
  }

  async _mdToDocx(buffer) {
    const md = buffer.toString('utf-8');
    const docChildren = [];

    for (const line of md.split('\n')) {
      const trimmed = line.trim();
      if (trimmed.startsWith('# ')) {
        docChildren.push(
          new Paragraph({
            text: trimmed.slice(2),
            heading: HeadingLevel.HEADING_1,
          })
        );
      } else if (trimmed.startsWith('## ')) {
        docChildren.push(
          new Paragraph({
            text: trimmed.slice(3),
            heading: HeadingLevel.HEADING_2,
          })
        );
      } else if (trimmed.startsWith('### ')) {
        docChildren.push(
          new Paragraph({
            text: trimmed.slice(4),
            heading: HeadingLevel.HEADING_3,
          })
        );
      } else if (trimmed) {
        docChildren.push(
          new Paragraph({
            children: [new TextRun({ text: trimmed, size: 22 })],
          })
        );
      }
    }

    const doc = new Document({
      sections: [{ properties: {}, children: docChildren }],
    });

    return Packer.toBuffer(doc);
  }

  async _mdToPdf(buffer) {
    const md = buffer.toString('utf-8');
    return this._renderTextToPdf(md, 'Markdown Document');
  }

  async _htmlToTxt(buffer) {
    const extracted = await extractionService.extractFromHtml(buffer);
    return Buffer.from(extracted.fullText, 'utf-8');
  }

  async _htmlToDocx(buffer) {
    const extracted = await extractionService.extractFromHtml(buffer);
    const paragraphs = extracted.fullText.split('\n\n').filter((p) => p.trim());

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: paragraphs.map(
            (p) => new Paragraph({ children: [new TextRun({ text: p.trim(), size: 22 })] })
          ),
        },
      ],
    });

    return Packer.toBuffer(doc);
  }

  async _txtToPdf(buffer) {
    const text = buffer.toString('utf-8');
    return this._renderTextToPdf(text, 'Plain Text Document');
  }

  async _txtToDocx(buffer) {
    const text = buffer.toString('utf-8');
    const paragraphs = text.split('\n\n').filter((p) => p.trim());

    const doc = new Document({
      sections: [
        {
          properties: {},
          children: paragraphs.map(
            (p) => new Paragraph({ children: [new TextRun({ text: p.trim(), size: 22 })] })
          ),
        },
      ],
    });

    return Packer.toBuffer(doc);
  }

  // --- Helper Routines ---

  async _renderTextToPdf(text, title = 'Document') {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

    const pageWidth = 595.28; // A4
    const pageHeight = 841.89;
    const margin = 50;
    const fontSize = 10;
    const lineHeight = 14;
    const maxLinesPerPage = Math.floor((pageHeight - margin * 2 - 40) / lineHeight);

    // Break text into wrapped lines
    const rawLines = text.split('\n');
    const wrappedLines = [];
    const maxCharsPerLine = 75;

    for (const raw of rawLines) {
      if (raw.length <= maxCharsPerLine) {
        wrappedLines.push(raw);
      } else {
        let cur = raw;
        while (cur.length > maxCharsPerLine) {
          const cut = cur.lastIndexOf(' ', maxCharsPerLine);
          const pos = cut > 20 ? cut : maxCharsPerLine;
          wrappedLines.push(cur.slice(0, pos));
          cur = cur.slice(pos).trim();
        }
        if (cur.length > 0) wrappedLines.push(cur);
      }
    }

    let page = pdfDoc.addPage([pageWidth, pageHeight]);
    let currentLine = 0;
    let pageNum = 1;

    // Header on Page 1
    page.drawText(title, {
      x: margin,
      y: pageHeight - margin,
      size: 16,
      font: boldFont,
      color: rgb(0.1, 0.1, 0.1),
    });

    let yOffset = pageHeight - margin - 35;

    for (const line of wrappedLines) {
      if (currentLine >= maxLinesPerPage) {
        // Draw page footer
        page.drawText(`Page ${pageNum}`, {
          x: pageWidth - margin - 50,
          y: margin - 20,
          size: 9,
          font,
          color: rgb(0.5, 0.5, 0.5),
        });

        page = pdfDoc.addPage([pageWidth, pageHeight]);
        pageNum++;
        currentLine = 0;
        yOffset = pageHeight - margin;
      }

      // Safe ASCII printable sanitize for Helvetica
      const safeLine = line.replace(/[^\x20-\x7E]/g, ' ');
      page.drawText(safeLine, {
        x: margin,
        y: yOffset,
        size: fontSize,
        font,
        color: rgb(0.15, 0.15, 0.15),
      });

      yOffset -= lineHeight;
      currentLine++;
    }

    // Last page footer
    page.drawText(`Page ${pageNum}`, {
      x: pageWidth - margin - 50,
      y: margin - 20,
      size: 9,
      font,
      color: rgb(0.5, 0.5, 0.5),
    });

    const pdfBytes = await pdfDoc.save();
    return Buffer.from(pdfBytes);
  }

  _filterPagesByRange(pages, rangeSpec) {
    if (!rangeSpec) return pages;
    if (typeof rangeSpec === 'string') {
      const match = rangeSpec.match(/^(\d+)-(\d+)$/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = parseInt(match[2], 10);
        return pages.filter((p) => p.pageNumber >= start && p.pageNumber <= end);
      }
    }
    return pages;
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Database & Job Lifecycle Methods ---

  async createConversionJob(workspaceId, { sourceDocumentId, sourceVersionId, sourceFormat, targetFormat, options = {} }) {
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const isUuid = uuidRe.test(workspaceId) && uuidRe.test(sourceDocumentId) && uuidRe.test(sourceVersionId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          INSERT INTO conversion_jobs (
            workspace_id, source_document_id, source_version_id, source_format, target_format, options, status
          ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, 'queued')
          RETURNING id, workspace_id, source_document_id, source_version_id, source_format, target_format, status, created_at;
        `;
        const res = await pool.query(query, [
          workspaceId,
          sourceDocumentId,
          sourceVersionId,
          sourceFormat,
          targetFormat,
          JSON.stringify(options),
        ]);
        return res.rows[0];
      }
    }

    const id = crypto.randomUUID();
    const record = {
      id,
      workspace_id: workspaceId,
      source_document_id: sourceDocumentId,
      source_version_id: sourceVersionId,
      source_format: sourceFormat,
      target_format: targetFormat,
      options,
      status: 'queued',
      created_at: new Date().toISOString(),
    };
    this.memoryJobs.set(id, record);
    return record;
  }

  async executeConversionJob(jobId, workspaceId, sourceBuffer, filename) {
    const job = await this.getConversionJob(jobId, workspaceId);
    if (!job) {
      throw new Error(`Conversion job ${jobId} not found in workspace ${workspaceId}.`);
    }

    const { buffer: outputBuffer, mimeType, warnings, sizeBytes } = await this.convert({
      buffer: sourceBuffer,
      sourceFormat: job.source_format || job.sourceFormat,
      targetFormat: job.target_format || job.targetFormat,
      options: job.options || {},
    });

    const targetExt = (job.target_format || job.targetFormat).toLowerCase();
    const storageKey = `conversions/${workspaceId}/${jobId}/converted.${targetExt}`;

    await storageService.putObject('artifacts-private', storageKey, outputBuffer, {
      mimeType,
      originalFilename: filename,
    });

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          UPDATE conversion_jobs
          SET status = 'completed',
              output_storage_key = $3,
              output_mime_type = $4,
              output_size_bytes = $5,
              warnings = $6,
              completed_at = NOW()
          WHERE id = $1 AND workspace_id = $2
          RETURNING id, status, output_storage_key, output_mime_type, output_size_bytes, warnings, completed_at;
        `;
        const res = await pool.query(query, [
          jobId,
          workspaceId,
          storageKey,
          mimeType,
          sizeBytes,
          JSON.stringify(warnings),
        ]);
        return res.rows[0];
      }
    }

    const updated = {
      ...job,
      status: 'completed',
      output_storage_key: storageKey,
      output_mime_type: mimeType,
      output_size_bytes: sizeBytes,
      warnings,
      completed_at: new Date().toISOString(),
    };
    this.memoryJobs.set(jobId, updated);
    return updated;
  }

  async getConversionJob(jobId, workspaceId) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jobId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          SELECT id, workspace_id, job_id, source_document_id, source_version_id,
                 source_format, target_format, options, status, output_storage_key,
                 output_mime_type, output_size_bytes, warnings, created_at, completed_at
          FROM conversion_jobs
          WHERE id = $1 AND workspace_id = $2;
        `;
        const res = await pool.query(query, [jobId, workspaceId]);
        return res.rows[0] || null;
      }
    }

    const item = this.memoryJobs.get(jobId);
    if (!item) return null;
    if (item.workspace_id !== workspaceId && item.workspaceId !== workspaceId) return null;
    return item;
  }

  async listConversionJobs(workspaceId, { limit = 20, offset = 0 } = {}) {
    const safeLimit = clampLimit(limit, 20, 100);
    const safeOffset = Math.max(0, parseInt(offset, 10) || 0);

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(workspaceId);
    if (isLiveDbEnabled() && isUuid) {
      const pool = getPool();
      if (pool) {
        const query = `
          SELECT cj.id, cj.workspace_id, cj.job_id, cj.source_document_id, cj.source_version_id,
                 cj.source_format, cj.target_format, cj.status, cj.output_storage_key,
                 cj.output_mime_type, cj.output_size_bytes, cj.warnings, cj.created_at, cj.completed_at,
                 d.title as source_document_title
          FROM conversion_jobs cj
          LEFT JOIN documents d ON d.id = cj.source_document_id
          WHERE cj.workspace_id = $1
          ORDER BY cj.created_at DESC
          LIMIT $2 OFFSET $3;
        `;
        const res = await pool.query(query, [workspaceId, safeLimit, safeOffset]);
        return res.rows;
      }
    }

    return Array.from(this.memoryJobs.values())
      .filter((j) => (j.workspace_id === workspaceId || j.workspaceId === workspaceId))
      .slice(safeOffset, safeOffset + safeLimit);
  }

  async getDownloadStreamOrBuffer(jobId, workspaceId) {
    const job = await this.getConversionJob(jobId, workspaceId);
    if (!job || job.status !== 'completed' || !job.output_storage_key) {
      throw Object.assign(new Error('Conversion not completed or file unavailable.'), { statusCode: 404 });
    }

    const item = await storageService.getObject('artifacts-private', job.output_storage_key);
    return {
      buffer: item.buffer,
      mimeType: job.output_mime_type || 'application/octet-stream',
      filename: `converted_${jobId}.${job.target_format || 'bin'}`,
    };
  }
}

const converterService = new ConverterService();

module.exports = {
  ConverterService,
  converterService,
  SUPPORTED_CONVERSIONS,
};
