import { useState, useCallback } from 'react';
import { uploadPdfWithPageGate, UploadSuccessResponse } from '../utils/firebaseStorage';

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
      const response = await uploadPdfWithPageGate(file, (pct) => setProgress(pct));
      setData(response);
      return response;
    } catch (err: any) {
      setError(err.message || 'Upload failed');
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

