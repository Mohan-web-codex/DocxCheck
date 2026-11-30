/**
 * DocxCheck - Legacy API Client Compatibility Shim
 * Legacy /api/summarize-translate route has been retired in favor of
 * authoritative Express /api/v1/translations and /api/v1/summaries via src/lib/api.ts.
 */
import { api } from '@/lib/api';

export const apiClient = {
  api,
};
