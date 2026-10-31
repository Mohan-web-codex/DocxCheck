import { useState, useCallback } from 'react';
import { validatePdfPages, PdfValidationResult } from '../utils/pdfValidator';

export function usePdfValidator() {
  const [isValidating, setIsValidating] = useState(false);
  const [result, setResult] = useState<PdfValidationResult | null>(null);

  const validate = useCallback(async (file: File): Promise<PdfValidationResult> => {
    setIsValidating(true);
    setResult(null);

    try {
      const res = await validatePdfPages(file);
      setResult(res);
      return res;
    } finally {
      setIsValidating(false);
    }
  }, []);

  const reset = useCallback(() => {
    setResult(null);
    setIsValidating(false);
  }, []);

  return { validate, isValidating, result, reset };
}

