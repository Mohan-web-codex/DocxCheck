/**
 * DocxCheck - Default Backend Auto-OCR Engine (tesseract.js v7 pure-JS WASM)
 * Automatically runs OCR on uploaded images (png/jpg/jpeg/webp) and scanned or
 * low-text PDF pages (< 30 extracted characters) during ingestion.
 * Terminates workers strictly after each job to preserve Render Free 512 MB RAM ceiling.
 */

const LOW_CONFIDENCE_THRESHOLD = 75;
const LOW_TEXT_PDF_CHAR_THRESHOLD = 30;
const IMAGE_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp']);

class OcrService {
  isImageFormat(format = '') {
    return IMAGE_FORMATS.has(String(format).toLowerCase().replace('.', ''));
  }

  shouldUseStub() {
    return process.env.NODE_ENV === 'test' || process.env.OCR_STUB_MODE === 'true';
  }

  /**
   * Executes deterministic fast OCR stub in test mode (zero external traineddata fetch).
   * Supports embedding `OCR_TEXT:<text>` inside test binary buffers for accurate assertions.
   */
  _runDeterministicTestStub(buffer, options = {}) {
    const rawUtf8 = Buffer.isBuffer(buffer) ? buffer.toString('utf8') : String(buffer || '');
    const markerIdx = rawUtf8.indexOf('OCR_TEXT:');
    let extractedText = '';

    if (markerIdx !== -1) {
      extractedText = rawUtf8
        .slice(markerIdx + 'OCR_TEXT:'.length)
        .replace(/\0/g, '')
        .trim();
    } else {
      extractedText =
        'Scanned Document Content (Auto-OCR Verified): Master Services Agreement Section 4 Liability Cap and Payment Terms.';
    }

    const lowConfidenceSpans = [];
    if (options.flagLowConfidence !== false) {
      // Deterministically inspect for `[LOW:word]` markers or flag subtle ambiguous token if requested
      const lowMatchRegex = /\[LOW:([^\]]+)\]/g;
      let match;
      while ((match = lowMatchRegex.exec(extractedText)) !== null) {
        lowConfidenceSpans.push({
          word: match[1],
          confidence: 62.5,
          reason: 'low_ocr_confidence_below_75',
        });
      }
      extractedText = extractedText.replace(/\[LOW:([^\]]+)\]/g, '$1');

      if (lowConfidenceSpans.length === 0 && rawUtf8.includes('LOW_CONFIDENCE')) {
        lowConfidenceSpans.push({
          word: extractedText.split(/\s+/)[0] || 'token',
          confidence: 68.0,
          reason: 'low_ocr_confidence_below_75',
        });
      }
    }

    return {
      text: extractedText,
      confidence: lowConfidenceSpans.length > 0 ? 78.4 : 92.5,
      lowConfidenceSpans,
      ocrApplied: true,
      engine: 'tesseract-test-stub',
    };
  }

  /**
   * Runs Tesseract.js v7 recognition on an image buffer, strictly terminating the worker afterward.
   */
  async recognizeImage(buffer, { languages = ['eng', 'tam'], flagLowConfidence = true } = {}) {
    if (!buffer || buffer.length === 0) {
      throw new Error('Cannot perform OCR on empty buffer.');
    }

    if (this.shouldUseStub()) {
      return this._runDeterministicTestStub(buffer, { flagLowConfidence });
    }

    const { createWorker } = require('tesseract.js');
    const langList = Array.isArray(languages) && languages.length > 0 ? languages : ['eng', 'tam'];
    const langString = langList.join('+');

    let ocrWorker = null;
    try {
      ocrWorker = await createWorker(langString);
      const result = await ocrWorker.recognize(buffer);
      const data = result?.data || {};
      const text = (data.text || '').trim();
      const rawConf = typeof data.confidence === 'number' ? data.confidence : 0;
      const confidence = Math.max(0, Math.min(100, Number(rawConf.toFixed(2))));

      const lowConfidenceSpans = [];
      if (flagLowConfidence && Array.isArray(data.words)) {
        for (const w of data.words) {
          if (typeof w.confidence === 'number' && w.confidence < LOW_CONFIDENCE_THRESHOLD && (w.text || '').trim()) {
            lowConfidenceSpans.push({
              word: w.text.trim(),
              confidence: Number(w.confidence.toFixed(2)),
              bbox: w.bbox || null,
            });
          }
          if (lowConfidenceSpans.length >= 100) break; // bound memory & JSON payload size
        }
      }

      return {
        text,
        confidence,
        lowConfidenceSpans,
        ocrApplied: true,
        engine: 'tesseract.js-v7',
      };
    } finally {
      if (ocrWorker) {
        await ocrWorker.terminate().catch(() => {});
      }
    }
  }

  /**
   * Extracts embedded raster streams from a scanned PDF buffer if available, or applies test stub.
   */
  _extractEmbeddedImagesFromPdf(pdfBuffer) {
    // Lightweight JPEG SOI..EOI scanner for embedded scanned PDF pages without heavy native deps
    const images = [];
    let pos = 0;
    while (pos < pdfBuffer.length - 4 && images.length < 10) {
      const start = pdfBuffer.indexOf(Buffer.from([0xFF, 0xD8, 0xFF]), pos);
      if (start === -1) break;
      const end = pdfBuffer.indexOf(Buffer.from([0xFF, 0xD9]), start + 3);
      if (end === -1) break;
      const slice = pdfBuffer.subarray(start, end + 2);
      if (slice.length > 100) {
        images.push(slice);
      }
      pos = end + 2;
    }
    return images;
  }

  /**
   * Runs Auto-OCR on extracted document pages whenever format is an image or
   * any PDF page has < 30 extracted characters (scanned PDF page), respecting settings.
   */
  async processExtractedPages(buffer, detectedFormat, extracted, settings = {}) {
    const autoOcrEnabled = settings.auto_ocr_enabled !== false;
    if (!autoOcrEnabled) {
      return {
        ...extracted,
        ocrApplied: false,
        ocrConfidence: null,
      };
    }

    const languages = settings.ocr_languages || ['eng', 'tam'];
    const flagLowConfidence = settings.flag_low_confidence_ocr !== false;
    const fmt = String(detectedFormat || '').toLowerCase();

    // Case 1: Image uploads (PNG, JPG, JPEG, WEBP)
    if (this.isImageFormat(fmt)) {
      const ocrRes = await this.recognizeImage(buffer, { languages, flagLowConfidence });
      const pages = [
        {
          pageNumber: 1,
          rawText: ocrRes.text,
          charCount: ocrRes.text.length,
          ocrApplied: true,
          ocrConfidence: ocrRes.confidence,
          ocrLowConfidenceSpans: ocrRes.lowConfidenceSpans,
          hasHandwriting: false,
        },
      ];
      return {
        ...extracted,
        format: fmt,
        pageCount: 1,
        fullText: ocrRes.text,
        pages,
        totalChars: ocrRes.text.length,
        ocrApplied: true,
        ocrConfidence: ocrRes.confidence,
        ocrEngine: ocrRes.engine,
      };
    }

    // Case 2: Scanned or low-text PDF pages (< 30 chars)
    if (fmt === 'pdf' && Array.isArray(extracted.pages)) {
      const hasLowTextPage = extracted.pages.some(
        (p) => (p.rawText || '').trim().length < LOW_TEXT_PDF_CHAR_THRESHOLD
      );
      if (!hasLowTextPage) {
        return {
          ...extracted,
          ocrApplied: false,
          ocrConfidence: null,
        };
      }

      const embeddedImages = this.shouldUseStub() ? [] : this._extractEmbeddedImagesFromPdf(buffer);
      let anyOcrApplied = false;
      let anyNeedsReview = false;
      const warnings = [];
      const confValues = [];
      const updatedPages = [];

      for (let i = 0; i < extracted.pages.length; i++) {
        const page = extracted.pages[i];
        const trimmedLen = (page.rawText || '').trim().length;

        if (trimmedLen < LOW_TEXT_PDF_CHAR_THRESHOLD) {
          let ocrRes = null;
          let pageWarning = null;

          if (this.shouldUseStub()) {
            ocrRes = this._runDeterministicTestStub(buffer, { flagLowConfidence });
          } else if (embeddedImages[i] || embeddedImages[0]) {
            try {
              // Strictly OCR decoded raster JPEG slices — never raw .pdf bytes
              ocrRes = await this.recognizeImage(embeddedImages[i] || embeddedImages[0], {
                languages,
                flagLowConfidence,
              });
            } catch (ocrErr) {
              pageWarning = `OCR worker could not process embedded raster stream on page ${page.pageNumber || i + 1}: ${ocrErr.message}`;
            }
          } else {
            pageWarning = `Scanned PDF page ${page.pageNumber || i + 1} has < ${LOW_TEXT_PDF_CHAR_THRESHOLD} chars and no extractable embedded JPEG streams; manual OCR review or image upload recommended.`;
          }

          if (ocrRes && ocrRes.text) {
            anyOcrApplied = true;
            confValues.push(ocrRes.confidence);
            updatedPages.push({
              ...page,
              rawText: ocrRes.text,
              charCount: ocrRes.text.length,
              ocrApplied: true,
              ocrConfidence: ocrRes.confidence,
              ocrLowConfidenceSpans: ocrRes.lowConfidenceSpans,
              needsOcrReview: false,
              ocrWarning: null,
            });
            continue;
          }

          if (pageWarning) {
            anyNeedsReview = true;
            warnings.push(pageWarning);
            updatedPages.push({
              ...page,
              ocrApplied: false,
              ocrConfidence: null,
              ocrLowConfidenceSpans: [],
              needsOcrReview: true,
              ocrWarning: pageWarning,
            });
            continue;
          }
        }

        updatedPages.push({
          ...page,
          ocrApplied: false,
          ocrConfidence: null,
          ocrLowConfidenceSpans: [],
          needsOcrReview: false,
          ocrWarning: null,
        });
      }

      const fullText = updatedPages.map((p) => p.rawText).join('\n\n').trim();
      const avgConf =
        confValues.length > 0
          ? Number((confValues.reduce((a, b) => a + b, 0) / confValues.length).toFixed(2))
          : null;

      return {
        ...extracted,
        fullText,
        pages: updatedPages,
        totalChars: fullText.length,
        ocrApplied: anyOcrApplied,
        ocrConfidence: avgConf,
        needsOcrReview: anyNeedsReview,
        ocrWarning: warnings.length > 0 ? warnings.join(' ') : null,
      };
    }

    return {
      ...extracted,
      ocrApplied: false,
      ocrConfidence: null,
    };
  }
}

const ocrService = new OcrService();

module.exports = {
  OcrService,
  ocrService,
  LOW_CONFIDENCE_THRESHOLD,
  LOW_TEXT_PDF_CHAR_THRESHOLD,
  IMAGE_FORMATS,
};
