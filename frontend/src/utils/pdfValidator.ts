import { PDFDocument } from 'pdf-lib';

export const MAX_ALLOWED_PAGES = 5;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB safeguard

export interface PdfValidationSuccess {
  isValid: true;
  pageCount: number;
  file: File;
  arrayBuffer: ArrayBuffer;
  fileSizeFormatted: string;
}

export interface PdfValidationFailure {
  isValid: false;
  error: string;
  code: 'EXCEEDS_PAGE_LIMIT' | 'INVALID_MIME' | 'CORRUPT_OR_ENCRYPTED' | 'FILE_TOO_LARGE' | 'EMPTY_FILE';
  detectedPages?: number;
}

export type PdfValidationResult = PdfValidationSuccess | PdfValidationFailure;

function hasPdfMagicBytes(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 5) return false;
  const headerBytes = new Uint8Array(buffer.slice(0, 5));
  // ASCII codes: % = 37, P = 80, D = 68, F = 70, - = 45
  return (
    headerBytes[0] === 0x25 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x44 &&
    headerBytes[3] === 0x46 &&
    headerBytes[4] === 0x2d
  );
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

/**
 * Strict client-side validation logic using pdf-lib.
 * Enforces a strict 5-page upload limit before any file is transmitted to Firebase Storage.
 */
export async function validatePdfPages(file: File): Promise<PdfValidationResult> {
  // 1. File Type & Extension Check
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return {
      isValid: false,
      code: 'INVALID_MIME',
      error: 'Selected file is not a valid PDF document.',
    };
  }

  // 2. File Size Boundary Check
  if (file.size === 0) {
    return {
      isValid: false,
      code: 'EMPTY_FILE',
      error: 'The uploaded PDF file is empty (0 bytes).',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      isValid: false,
      code: 'FILE_TOO_LARGE',
      error: `File size exceeds the ${formatBytes(MAX_FILE_SIZE_BYTES)} limit.`,
    };
  }

  try {
    // 3. Read File as ArrayBuffer in browser memory
    const arrayBuffer = await file.arrayBuffer();

    // 4. Verify Magic Header (%PDF-)
    if (!hasPdfMagicBytes(arrayBuffer)) {
      return {
        isValid: false,
        code: 'INVALID_MIME',
        error: 'File does not contain a valid PDF signature header (%PDF-).',
      };
    }

    // 5. Parse Document Structure via pdf-lib
    const pdfDoc = await PDFDocument.load(arrayBuffer, {
      ignoreEncryption: true,
      parseSpeed: 1,
    });

    const pageCount = pdfDoc.getPageCount();

    // 6. Strict 5-Page Limit Enforcement
    if (pageCount === 0) {
      return {
        isValid: false,
        code: 'EMPTY_FILE',
        error: 'PDF contains no renderable pages.',
        detectedPages: 0,
      };
    }

    if (pageCount > MAX_ALLOWED_PAGES) {
      return {
        isValid: false,
        code: 'EXCEEDS_PAGE_LIMIT',
        detectedPages: pageCount,
        error: `Upload rejected: Document has ${pageCount} pages. DocXcheck enforces a strict maximum of ${MAX_ALLOWED_PAGES} pages on the free tier.`,
      };
    }

    // 7. Validation Succeeded
    return {
      isValid: true,
      pageCount,
      file,
      arrayBuffer,
      fileSizeFormatted: formatBytes(file.size),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown PDF parsing error';
    return {
      isValid: false,
      code: 'CORRUPT_OR_ENCRYPTED',
      error: `Could not parse PDF. File may be password-protected or corrupted. (${message})`,
    };
  }
}

