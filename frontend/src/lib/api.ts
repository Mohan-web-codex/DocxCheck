/**
 * DocxCheck - Authoritative API Client (v1)
 * Connects via Next.js /api/v1/* proxy to the authoritative Express backend.
 * Supports Hybrid Guest + Account Linking, Document Upload Pipeline,
 * Ask Doc Grounded SSE Streaming, Source Trace, and AI Signal Scans.
 */

const API_BASE_URL =
  typeof window !== 'undefined'
    ? ''
    : (process.env.NEXT_PUBLIC_API_URL?.replace(/\/api\/v1$/, '') || 'http://localhost:3000');

export interface GuestSession {
  token: string;
  user: {
    id: string;
    isAnonymous: boolean;
    tier: string;
    email?: string;
    expiresAt?: string | null;
  };
  workspace: {
    id: string;
    name: string;
    isGuestWorkspace?: boolean;
    expiresAt?: string | null;
  };
  expiresAt: string;
}

export interface QuotaStatus {
  tier: string;
  isAnonymous: boolean;
  policy: {
    maxUploadsPerDay: number;
    maxBytesPerFile: number;
    maxPagesPerDoc: number;
    maxPagesPerFile: number;
    maxPagesPerDay: number;
    maxConcurrentJobs: number;
    maxChatMessagesPerDay: number;
    maxSourceTracesPerDay?: number;
    maxAiSignalScansPerDay?: number;
    maxComparisonsPerDay: number;
    maxDocsPerComparison: number;
    maxTranslationsPerDay?: number;
    maxSummariesPerDay?: number;
    maxDocsPerSummary?: number;
    dailyExcelLimit?: number;
    dailyConversionLimit?: number;
    dailyReportLimit?: number;
    retentionHours: number;
  };
  usage: {
    uploadsToday: number;
    pagesToday: number;
    bytesToday: number;
    chatsToday: number;
    sourceTracesToday?: number;
    aiSignalsToday?: number;
    comparisonsToday: number;
    translationsToday?: number;
    summariesToday?: number;
    excelAnalyses?: number;
    conversions?: number;
    reports?: number;
    activeJobs: number;
  };
  remaining: {
    uploads: number;
    pages: number;
    chats: number;
    sourceTraces?: number;
    aiSignals?: number;
    comparisons: number;
    translations?: number;
    summaries?: number;
    excelAnalyses?: number;
    conversions?: number;
    reports?: number;
  };
  resetsAt: string;
}

export interface UploadSessionResponse {
  uploadSessionId: string;
  uploadUrl: string;
  storagePath: string;
  bucket: string;
  expiresAt: string;
}

export interface DocumentCompleteResponse {
  document: {
    id: string;
    title: string;
    currentVersionId: string;
    status: string;
  };
  job: {
    id: string;
    jobType: string;
    status: string;
    stage: string;
    createdAt: string;
  };
}

export interface ExtractedPage {
  id: string;
  pageNumber: number;
  rawText: string;
  charCount: number;
  ocrApplied?: boolean;
  ocrConfidence?: number | null;
  ocrLowConfidenceSpans?: Array<{ word: string; confidence: number }>;
}

export interface EditorRevision {
  id: string;
  workspaceId: string;
  documentId: string;
  baseVersionId: string;
  revisionNumber: number;
  versionLabel: string;
  title: string;
  contentHtml: string;
  contentText: string;
  aiChangeSummary?: string | null;
  createdAt: string;
}

export interface EditorStateResponse {
  document: {
    id: string;
    workspaceId: string;
    title: string;
    fileType: string;
    createdAt: string;
  };
  immutableBaseVersion: {
    id: string;
    versionNumber: number;
    versionLabel: string;
    locked: boolean;
    contentText: string;
    contentHtml: string;
    createdAt: string;
  };
  latestRevision: EditorRevision | null;
  revisions: EditorRevision[];
  currentVersionNumber: number;
  currentVersionLabel: string;
  currentTitle: string;
  currentHtml: string;
  currentText: string;
}

export interface ProposeEditResponse {
  documentId: string;
  action: string;
  originalText: string;
  proposedText: string;
  diffSummary: string;
  aiProvider: string;
  fallbackUsed: boolean;
  mutatedDocument: boolean;
}

export interface WorkspaceSettings {
  workspace_id: string;
  workspaceId: string;
  ui_language: string;
  default_ai_language: string;
  default_translation_language: string;
  auto_ocr_enabled: boolean;
  ocr_languages: string[];
  flag_low_confidence_ocr: boolean;
  ai_privacy_mode: 'cloud_failover' | 'local_only';
  reduced_motion: boolean;
  updated_at: string;
}

export interface DocumentRecord {
  id: string;
  workspaceId: string;
  title: string;
  fileType: string;
  currentVersionNumber: number;
  currentVersionId?: string | null;
  createdAt: string;
  updatedAt: string;
  currentVersion?: {
    id: string;
    versionNumber: number;
    sha256: string;
    storagePath: string;
    fileSizeBytes: number;
    pageCount: number;
    detectedLanguage?: string;
    status?: string;
    fullText?: string;
    extractedPages?: ExtractedPage[];
  } | null;
}

export type ComparisonMode =
  | 'one_to_one'
  | 'one_to_many'
  | 'many_to_one'
  | 'many_to_many'
  | 'version_diff'
  | 'cross_language';

export type ComparisonMatchType = 'exact' | 'near_exact' | 'semantic' | 'modified';

export interface ComparisonStructuralDiff {
  sourceSections: Array<{ heading: string; page: number; documentTitle: string }>;
  targetSections: Array<{ heading: string; page: number; documentTitle: string }>;
  missingInTarget: Array<{ heading: string; documentTitle: string; page: number }>;
  uniqueToTarget: Array<{ heading: string; documentTitle: string; page: number }>;
  sharedSections: Array<{
    heading: string;
    targetHeading: string;
    sourcePage: number;
    targetPage: number;
    reordered: boolean;
  }>;
  counts: {
    sourceSections: number;
    targetSections: number;
    missingSections: number;
    uniqueTargetSections: number;
    sourceTables: number;
    targetTables: number;
    sourceParagraphs: number;
    targetParagraphs: number;
    sourcePages: number;
    targetPages: number;
  };
}

export interface ComparisonContradiction {
  matchId: string;
  sourceDocumentId: string;
  sourceDocumentTitle?: string;
  sourcePage: number;
  targetDocumentId: string;
  targetDocumentTitle?: string;
  targetPage: number;
  sourceExcerpt: string;
  targetExcerpt: string;
  note: string;
  disclaimer: string;
}

export interface ComparisonSummary {
  mode: ComparisonMode;
  exactOverlapPct: number;
  nearExactPct: number;
  semanticSimilarityPct: number;
  similarityScore: number;
  uniqueSectionsCount: number;
  missingSectionsCount: number;
  sharedSectionsCount: number;
  contradictionsCount: number;
  matchCounts: {
    exact: number;
    near_exact: number;
    semantic: number;
    modified: number;
    total: number;
  };
  documentsCompared?: {
    sources: Array<{ documentId: string; versionId: string; title: string; pageCount: number; chunkCount: number; language: string }>;
    targets: Array<{ documentId: string; versionId: string; title: string; pageCount: number; chunkCount: number; language: string }>;
  };
  candidateStats?: {
    sourceChunksCount: number;
    targetChunksCount: number;
    theoreticalAllPairs: number;
    candidatesEvaluated: number;
  };
  algorithmVersion: string;
  embeddingModelVersion?: string;
  methodologyDisclaimer: string;
  error?: string;
}

export interface ComparisonRun {
  id: string;
  workspaceId: string;
  jobId: string | null;
  mode: ComparisonMode;
  sourceVersionIds: string[];
  targetVersionIds: string[];
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  algorithmVersion: string;
  embeddingModelVersion?: string | null;
  summary?: ComparisonSummary | null;
  structuralDiff?: ComparisonStructuralDiff | null;
  contradictions?: ComparisonContradiction[];
  createdAt: string;
  completedAt?: string | null;
}

export interface ComparisonMatch {
  id: string;
  runId: string;
  sourceDocumentId: string;
  sourceVersionId: string;
  sourceDocumentTitle?: string;
  sourcePage: number;
  sourceSection?: string | null;
  sourceExcerpt: string;
  targetDocumentId: string;
  targetVersionId: string;
  targetDocumentTitle?: string;
  targetPage: number;
  targetSection?: string | null;
  targetExcerpt: string;
  matchType: ComparisonMatchType;
  exactScore: number;
  semanticScore: number;
  confidence: number;
  explanation: string;
  createdAt: string;
}

export interface ComparisonResponse {
  runId: string;
  jobId: string;
  status: string;
  mode: ComparisonMode;
  comparison: {
    id: string;
    workspaceId: string;
    mode: ComparisonMode;
    status: string;
  };
  job: {
    id: string;
    jobType: string;
    status: string;
    stage?: string;
    createdAt: string;
  };
}

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  group: 'indian' | 'global';
}

export interface TranslationSegment {
  id: string;
  translationJobId: string;
  segmentIndex: number;
  pageNumber: number | null;
  sectionHeading: string | null;
  segmentType: 'heading' | 'paragraph' | 'table_row' | 'list_item';
  sourceText: string;
  translatedText: string;
  confidence: number;
  flags: string[];
  reviewed: boolean;
  updatedAt: string;
}

export interface TranslationJob {
  id: string;
  workspaceId: string;
  jobId: string | null;
  documentId: string;
  versionId: string;
  documentTitle?: string | null;
  sourceLanguage: string;
  targetLanguage: string;
  scope: 'full' | 'pages' | 'section';
  scopeSpec: Record<string, unknown>;
  glossary: Record<string, string>;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  modelProvider?: string | null;
  modelVersion?: string | null;
  qualitySummary?: {
    totalSegments: number;
    headingsCount: number;
    tableRowsCount: number;
    listItemsCount: number;
    paragraphsCount: number;
    numericMismatchCount: number;
    reviewedCount: number;
    avgConfidence: number;
    originalImmutable?: boolean;
    disclaimer?: string;
    error?: string;
  } | null;
  segments?: TranslationSegment[];
  createdAt: string;
  completedAt?: string | null;
}

export interface TranslationCreateResponse {
  translationId: string;
  jobId: string;
  status: string;
  translation: TranslationJob;
  job: {
    id: string;
    jobType: string;
    status: string;
    stage?: string;
    createdAt: string;
  };
}

export type SummaryStyle = 'executive' | 'detailed' | 'action_items' | 'multi_doc_synthesis';
export type SummaryLengthPreset = 'concise' | 'balanced' | 'comprehensive';

export interface SummaryCitation {
  index: number;
  documentId: string;
  versionId: string;
  documentTitle: string;
  chunkId: string;
  page: number;
  section?: string | null;
  excerpt: string;
}

export interface SummaryRun {
  id: string;
  workspaceId: string;
  jobId: string | null;
  documentIds: string[];
  versionIds: string[];
  documentTitles?: Array<{ documentId: string; title: string }>;
  style: SummaryStyle;
  lengthPreset: SummaryLengthPreset;
  outputLanguage: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  modelProvider?: string | null;
  modelVersion?: string | null;
  summaryPayload?: {
    style: SummaryStyle;
    outputLanguage: string;
    documentCount: number;
    overview: string;
    keyFindings: Array<{ point: string; citations: number[] }>;
    keyMetricsAndDates: Array<{ label: string; value: string; citation?: number | null }>;
    risksOrActions: Array<{ item: string; type: string; citation?: number | null }>;
    limitations: string[];
    error?: string;
  } | null;
  citations: SummaryCitation[];
  createdAt: string;
  completedAt?: string | null;
}

export interface SummaryCreateResponse {
  summaryId: string;
  jobId: string;
  status: string;
  summary: SummaryRun;
  job: {
    id: string;
    jobType: string;
    status: string;
    stage?: string;
    createdAt: string;
  };
}

export interface JobStatusResponse {
  id: string;
  jobType: string;
  status: 'queued' | 'leased' | 'running' | 'processing' | 'succeeded' | 'completed' | 'failed' | 'cancelled';
  progressPct?: number | null;
  stage?: string;
  progress?: { stage?: string; percent?: number };
  result?: Record<string, unknown>;
  errorMessage?: string;
  errorCode?: string;
  durationMs?: number | null;
  targetResource?: { type: string; id: string; url: string; title?: string } | null;
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
}

export interface ChartSpec {
  id: string;
  type: 'line' | 'bar' | 'donut' | 'scatter' | 'histogram' | 'heatmap';
  title: string;
  xAxisLabel: string;
  yAxisLabel: string;
  units: string;
  legend: string[];
  dataSource: string;
  sheetRange: string;
  data: any[];
}

export interface SpreadsheetAnomaly {
  sheet: string;
  cell: string;
  column: string;
  row: number;
  value: any;
  type: string;
  zScore: number;
  expectedRange: string;
  columnAverage?: number;
  columnStdDev?: number;
  severity: 'high' | 'medium' | 'low';
}

export interface SpreadsheetAnalysis {
  id: string;
  workspace_id?: string;
  document_id?: string;
  version_id?: string;
  document_title?: string;
  analysis_type?: string;
  status: string;
  sheet_names?: string[];
  row_count?: number;
  security_checks?: {
    macrosDisabled?: boolean;
    vbaDetected?: boolean;
    vbaStripped?: boolean;
    externalLinksDisabled?: boolean;
    formulaExecutionDisabled?: boolean;
    csvFormulaInjectionGuard?: boolean;
  };
  deterministic_stats?: {
    totalSheets: number;
    totalRowCount: number;
    sheets: Array<{
      sheetName: string;
      rowCount: number;
      columnCount: number;
      headers: string[];
      duplicateRowsCount: number;
      formulaCellsCount: number;
      columns: Array<{
        columnIndex: number;
        columnLetter: string;
        headerName: string;
        inferredType: string;
        totalCount: number;
        missingCount: number;
        missingPct: number;
        stats?: {
          count: number;
          sum: number;
          average: number;
          median: number;
          min: number;
          max: number;
          variance: number;
          stdDev: number;
          growthRate?: number | null;
          percentageChange?: number | null;
        } | null;
      }>;
      correlationMatrix?: Array<{
        columnA: string;
        columnB: string;
        pearsonR: number;
        strength: string;
      }>;
      previewRows?: any[][];
    }>;
    crossSheetReconciliation?: {
      sharedHeaders: string[];
      sheetsCompared: any[];
      note: string;
    } | null;
    totalAnomaliesCount: number;
  };
  anomalies?: SpreadsheetAnomaly[];
  chart_specs?: ChartSpec[];
  ai_explanation?: {
    summaryText: string;
    generatedAt: string;
    groundedInVerifiedStats: boolean;
  } | null;
  created_at: string;
  completed_at?: string | null;
}

export interface ConversionJob {
  id: string;
  workspace_id?: string;
  job_id?: string | null;
  source_document_id?: string;
  source_version_id?: string;
  source_document_title?: string;
  source_format: string;
  target_format: string;
  options?: {
    pageRange?: string;
    preserveTables?: boolean;
    preserveImages?: boolean;
  };
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  output_storage_key?: string | null;
  output_mime_type?: string | null;
  output_size_bytes?: number | null;
  warnings?: string[];
  created_at: string;
  completed_at?: string | null;
}

export interface EvidenceReport {
  id: string;
  workspace_id?: string;
  job_id?: string | null;
  title: string;
  report_type: string;
  source_document_ids?: string[];
  source_run_ids?: string[];
  status: string;
  report_payload?: {
    title: string;
    reportType: string;
    generatedAt: string;
    documentsAnalyzed: Array<{ id: string; title: string; fileType: string; pageCount: number }>;
    analysisScope: { documentCount: number; runCount: number };
    methodology: string;
    executiveSummary: string;
    findings: Array<{
      id: string;
      category: string;
      score: number;
      page: number;
      section: string;
      supportingPassages: Array<{ label: string; text: string }>;
      confidence?: number;
    }>;
    tablesAndCharts: any[];
    limitations: string[];
    reviewNotes: string;
  };
  created_at: string;
  completed_at?: string | null;
}

export interface VerifiedCitation {
  index: number;
  documentId: string;
  documentName?: string;
  versionId?: string;
  chunkId: string;
  page: number;
  section?: string | null;
  excerpt: string;
}

export interface StructuredAnswer {
  format?: string;
  summary: string;
  keyPoints: string[];
  evidenceTable?: Array<{
    citationIndex: number;
    sourceDoc: string;
    page: number;
    section: string;
    excerpt: string;
  }>;
  grounded: boolean;
  responseLanguage: string;
}

export interface ChatSession {
  id: string;
  workspaceId: string;
  title: string;
  documentScopeIds: string[];
  responseLanguage: string;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: 'user' | 'assistant';
  content: string;
  structuredPayload?: StructuredAnswer | null;
  citations?: VerifiedCitation[];
  followUpQuestions?: string[];
  grounded?: boolean;
  modelProvider?: string | null;
  modelId?: string | null;
  latencyMs?: number;
  createdAt: string;
}

export interface SseCallbacks {
  onMeta?: (meta: { requestId: string; sessionId: string; messageId: string; provider?: string; modelId?: string; quota?: unknown }) => void;
  onToken?: (delta: string) => void;
  onStructured?: (structured: StructuredAnswer) => void;
  onCitations?: (citations: VerifiedCitation[]) => void;
  onSuggestions?: (suggestions: { followUpQuestions: string[] }) => void;
  onDone?: (done: { messageId: string; provider?: string; modelId?: string; grounded: boolean; latencyMs: number; quotaRemaining?: number | null }) => void;
  onError?: (err: { code: string; message: string }) => void;
}

export interface SourceTraceResult {
  runId: string;
  runType: 'source_trace';
  status: string;
  result: {
    documentTitle?: string;
    internalMatches: Array<{
      sourceChunkId: string;
      sourcePage: number;
      matchedDocumentId: string;
      matchedDocumentTitle?: string;
      matchedPage: number;
      matchedExcerpt: string;
      overlapScore: number;
      similarityScore?: number;
    }>;
    externalMatches: Array<{
      source: string;
      title: string;
      url: string;
      doi?: string | null;
      matchingExcerpt?: string;
      relevanceScore: number;
    }>;
    message?: string;
  };
}

export interface AiSignalsResult {
  runId: string;
  runType: 'ai_signals';
  status: string;
  result: {
    documentTitle?: string;
    documentSummary: {
      overallBand: string;
      totalPoints: number;
      distribution?: Record<string, number>;
      engine?: string;
    };
    points: Array<{
      pointIndex: number;
      page: number;
      excerpt: string;
      wordCount: number;
      signalBand: 'low' | 'moderate' | 'high' | 'too_short';
      confidence: number;
      reasons: string[];
    }>;
    disclaimer: string;
  };
}

export class ApiError extends Error {
  statusCode?: number;
  errorCode?: string;
  get code(): string | undefined {
    return this.errorCode;
  }
  details?: Record<string, unknown>;
  quotaInfo?: {
    resource?: string;
    limit?: number;
    used?: number;
    resetAt?: string;
    upgradePrompt?: boolean;
  };

  constructor(
    message: string,
    statusCode?: number,
    errorCode?: string,
    details?: Record<string, unknown>,
    quotaInfo?: ApiError['quotaInfo']
  ) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    this.quotaInfo = quotaInfo;
  }
}

export const getAuthToken = (): string | null => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('docxcheck_auth_token') || localStorage.getItem('antigravity_jwt_token');
};

export const setAuthToken = (token: string): void => {
  if (typeof window === 'undefined') return;
  localStorage.setItem('docxcheck_auth_token', token);
  localStorage.setItem('antigravity_jwt_token', token);
};

export const clearAuthToken = (): void => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('docxcheck_auth_token');
  localStorage.removeItem('antigravity_jwt_token');
};

export const getInstallationId = (): string => {
  if (typeof window === 'undefined') return 'server_inst_id';
  let instId = localStorage.getItem('docxcheck_installation_id');
  if (!instId) {
    instId = 'inst_' + Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
    localStorage.setItem('docxcheck_installation_id', instId);
  }
  return instId;
};

let inFlightGuestRefresh: Promise<GuestSession | null> | null = null;

async function refreshGuestSession(): Promise<GuestSession | null> {
  if (inFlightGuestRefresh) {
    return inFlightGuestRefresh;
  }

  inFlightGuestRefresh = (async () => {
    try {
      clearAuthToken();
      const instId = getInstallationId();
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/guest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-installation-id': instId,
        },
        body: JSON.stringify({ installationId: instId }),
      });
      if (!res.ok) return null;
      const json = await res.json().catch(() => null);
      const data: GuestSession | null = json?.data || json || null;
      if (data?.token) {
        setAuthToken(data.token);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('docxcheck:session-refreshed', { detail: data }));
        }
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightGuestRefresh = null;
    }
  })();

  return inFlightGuestRefresh;
}

async function authorizedFetch(
  endpoint: string,
  options: RequestInit = {},
  signal?: AbortSignal
): Promise<Response> {
  const isGuestBootstrap = endpoint === '/api/v1/auth/guest';
  let token = getAuthToken();

  if (!isGuestBootstrap && !token) {
    const bootstrapped = await refreshGuestSession();
    token = bootstrapped?.token || getAuthToken();
  }

  const instId = getInstallationId();
  const buildHeaders = (authToken: string | null): Record<string, string> => {
    const h: Record<string, string> = {
      'x-installation-id': instId,
      ...(options.headers as Record<string, string>),
    };
    if (authToken) {
      h['Authorization'] = `Bearer ${authToken}`;
    }
    return h;
  };

  const url = `${API_BASE_URL}${endpoint}`;
  let response = await fetch(url, {
    ...options,
    headers: buildHeaders(token),
    signal,
  });

  if (response.status === 401 && !isGuestBootstrap) {
    const refreshed = await refreshGuestSession();
    if (refreshed?.token) {
      response = await fetch(url, {
        ...options,
        headers: buildHeaders(refreshed.token),
        signal,
      });
    }
  }

  return response;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs: number = 48000
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isSafeRetry = method === 'GET' || endpoint === '/api/v1/auth/guest';
  const maxAttempts = isSafeRetry ? 2 : 1;

  let slowTimer: ReturnType<typeof setTimeout> | null = null;
  let slowFired = false;

  if (typeof window !== 'undefined') {
    slowTimer = setTimeout(() => {
      slowFired = true;
      window.dispatchEvent(new CustomEvent('docxcheck:slow-wake', { detail: { active: true } }));
    }, 3500);
  }

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await authorizedFetch(
          endpoint,
          {
            ...options,
            headers: {
              Accept: 'application/json',
              ...(options.headers as Record<string, string>),
            },
          },
          controller.signal
        );

        clearTimeout(timeoutId);

        if ((response.status === 502 || response.status === 503) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }

        const json = await response.json().catch(() => null);

        if (!response.ok) {
          const errorObj = json?.error || {};
          const errorMsg = errorObj.message || (typeof json?.error === 'string' ? json.error : `HTTP error ${response.status}`);
          const errorCode = errorObj.code || 'API_ERROR';
          const quotaInfo =
            response.status === 429 || (response.status === 403 && Boolean(errorObj.upgradePrompt ?? errorObj.upgradeRequired))
              ? {
                  resource: errorObj.resource,
                  limit: errorObj.limit,
                  used: errorObj.used ?? errorObj.current,
                  resetAt: errorObj.resetAt,
                  upgradePrompt: Boolean(errorObj.upgradePrompt ?? errorObj.upgradeRequired),
                }
              : undefined;
          if (
            typeof window !== 'undefined' &&
            (response.status === 429 ||
              (response.status === 403 && (errorCode === 'TIER_LIMIT_EXCEEDED' || Boolean(errorObj.upgradePrompt))))
          ) {
            window.dispatchEvent(
              new CustomEvent('docxcheck:quota-limit', {
                detail: { code: errorCode, message: errorMsg, quotaInfo },
              })
            );
          }
          throw new ApiError(errorMsg, response.status, errorCode, errorObj.details, quotaInfo);
        }

        if (json && typeof json === 'object' && 'success' in json && 'data' in json) {
          return json.data as T;
        }

        return json as T;
      } catch (error: unknown) {
        clearTimeout(timeoutId);
        if (error instanceof ApiError) throw error;
        if (attempt < maxAttempts && !(error instanceof Error && error.name === 'AbortError')) {
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        if (error instanceof Error) {
          if (error.name === 'AbortError') {
            throw new ApiError('Request timed out while waiting for workspace server.', 408, 'TIMEOUT');
          }
          throw new ApiError(error.message, 0, 'NETWORK_ERROR');
        }
        throw new ApiError('An unknown network error occurred', 0, 'UNKNOWN');
      }
    }
    throw new ApiError('Request failed after retry', 0, 'NETWORK_ERROR');
  } finally {
    if (slowTimer) clearTimeout(slowTimer);
    if (slowFired && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('docxcheck:slow-wake', { detail: { active: false } }));
    }
  }
}

async function calculateSha256(data: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const api = {
  auth: {
    initGuestSession: async (turnstileToken?: string): Promise<GuestSession> => {
      const instId = getInstallationId();
      const res = await request<GuestSession>('/api/v1/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          installationId: instId,
          turnstileToken,
        }),
      });

      if (res?.token) {
        setAuthToken(res.token);
      }
      return res;
    },

    linkAccount: async (payload: {
      email?: string;
      code?: string;
      provider?: 'email' | 'google' | 'email_magic_link';
      providerToken?: string;
    }): Promise<{ success: boolean; user: { id: string; email: string; tier: string; isAnonymous: boolean }; token: string }> => {
      const res = await request<{ success: boolean; user: { id: string; email: string; tier: string; isAnonymous: boolean }; token: string }>(
        '/api/v1/auth/link',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      if (res?.token) {
        setAuthToken(res.token);
      }
      return res;
    },

    sendOtp: async (phone: string) => {
      return request<{ message: string }>('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone }),
      });
    },

    verifyOtp: async (phone: string, otp: string) => {
      const res = await request<{ message: string; token: string }>('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp }),
      });
      if (res.token) setAuthToken(res.token);
      return res;
    },
  },

  quotas: {
    getQuotas: async (): Promise<QuotaStatus> => {
      return request<QuotaStatus>('/api/v1/quotas', { method: 'GET' });
    },
  },

  documents: {
    list: async (): Promise<DocumentRecord[]> => {
      const res = await request<{ documents: DocumentRecord[]; count: number }>('/api/v1/documents', {
        method: 'GET',
      });
      return res.documents || [];
    },

    get: async (documentId: string): Promise<DocumentRecord> => {
      const res = await request<{ document: DocumentRecord }>(`/api/v1/documents/${documentId}`, {
        method: 'GET',
      });
      return res.document;
    },

    getDownloadUrl: async (documentId: string): Promise<{ downloadUrl: string; filename: string; expiresAt: string }> => {
      return request<{ downloadUrl: string; filename: string; expiresAt: string }>(
        `/api/v1/documents/${documentId}/download`,
        { method: 'GET' }
      );
    },

    delete: async (documentId: string): Promise<{ message: string }> => {
      return request<{ message: string }>(`/api/v1/documents/${documentId}`, {
        method: 'DELETE',
      });
    },

    createUploadSession: async (params: {
      filename: string;
      declaredSizeBytes: number;
      declaredMimeType: string;
      clientSha256: string;
    }): Promise<UploadSessionResponse> => {
      return request<UploadSessionResponse>('/api/v1/documents/upload-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    completeUpload: async (params: {
      uploadSessionId: string;
      storagePath: string;
      filename: string;
      fileSizeBytes: number;
      clientSha256?: string;
      declaredMimeType?: string;
    }): Promise<DocumentCompleteResponse> => {
      return request<DocumentCompleteResponse>('/api/v1/documents/complete-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    uploadDirect: async (file: File): Promise<DocumentCompleteResponse> => {
      const formData = new FormData();
      formData.append('file', file);
      return request<DocumentCompleteResponse>('/api/v1/documents/upload-direct', {
        method: 'POST',
        body: formData,
      });
    },

    uploadFile: async (
      file: File,
      onProgress?: (percent: number) => void
    ): Promise<DocumentCompleteResponse> => {
      const isLocalHost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

      if (isLocalHost) {
        if (onProgress) onProgress(25);
        const directRes = await api.documents.uploadDirect(file);
        if (onProgress) onProgress(100);
        return directRes;
      }

      const arrayBuffer = await file.arrayBuffer();
      const clientSha256 = await calculateSha256(arrayBuffer);

      if (onProgress) onProgress(15);

      const session = await api.documents.createUploadSession({
        filename: file.name,
        declaredSizeBytes: file.size,
        declaredMimeType: file.type || 'application/octet-stream',
        clientSha256,
      });

      if (onProgress) onProgress(45);

      if (!session.uploadUrl.includes('.internal')) {
        try {
          const putRes = await fetch(session.uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type || 'application/octet-stream' },
            body: file,
          });
          if (!putRes.ok) {
            throw new ApiError(`Quarantine storage upload failed (HTTP ${putRes.status})`, putRes.status, 'STORAGE_UPLOAD_FAILED');
          }
        } catch {
          // Fallback to backend direct multipart upload if browser-to-S3 CORS/DNS blocks PUT
          const directRes = await api.documents.uploadDirect(file);
          if (onProgress) onProgress(100);
          return directRes;
        }
      }

      if (onProgress) onProgress(80);

      const completeRes = await api.documents.completeUpload({
        uploadSessionId: session.uploadSessionId,
        storagePath: session.storagePath,
        filename: file.name,
        fileSizeBytes: file.size,
        clientSha256,
        declaredMimeType: file.type || 'application/octet-stream',
      });

      if (onProgress) onProgress(100);
      return completeRes;
    },
  },

  jobs: {
    list: async (
      status: string = 'all',
      limit: number = 20,
      offset: number = 0
    ): Promise<{ jobs: JobStatusResponse[]; total: number }> => {
      const qs = new URLSearchParams();
      if (status) qs.set('status', status);
      qs.set('limit', String(limit));
      qs.set('offset', String(offset));
      const res = await request<{ jobs: JobStatusResponse[]; count: number }>(`/api/v1/jobs?${qs.toString()}`, {
        method: 'GET',
      });
      return { jobs: res.jobs || [], total: res.count ?? (res.jobs?.length || 0) };
    },

    get: async (jobId: string): Promise<JobStatusResponse> => {
      const res = await request<{ job: JobStatusResponse } | JobStatusResponse>(`/api/v1/jobs/${jobId}`, {
        method: 'GET',
      });
      return 'job' in res ? res.job : res;
    },

    cancel: async (jobId: string): Promise<{ job: JobStatusResponse; message: string }> => {
      return request<{ job: JobStatusResponse; message: string }>(`/api/v1/jobs/${jobId}/cancel`, {
        method: 'POST',
      });
    },

    pollUntilComplete: async (
      jobId: string,
      intervalMs: number = 1000,
      maxAttempts: number = 60,
      onStage?: (job: JobStatusResponse) => void
    ): Promise<JobStatusResponse> => {
      let triggeredDevWorker = false;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const job = await api.jobs.get(jobId);
        if (onStage) onStage(job);

        if (job.status === 'succeeded' || job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
          return job;
        }

        // In local dev without separate worker daemon running, kick dev worker once if job waits queued
        if (attempt === 1 && !triggeredDevWorker && job.status === 'queued') {
          triggeredDevWorker = true;
          fetch('/api/v1/dev/trigger-worker', { method: 'POST' }).catch(() => {});
        }

        await new Promise((r) => setTimeout(r, intervalMs));
      }
      throw new ApiError(`Job ${jobId} did not complete within timeout`, 408, 'JOB_TIMEOUT');
    },
  },

  chat: {
    createSession: async (params: {
      title?: string;
      documentScopeIds?: string[];
      responseLanguage?: string;
    } = {}): Promise<ChatSession> => {
      const res = await request<{ session: ChatSession }>('/api/v1/chat/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      return res.session;
    },

    listSessions: async (limit: number = 20): Promise<ChatSession[]> => {
      const res = await request<{ sessions: ChatSession[] }>(`/api/v1/chat/sessions?limit=${limit}`, {
        method: 'GET',
      });
      return res.sessions || [];
    },

    updateSession: async (
      sessionId: string,
      updates: { title?: string; documentScopeIds?: string[]; responseLanguage?: string }
    ): Promise<ChatSession> => {
      const res = await request<{ session: ChatSession }>(`/api/v1/chat/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      return res.session;
    },

    deleteSession: async (sessionId: string): Promise<void> => {
      await request<{ deleted: boolean }>(`/api/v1/chat/sessions/${sessionId}`, {
        method: 'DELETE',
      });
    },

    getMessages: async (sessionId: string, limit: number = 50): Promise<ChatMessage[]> => {
      const res = await request<{ messages: ChatMessage[] }>(
        `/api/v1/chat/sessions/${sessionId}/messages?limit=${limit}`,
        { method: 'GET' }
      );
      return res.messages || [];
    },

    streamMessage: async (
      sessionId: string,
      payload: {
        message: string;
        documentScopeIds?: string[];
        responseLanguage?: string;
        outputFormat?: 'concise' | 'detailed' | 'bullet';
        regenerateMessageId?: string;
        turnstileToken?: string;
      },
      callbacks: SseCallbacks
    ): Promise<void> => {
      const res = await authorizedFetch(`/api/v1/chat/sessions/${sessionId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: JSON.stringify({ ...payload, stream: true }),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => null);
        const errorObj = json?.error || {};
        const quotaInfo = res.status === 429
          ? {
              resource: errorObj.resource,
              limit: errorObj.limit,
              used: errorObj.used,
              resetAt: errorObj.resetAt,
              upgradePrompt: Boolean(errorObj.upgradePrompt),
            }
          : undefined;
        throw new ApiError(
          errorObj.message || `Ask Doc request failed (HTTP ${res.status})`,
          res.status,
          errorObj.code || 'CHAT_ERROR',
          errorObj.details,
          quotaInfo
        );
      }

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('text/event-stream') || !res.body) {
        const json = await res.json();
        if (callbacks.onToken && json.content) callbacks.onToken(json.content);
        if (callbacks.onStructured && json.structuredPayload) callbacks.onStructured(json.structuredPayload);
        if (callbacks.onCitations && json.citations) callbacks.onCitations(json.citations);
        if (callbacks.onSuggestions && json.followUpQuestions) {
          callbacks.onSuggestions({ followUpQuestions: json.followUpQuestions });
        }
        if (callbacks.onDone) {
          callbacks.onDone({
            messageId: json.messageId,
            provider: json.provider,
            modelId: json.modelId,
            grounded: Boolean(json.grounded),
            latencyMs: json.latencyMs || 0,
            quotaRemaining: json.quotaRemaining,
          });
        }
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let currentEvent = 'message';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trimEnd();
          if (!line) {
            currentEvent = 'message';
            continue;
          }
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const dataStr = line.slice(5).trim();
            try {
              const data = JSON.parse(dataStr);
              switch (currentEvent) {
                case 'meta':
                  callbacks.onMeta?.(data);
                  break;
                case 'token':
                  callbacks.onToken?.(data.delta || '');
                  break;
                case 'structured':
                  callbacks.onStructured?.(data);
                  break;
                case 'citations':
                  callbacks.onCitations?.(Array.isArray(data) ? data : []);
                  break;
                case 'suggestions':
                  callbacks.onSuggestions?.(data);
                  break;
                case 'done':
                  callbacks.onDone?.(data);
                  break;
                case 'error':
                  callbacks.onError?.(data);
                  break;
              }
            } catch { /* ignore partial frame */ }
          }
        }
      }
    },

    exportSession: async (sessionId: string, format: 'md' | 'json' | 'txt' = 'md'): Promise<string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${API_BASE_URL}/api/v1/chat/sessions/${sessionId}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export conversation (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      return res.text();
    },
  },

  askDoc: {
    runSourceTrace: async (documentId: string, includeExternal: boolean = false): Promise<SourceTraceResult> => {
      return request<SourceTraceResult>('/api/v1/ask-doc/source-trace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId, includeExternal }),
      });
    },

    runAiSignals: async (documentId: string): Promise<AiSignalsResult> => {
      return request<AiSignalsResult>('/api/v1/ask-doc/ai-signals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ documentId }),
      });
    },
  },

  comparisons: {
    create: async (params: {
      mode: ComparisonMode;
      sourceDocumentIds?: string[];
      targetDocumentIds?: string[];
      sourceVersionIds?: string[];
      targetVersionIds?: string[];
      settings?: { enableContradictionAnalysis?: boolean };
      idempotencyKey?: string;
    }): Promise<ComparisonResponse> => {
      return request<ComparisonResponse>('/api/v1/comparisons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    list: async (limit: number = 20, offset: number = 0): Promise<{ runs: ComparisonRun[]; total: number }> => {
      return request<{ runs: ComparisonRun[]; total: number }>(
        `/api/v1/comparisons?limit=${limit}&offset=${offset}`,
        { method: 'GET' }
      );
    },

    get: async (runId: string): Promise<{ run: ComparisonRun; job: JobStatusResponse | null }> => {
      return request<{ run: ComparisonRun; job: JobStatusResponse | null }>(`/api/v1/comparisons/${runId}`, {
        method: 'GET',
      });
    },

    getMatches: async (
      runId: string,
      params: { matchType?: ComparisonMatchType; limit?: number; offset?: number } = {}
    ): Promise<{ runId: string; matches: ComparisonMatch[]; total: number }> => {
      const qs = new URLSearchParams();
      if (params.matchType) qs.set('matchType', params.matchType);
      if (params.limit) qs.set('limit', String(params.limit));
      if (params.offset) qs.set('offset', String(params.offset));
      const suffix = qs.toString() ? `?${qs.toString()}` : '';
      return request<{ runId: string; matches: ComparisonMatch[]; total: number }>(
        `/api/v1/comparisons/${runId}/matches${suffix}`,
        { method: 'GET' }
      );
    },

    exportReport: async (runId: string, format: 'json' | 'md' = 'md'): Promise<string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/comparisons/${runId}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export comparison report (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      return res.text();
    },
  },

  translations: {
    getLanguages: async (): Promise<LanguageOption[]> => {
      const res = await request<{ languages: LanguageOption[] }>('/api/v1/translations/languages', { method: 'GET' });
      return res.languages || [];
    },

    create: async (params: {
      documentId: string;
      sourceLanguage?: string;
      targetLanguage: string;
      scope?: 'full' | 'pages' | 'section';
      scopeSpec?: Record<string, unknown>;
      glossary?: Record<string, string>;
    }): Promise<TranslationCreateResponse> => {
      return request<TranslationCreateResponse>('/api/v1/translations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    list: async (limit: number = 20, offset: number = 0): Promise<{ translations: TranslationJob[]; total: number }> => {
      return request<{ translations: TranslationJob[]; total: number }>(
        `/api/v1/translations?limit=${limit}&offset=${offset}`,
        { method: 'GET' }
      );
    },

    get: async (translationId: string): Promise<{ translation: TranslationJob; segments: TranslationSegment[]; job: JobStatusResponse | null }> => {
      return request<{ translation: TranslationJob; segments: TranslationSegment[]; job: JobStatusResponse | null }>(
        `/api/v1/translations/${translationId}`,
        { method: 'GET' }
      );
    },

    updateSegment: async (
      translationId: string,
      segmentId: string,
      payload: { translatedText: string; reviewed?: boolean }
    ): Promise<TranslationSegment> => {
      const res = await request<{ segment: TranslationSegment }>(
        `/api/v1/translations/${translationId}/segments/${segmentId}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      return res.segment;
    },

    exportReport: async (translationId: string, format: 'md' | 'json' | 'txt' | 'bilingual-html' = 'md'): Promise<string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/translations/${translationId}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export translation (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      return res.text();
    },
  },

  summaries: {
    create: async (params: {
      documentIds: string[];
      style?: SummaryStyle;
      lengthPreset?: SummaryLengthPreset;
      outputLanguage?: string;
    }): Promise<SummaryCreateResponse> => {
      return request<SummaryCreateResponse>('/api/v1/summaries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    list: async (limit: number = 20, offset: number = 0): Promise<{ summaries: SummaryRun[]; total: number }> => {
      return request<{ summaries: SummaryRun[]; total: number }>(
        `/api/v1/summaries?limit=${limit}&offset=${offset}`,
        { method: 'GET' }
      );
    },

    get: async (summaryId: string): Promise<{ summary: SummaryRun; job: JobStatusResponse | null }> => {
      return request<{ summary: SummaryRun; job: JobStatusResponse | null }>(`/api/v1/summaries/${summaryId}`, {
        method: 'GET',
      });
    },

    exportReport: async (summaryId: string, format: 'md' | 'json' | 'txt' = 'md'): Promise<string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/summaries/${summaryId}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export summary (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      return res.text();
    },
  },

  spreadsheets: {
    analyze: async (params: {
      documentId: string;
      versionId?: string;
      analysisType?: string;
    }): Promise<{ analysis: SpreadsheetAnalysis; job: JobStatusResponse }> => {
      return request<{ analysis: SpreadsheetAnalysis; job: JobStatusResponse }>(
        '/api/v1/spreadsheet-analyses',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        }
      );
    },

    create: async (params: {
      documentId: string;
      versionId?: string;
      analysisType?: string;
    }): Promise<{ analysis: SpreadsheetAnalysis; job: JobStatusResponse }> => {
      return request<{ analysis: SpreadsheetAnalysis; job: JobStatusResponse }>(
        '/api/v1/spreadsheet-analyses',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        }
      );
    },

    list: async (
      limit: number = 20,
      offset: number = 0
    ): Promise<{ analyses: SpreadsheetAnalysis[]; total: number }> => {
      return request<{ analyses: SpreadsheetAnalysis[]; total: number }>(
        `/api/v1/spreadsheet-analyses?limit=${limit}&offset=${offset}`,
        { method: 'GET' }
      );
    },

    get: async (id: string): Promise<{ analysis: SpreadsheetAnalysis }> => {
      return request<{ analysis: SpreadsheetAnalysis }>(`/api/v1/spreadsheet-analyses/${id}`, {
        method: 'GET',
      });
    },

    exportReport: async (id: string, format: 'json' | 'csv' | 'xlsx' = 'csv'): Promise<Blob | string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/spreadsheet-analyses/${id}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export spreadsheet analysis (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      if (format === 'json' || format === 'csv') {
        return res.text();
      }
      return res.blob();
    },
  },

  conversions: {
    create: async (params: {
      sourceDocumentId: string;
      sourceVersionId?: string;
      targetFormat: string;
      options?: { pageRange?: string; preserveTables?: boolean; preserveImages?: boolean };
    }): Promise<{ conversion: ConversionJob; job: JobStatusResponse }> => {
      return request<{ conversion: ConversionJob; job: JobStatusResponse }>('/api/v1/conversions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    createBatch: async (
      conversions: Array<{
        sourceDocumentId: string;
        sourceVersionId?: string;
        targetFormat: string;
        options?: { pageRange?: string; preserveTables?: boolean; preserveImages?: boolean };
      }>
    ): Promise<{ conversions: ConversionJob[]; jobs: JobStatusResponse[]; count: number }> => {
      return request<{ conversions: ConversionJob[]; jobs: JobStatusResponse[]; count: number }>(
        '/api/v1/conversions',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversions }),
        }
      );
    },

    list: async (
      limit: number = 20,
      offset: number = 0
    ): Promise<{ conversions: ConversionJob[]; total: number }> => {
      return request<{ conversions: ConversionJob[]; total: number }>(
        `/api/v1/conversions?limit=${limit}&offset=${offset}`,
        { method: 'GET' }
      );
    },

    get: async (id: string): Promise<{ conversion: ConversionJob }> => {
      return request<{ conversion: ConversionJob }>(`/api/v1/conversions/${id}`, {
        method: 'GET',
      });
    },

    getDownloadUrl: (id: string): string => {
      return `${API_BASE_URL}/api/v1/conversions/${id}/download`;
    },
  },

  reports: {
    create: async (params: {
      title?: string;
      reportType?: string;
      sourceDocumentIds?: string[];
      sourceRunIds?: string[];
      reviewNotes?: string;
    }): Promise<{ report: EvidenceReport }> => {
      return request<{ report: EvidenceReport }>('/api/v1/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    list: async (
      reportType?: string,
      limit: number = 20,
      offset: number = 0
    ): Promise<{ reports: EvidenceReport[]; total: number }> => {
      const qs = new URLSearchParams();
      if (reportType) qs.set('reportType', reportType);
      qs.set('limit', String(limit));
      qs.set('offset', String(offset));
      return request<{ reports: EvidenceReport[]; total: number }>(`/api/v1/reports?${qs.toString()}`, {
        method: 'GET',
      });
    },

    get: async (id: string): Promise<{ report: EvidenceReport }> => {
      return request<{ report: EvidenceReport }>(`/api/v1/reports/${id}`, {
        method: 'GET',
      });
    },

    exportReport: async (
      id: string,
      format: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | 'json' | 'html' = 'pdf'
    ): Promise<Blob | string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/reports/${id}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export evidence report (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      if (format === 'json' || format === 'csv' || format === 'txt' || format === 'html') {
        return res.text();
      }
      return res.blob();
    },
  },

  editor: {
    getState: async (documentId: string): Promise<EditorStateResponse> => {
      return request<EditorStateResponse>(`/api/v1/editor/${documentId}`, {
        method: 'GET',
      });
    },

    proposeEdit: async (
      documentId: string,
      params: {
        selectedText: string;
        instruction?: string;
        action?: 'rewrite' | 'shorten' | 'expand' | 'grammar' | 'clarity' | 'tone' | 'translate' | 'explain';
      }
    ): Promise<ProposeEditResponse> => {
      return request<ProposeEditResponse>(`/api/v1/editor/${documentId}/propose-edit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    saveRevision: async (
      documentId: string,
      params: {
        title?: string;
        contentHtml: string;
        contentText: string;
        aiChangeSummary?: string | null;
        baseVersionId?: string;
      }
    ): Promise<{ revision: EditorRevision }> => {
      return request<{ revision: EditorRevision }>(`/api/v1/editor/${documentId}/revisions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    },

    restoreRevision: async (
      documentId: string,
      revisionId: string
    ): Promise<{ revision: EditorRevision }> => {
      return request<{ revision: EditorRevision }>(
        `/api/v1/editor/${documentId}/restore/${revisionId}`,
        { method: 'POST' }
      );
    },

    exportRevision: async (
      documentId: string,
      format: 'docx' | 'pdf' | 'html' | 'md' = 'docx'
    ): Promise<Blob | string> => {
      const token = getAuthToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE_URL}/api/v1/editor/${documentId}/export?format=${format}`, {
        method: 'GET',
        headers,
      });
      if (!res.ok) {
        throw new ApiError(`Failed to export editor revision (${res.status})`, res.status, 'EXPORT_FAILED');
      }
      if (format === 'html' || format === 'md') {
        return res.text();
      }
      return res.blob();
    },
  },

  settings: {
    get: async (): Promise<{ settings: WorkspaceSettings; quota: QuotaStatus }> => {
      return request<{ settings: WorkspaceSettings; quota: QuotaStatus }>('/api/v1/settings', {
        method: 'GET',
      });
    },

    update: async (
      patch: Partial<{
        ui_language: string;
        default_ai_language: string;
        default_translation_language: string;
        auto_ocr_enabled: boolean;
        ocr_languages: string[];
        flag_low_confidence_ocr: boolean;
        ai_privacy_mode: 'cloud_failover' | 'local_only';
        reduced_motion: boolean;
      }>
    ): Promise<{ settings: WorkspaceSettings }> => {
      return request<{ settings: WorkspaceSettings }>('/api/v1/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    },

    exportData: async (): Promise<Record<string, unknown>> => {
      return request<Record<string, unknown>>('/api/v1/settings/export-data', {
        method: 'POST',
      });
    },

    deleteGuestData: async (): Promise<{
      workspaceId: string;
      deletedDocuments: number;
      deletedStorageObjects: number;
      purgedAt: string;
    }> => {
      return request<{
        workspaceId: string;
        deletedDocuments: number;
        deletedStorageObjects: number;
        purgedAt: string;
      }>('/api/v1/settings/guest-data', {
        method: 'DELETE',
      });
    },
  },
};
