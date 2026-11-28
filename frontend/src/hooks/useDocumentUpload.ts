import { useState, useCallback } from 'react';
import { api } from '../lib/api';
import { validatePdfPages } from '../utils/pdfValidator';

export interface UploadSuccessResponse {
  downloadUrl?: string;
  storagePath: string;
  pageCount: number;
  fileName: string;
  fileSizeBytes: number;
  documentId?: string;
  jobId?: string;
}

export function useDocumentUpload() {
  const [isUploading, setIsUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<UploadSuccessResponse | null>(null);

  const upload = useCallback(async (file: File): Promise<UploadSuccessResponse | null> => {
    setIsUploading(true);
    setProgress(0);
    setError(null);

    try {
      // 1. Client-side PDF page gate validation
      const validation = await validatePdfPages(file);
      if (!validation.isValid) {
        throw new Error(validation.error || 'Document exceeds the maximum page limit.');
      }

      setProgress(15);

      // 2. Upload via authoritative DocxCheck /api/v1 pipeline
      const completeRes = await api.documents.uploadFile(file, (pct) => {
        setProgress(Math.max(15, pct));
      });

      const response: UploadSuccessResponse = {
        storagePath: `quarantine/${completeRes.document.id}`,
        pageCount: validation.pageCount,
        fileName: file.name,
        fileSizeBytes: file.size,
        documentId: completeRes.document.id,
        jobId: completeRes.job.id,
      };

      setData(response);
      return response;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setError(msg);
      return null;
    } finally {
      setIsUploading(false);
    }
  }, []);

  const reset = useCallback(() => {
    setIsUploading(false);
    setProgress(0);
    setError(null);
    setData(null);
  }, []);

  return { upload, isUploading, progress, error, data, reset };
}
