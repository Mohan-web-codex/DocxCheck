'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Send,
  Sparkles,
  FileSearch,
  Activity,
  Paperclip,
  Loader2,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Copy,
  Download,
  Trash2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldAlert,
  GitCompareArrows,
  Languages,
  LayoutPanelTop,
  FileText,
} from 'lucide-react';
import {
  api,
  ApiError,
  ChatMessage,
  VerifiedCitation,
  SourceTraceResult,
  AiSignalsResult,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

interface InteractivePanelProps {
  initialPrompt?: string;
  pendingAutoSubmit?: { text: string; key: number } | null;
  onBackToHero?: () => void;
  activeDocumentId: string | null;
  onSelectCitation: (citation: VerifiedCitation) => void;
  onUploadFiles: (files: FileList) => void;
  uploadStates: Array<{ name: string; progress: number; stage: string; error?: string }>;
}

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil' },
  { code: 'hi', label: 'Hindi' },
  { code: 'te', label: 'Telugu' },
  { code: 'ml', label: 'Malayalam' },
  { code: 'kn', label: 'Kannada' },
];

export const InteractivePanel: React.FC<InteractivePanelProps> = ({
  initialPrompt = '',
  pendingAutoSubmit = null,
  onBackToHero,
  activeDocumentId,
  onSelectCitation,
  onUploadFiles,
  uploadStates,
}) => {
  const {
    authStatus,
    authError,
    user,
    documents,
    initOrRefreshSession,
    refreshQuotas,
    linkAccount,
  } = useWorkspace();

  const [activeTab, setActiveTab] = useState<'chat' | 'ai-signals' | 'source-trace'>('chat');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState<string>(initialPrompt);

  // Composer options
  const [selectedScopeIds, setSelectedScopeIds] = useState<string[]>([]);
  const [responseLanguage, setResponseLanguage] = useState<string>('en');
  const [outputFormat, setOutputFormat] = useState<'concise' | 'detailed' | 'bullet'>('detailed');
  const [showScopeDropdown, setShowScopeDropdown] = useState<boolean>(false);

  // Streaming & Error states
  const [isStreaming, setIsStreaming] = useState<boolean>(false);
  const [streamingContent, setStreamingContent] = useState<string>('');
  const [chatError, setChatError] = useState<{ message: string; isQuota?: boolean; retryPrompt?: string } | null>(null);
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Account upgrade banner state
  const [showUpgradeForm, setShowUpgradeForm] = useState<boolean>(false);
  const [upgradeEmail, setUpgradeEmail] = useState<string>('');
  const [upgradeBusy, setUpgradeBusy] = useState<boolean>(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);

  // Inspector tool states (AI Signals & Source Trace)
  const [aiSignalsLoading, setAiSignalsLoading] = useState<boolean>(false);
  const [aiSignalsResult, setAiSignalsResult] = useState<AiSignalsResult | null>(null);
  const [aiSignalsError, setAiSignalsError] = useState<{ message: string; isQuota?: boolean } | null>(null);

  const [sourceTraceLoading, setSourceTraceLoading] = useState<boolean>(false);
  const [includeExternalTrace, setIncludeExternalTrace] = useState<boolean>(false);
  const [sourceTraceResult, setSourceTraceResult] = useState<SourceTraceResult | null>(null);
  const [sourceTraceError, setSourceTraceError] = useState<{ message: string; isQuota?: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const lastAutoKeyRef = useRef<number | null>(null);

  useEffect(() => {
    if (initialPrompt) setInput(initialPrompt);
  }, [initialPrompt]);

  useEffect(() => {
    if (
      pendingAutoSubmit &&
      pendingAutoSubmit.text.trim() &&
      pendingAutoSubmit.key !== lastAutoKeyRef.current &&
      authStatus === 'ready'
    ) {
      lastAutoKeyRef.current = pendingAutoSubmit.key;
      handleSend(pendingAutoSubmit.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoSubmit, authStatus]);

  // Default scope includes all uploaded documents until user narrows selection
  useEffect(() => {
    if (documents.length > 0 && selectedScopeIds.length === 0) {
      setSelectedScopeIds(documents.map((d) => d.id));
    }
  }, [documents, selectedScopeIds.length]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  const ensureSession = async (): Promise<string> => {
    if (sessionId) return sessionId;
    const scope = selectedScopeIds.length > 0 ? selectedScopeIds : documents.map((d) => d.id);
    const created = await api.chat.createSession({
      title: 'Ask Doc Session',
      documentScopeIds: scope,
      responseLanguage,
    });
    setSessionId(created.id);
    return created.id;
  };

  const handleSend = async (overridePrompt?: string, regenerateMessageId?: string) => {
    const query = (overridePrompt ?? input).trim();
    if (!query || isStreaming || authStatus !== 'ready') return;

    const scope = selectedScopeIds.length > 0 ? selectedScopeIds : documents.map((d) => d.id);
    if (!overridePrompt) setInput('');
    setChatError(null);
    setIsStreaming(true);
    setStreamingContent('');

    if (!regenerateMessageId) {
      const tempUserMsg: ChatMessage = {
        id: `temp_user_${Date.now()}`,
        sessionId: sessionId || 'pending',
        role: 'user',
        content: query,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, tempUserMsg]);
    }

    try {
      const sid = await ensureSession();
      let accumulated = '';
      let streamStructured: ChatMessage['structuredPayload'] = null;
      let streamCitations: VerifiedCitation[] = [];
      let streamSuggestions: string[] = [];

      await api.chat.streamMessage(
        sid,
        {
          message: query,
          documentScopeIds: scope,
          responseLanguage,
          outputFormat,
          regenerateMessageId,
        },
        {
          onToken: (delta) => {
            accumulated += delta;
            setStreamingContent(accumulated);
          },
          onStructured: (structured) => {
            streamStructured = structured;
          },
          onCitations: (citations) => {
            streamCitations = citations;
          },
          onSuggestions: (s) => {
            streamSuggestions = s.followUpQuestions || [];
          },
          onDone: (done) => {
            const finalMsg: ChatMessage = {
              id: done.messageId,
              sessionId: sid,
              role: 'assistant',
              content: accumulated,
              structuredPayload: streamStructured,
              citations: streamCitations,
              followUpQuestions: streamSuggestions,
              grounded: done.grounded,
              modelProvider: done.provider || null,
              modelId: done.modelId || null,
              latencyMs: done.latencyMs,
              createdAt: new Date().toISOString(),
            };
            setMessages((prev) => [...prev, finalMsg]);
            setStreamingContent('');
          },
          onError: (err) => {
            setChatError({ message: err.message || 'AI response error', retryPrompt: query });
          },
        }
      );

      await refreshQuotas();
    } catch (err) {
      if (err instanceof ApiError) {
        const isQuota = err.statusCode === 429 && (err.errorCode === 'QUOTA_EXCEEDED' || err.quotaInfo?.upgradePrompt);
        setChatError({
          message: err.message,
          isQuota,
          retryPrompt: query,
        });
        if (isQuota) setShowUpgradeForm(true);
      } else {
        setChatError({
          message: err instanceof Error ? err.message : 'Request failed. Please retry.',
          retryPrompt: query,
        });
      }
      await refreshQuotas();
    } finally {
      setIsStreaming(false);
    }
  };

  const handleClearSession = async () => {
    if (sessionId) {
      await api.chat.deleteSession(sessionId).catch(() => {});
    }
    setSessionId(null);
    setMessages([]);
    setChatError(null);
  };

  const handleExport = async (format: 'md' | 'json') => {
    if (!sessionId) return;
    try {
      const content = await api.chat.exportSession(sessionId, format);
      const blob = new Blob([content], { type: format === 'json' ? 'application/json' : 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `docxcheck-ask-doc.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setChatError({ message: err instanceof Error ? err.message : 'Export failed' });
    }
  };

  const handleRunAiSignals = async () => {
    const targetDocId = activeDocumentId || documents[0]?.id;
    if (!targetDocId) return;
    setAiSignalsLoading(true);
    setAiSignalsError(null);
    try {
      const res = await api.askDoc.runAiSignals(targetDocId);
      setAiSignalsResult(res);
      await refreshQuotas();
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 429) {
        setAiSignalsError({ message: err.message, isQuota: true });
        setShowUpgradeForm(true);
      } else {
        setAiSignalsError({ message: err instanceof Error ? err.message : 'AI Signal scan failed' });
      }
    } finally {
      setAiSignalsLoading(false);
    }
  };

  const handleRunSourceTrace = async () => {
    const targetDocId = activeDocumentId || documents[0]?.id;
    if (!targetDocId) return;
    setSourceTraceLoading(true);
    setSourceTraceError(null);
    try {
      const res = await api.askDoc.runSourceTrace(targetDocId, includeExternalTrace);
      setSourceTraceResult(res);
      await refreshQuotas();
    } catch (err) {
      if (err instanceof ApiError && err.statusCode === 429) {
        setSourceTraceError({ message: err.message, isQuota: true });
        setShowUpgradeForm(true);
      } else {
        setSourceTraceError({ message: err instanceof Error ? err.message : 'Source Trace failed' });
      }
    } finally {
      setSourceTraceLoading(false);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upgradeEmail.includes('@') || upgradeBusy) return;
    setUpgradeBusy(true);
    setUpgradeNotice(null);
    try {
      await linkAccount(upgradeEmail.trim());
      setUpgradeNotice('Workspace linked and upgraded! Your documents and quota limits were preserved.');
      setShowUpgradeForm(false);
      setChatError(null);
    } catch (err) {
      setUpgradeNotice(err instanceof Error ? err.message : 'Unable to link account.');
    } finally {
      setUpgradeBusy(false);
    }
  };

  return (
    <div className="w-full h-full bg-white flex flex-col min-h-0">
      {/* Inline Account Link Upgrade Drawer (shown on 429 quota hit or link completion) */}
      {(showUpgradeForm || upgradeNotice) && (
        <div className="px-4 py-3 bg-primary-soft border-b border-primary/20 text-xs space-y-2 shrink-0">
          {upgradeNotice && (
            <div className="flex items-center gap-2 text-text-main font-medium">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
              <span>{upgradeNotice}</span>
            </div>
          )}
          {showUpgradeForm && user?.isAnonymous && (
            <form onSubmit={handleLinkSubmit} className="flex items-center gap-2">
              <input
                type="email"
                required
                value={upgradeEmail}
                onChange={(e) => setUpgradeEmail(e.target.value)}
                placeholder="Enter email to preserve workspace & unlock 100 msgs/day..."
                aria-label="Email for account upgrade"
                className="flex-1 bg-surface border border-border-default rounded-lg px-2.5 py-1.5 text-xs text-text-main"
              />
              <button
                type="submit"
                disabled={upgradeBusy}
                className="px-3 py-1.5 bg-primary text-white hover:bg-primary-hover rounded-lg font-semibold disabled:opacity-50"
              >
                {upgradeBusy ? 'Linking...' : 'Save Work'}
              </button>
            </form>
          )}
        </div>
      )}

      {/* Auth Unauthorized / Expired State Banner */}
      {(authStatus === 'unauthorized' || authStatus === 'expired' || authStatus === 'error') && (
        <div className="m-4 p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
          <div className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="w-4 h-4 text-danger shrink-0" />
            <span>
              {authStatus === 'expired'
                ? 'Guest session has expired.'
                : authStatus === 'unauthorized'
                ? 'Session authorization invalid or missing.'
                : 'Unable to initialize workspace session.'}
            </span>
          </div>
          {authError && <p className="text-[11px] text-red-700">{authError}</p>}
          <button
            type="button"
            onClick={() => initOrRefreshSession(true)}
            className="px-3 py-1.5 bg-primary text-white rounded-lg font-semibold hover:bg-primary-hover"
          >
            Start Fresh Guest Session
          </button>
        </div>
      )}

      {/* Inspector Tabs: Chat | AI Signals | Source Trace + Split/Prompt Switch */}
      <div className="h-12 border-b border-[#E2DFD6] px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0 bg-white">
        <div className="flex items-center gap-1" role="tablist" aria-label="Ask Doc Inspector Tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'chat'}
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'chat'
                ? 'bg-[#FCEEED] text-[#C93B26] font-semibold'
                : 'text-[#525049] hover:text-[#171614]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Chat</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ai-signals'}
            onClick={() => setActiveTab('ai-signals')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'ai-signals'
                ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                : 'text-[#525049] hover:text-[#171614]'
            }`}
          >
            <Activity className="w-3.5 h-3.5 shrink-0" />
            <span>AI Signals</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'source-trace'}
            onClick={() => setActiveTab('source-trace')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'source-trace'
                ? 'bg-[#EEF7F2] text-[#1A6B4A] font-semibold'
                : 'text-[#525049] hover:text-[#171614]'
            }`}
          >
            <FileSearch className="w-3.5 h-3.5 shrink-0" />
            <span>Source Trace</span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {activeTab === 'chat' && (sessionId || messages.length > 0) && (
            <>
              <button
                type="button"
                onClick={() => handleExport('md')}
                className="px-2 py-1 text-[10px] font-mono text-[#525049] hover:text-[#171614] rounded hover:bg-[#EFECE4] flex items-center gap-1"
                title="Export Conversation (.md)"
                aria-label="Export conversation as Markdown"
              >
                <Download className="w-3 h-3" />
                <span>.md</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('json')}
                className="px-2 py-1 text-[10px] font-mono text-[#525049] hover:text-[#171614] rounded hover:bg-[#EFECE4]"
                title="Export Conversation (.json)"
                aria-label="Export conversation as JSON"
              >
                <span>.json</span>
              </button>
              <button
                type="button"
                onClick={handleClearSession}
                className="p-1.5 text-[#525049] hover:text-[#B91C1C] rounded hover:bg-[#EFECE4]"
                title="Clear Session"
                aria-label="Clear chat session"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {onBackToHero && (
            <button
              type="button"
              onClick={onBackToHero}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F4F2EC] hover:bg-[#EAE6DC] border border-[#E2DFD6] text-[11px] font-semibold text-[#171614] transition-colors whitespace-nowrap"
              title="Return to clean full-width prompt launcher"
            >
              <LayoutPanelTop className="w-3 h-3 text-[#C93B26]" />
              <span>New Prompt</span>
            </button>
          )}
        </div>
      </div>

      {/* Upload & Processing Progress Banners */}
      {uploadStates.length > 0 && (
        <div className="px-4 py-2 bg-[#F4F2EC] border-b border-[#ECE9E0] space-y-1.5 shrink-0">
          {uploadStates.map((u, idx) => (
            <div key={idx} className="text-[11px] flex items-center justify-between gap-2">
              <span className="truncate font-medium text-[#171614] max-w-[200px]">{u.name}</span>
              {u.error ? (
                <span className="text-[#B91C1C] font-medium">{u.error}</span>
              ) : (
                <span className="font-mono text-[#C93B26] tabular-nums">
                  {u.stage} ({u.progress}%)
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 1: CHAT */}
      {activeTab === 'chat' && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6 space-y-4">
            {authStatus === 'loading' ? (
              <div className="space-y-3" aria-label="Loading workspace">
                <div className="h-24 rounded-2xl bg-[#EFECE4] animate-pulse" />
                <div className="h-20 rounded-2xl bg-[#EFECE4] animate-pulse" />
              </div>
            ) : messages.length === 0 && !isStreaming ? (
              /* Empty State with Prompt Suggestions + 3 Crisp Feature Cards */
              <div className="space-y-4">
                <div className="p-4 sm:p-5 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] space-y-2.5">
                  <h2 className="text-base font-display font-semibold text-[#171614]">
                    Ask Doc &mdash; Grounded Evidence Assistant
                  </h2>
                  <p className="text-xs text-[#525049] leading-relaxed">
                    Every answer checks your selected workspace documents first, cites exact pages and sections, and refuses clearly if no evidence exists.
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1.5">
                    {[
                      'Summarize the main findings with page citations',
                      'What deadlines, metrics, or key clauses are in this document?',
                      'List any methodology assumptions or limitations stated',
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => handleSend(suggestion)}
                        disabled={documents.length === 0 || authStatus !== 'ready'}
                        title={documents.length === 0 ? 'Upload a document first to run prompts' : suggestion}
                        className="text-left text-[11px] px-2.5 py-1.5 rounded-xl bg-white hover:border-[#C93B26] border border-[#E2DFD6] text-[#171614] transition-colors disabled:opacity-50"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Three Prominent Sub-Feature Cards (full 1px archival cards, zero clipping) */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <Link
                    href="/workspace/compare"
                    className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] hover:border-[#C93B26] transition-colors flex flex-col gap-1.5 group"
                  >
                    <GitCompareArrows className="w-4 h-4 text-[#C93B26]" />
                    <span className="text-xs font-semibold text-[#171614] group-hover:text-[#C93B26]">
                      Compare Documents
                    </span>
                    <span className="text-[11px] text-[#525049] leading-snug">
                      Side-by-side similarity &amp; passage alignment
                    </span>
                  </Link>

                  <Link
                    href="/workspace/summarize-translate?mode=translate"
                    className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] hover:border-[#1D4ED8] transition-colors flex flex-col gap-1.5 group"
                  >
                    <Languages className="w-4 h-4 text-[#1D4ED8]" />
                    <span className="text-xs font-semibold text-[#171614] group-hover:text-[#1D4ED8]">
                      Translate Documents
                    </span>
                    <span className="text-[11px] text-[#525049] leading-snug">
                      Glossary-locked localized review
                    </span>
                  </Link>

                  <button
                    type="button"
                    onClick={() => handleSend('Provide a structured executive summary of the selected documents.')}
                    disabled={documents.length === 0 || authStatus !== 'ready'}
                    className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] hover:border-[#1A6B4A] transition-colors flex flex-col gap-1.5 text-left group disabled:opacity-50"
                  >
                    <FileText className="w-4 h-4 text-[#1A6B4A]" />
                    <span className="text-xs font-semibold text-[#171614] group-hover:text-[#1A6B4A]">
                      Summarize Documents
                    </span>
                    <span className="text-[11px] text-[#525049] leading-snug">
                      Extract key takeaways &amp; cited bullet points
                    </span>
                  </button>
                </div>
              </div>
            ) : (
              /* Messages Stream */
              <div className="space-y-4">
                {messages.map((msg) => {
                  const isExpanded = expandedCitations[msg.id] ?? true;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                    >
                      {msg.role === 'user' ? (
                        <div className="max-w-[85%] rounded-2xl bg-[#171614] text-white px-3.5 py-2.5 text-xs leading-relaxed">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="w-full rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] p-4 space-y-3 text-xs">
                          {/* Header Metadata */}
                          <div className="flex items-center justify-between text-[11px] text-text-muted">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full font-semibold ${
                                  msg.grounded === false
                                    ? 'bg-amber-100 text-amber-900'
                                    : 'bg-mint/30 text-text-main'
                                }`}
                              >
                                {msg.grounded === false ? 'No Evidence Found' : 'Evidence Grounded'}
                              </span>
                              {msg.modelProvider && (
                                <span className="font-mono text-[10px]">
                                  {msg.modelProvider}
                                  {msg.latencyMs ? ` · ${msg.latencyMs}ms` : ''}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(msg.content);
                                  setCopiedId(msg.id);
                                  setTimeout(() => setCopiedId(null), 1500);
                                }}
                                className="p-1 text-text-muted hover:text-text-main rounded"
                                aria-label="Copy answer"
                                title="Copy"
                              >
                                {copiedId === msg.id ? <CheckCircle2 className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSend(messages[messages.indexOf(msg) - 1]?.content || 'Regenerate', msg.id)}
                                className="p-1 text-text-muted hover:text-text-main rounded"
                                aria-label="Regenerate response"
                                title="Regenerate"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Answer Body */}
                          <div className="text-text-main leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                          </div>

                          {/* Collapsible Verified Citations */}
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="pt-2 border-t border-border-default space-y-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCitations((prev) => ({ ...prev, [msg.id]: !isExpanded }))
                                }
                                className="flex items-center gap-1 text-[11px] font-semibold text-text-main"
                              >
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                <span>Verified Evidence Citations ({msg.citations.length})</span>
                              </button>

                              {isExpanded && (
                                <div className="space-y-1.5">
                                  {msg.citations.map((cit) => (
                                    <button
                                      key={`${msg.id}_${cit.chunkId}`}
                                      type="button"
                                      onClick={() => onSelectCitation(cit)}
                                      className="w-full text-left p-2.5 rounded-xl bg-white border border-[#E2DFD6] hover:border-[#1D4ED8] transition-colors"
                                    >
                                      <div className="font-semibold text-[11px] text-[#1D4ED8] font-mono">
                                        [{cit.index}] {cit.documentName || 'Document'} &middot; p. {cit.page}
                                        {cit.section ? ` · ${cit.section}` : ''}
                                      </div>
                                      <div className="text-[11px] text-text-muted line-clamp-2 mt-0.5">
                                        &ldquo;{cit.excerpt}&rdquo;
                                      </div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Follow-up Question Chips */}
                          {msg.followUpQuestions && msg.followUpQuestions.length > 0 && (
                            <div className="pt-2 flex flex-wrap gap-1.5">
                              {msg.followUpQuestions.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  onClick={() => handleSend(q)}
                                  className="text-[11px] px-2.5 py-1 rounded-full bg-surface border border-border-default hover:border-primary text-text-main transition-colors"
                                >
                                  {q}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Active SSE Token Stream Preview */}
                {isStreaming && (
                  <div className="w-full rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] p-4 space-y-2 text-xs">
                    <div className="flex items-center gap-2 text-[11px] text-[#C93B26] font-medium">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Streaming grounded response...</span>
                    </div>
                    {streamingContent && (
                      <div className="text-text-main leading-relaxed whitespace-pre-wrap">
                        {streamingContent}
                      </div>
                    )}
                  </div>
                )}

                {/* Failed / Quota Exceeded State */}
                {chatError && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-danger shrink-0 mt-0.5" />
                      <span>{chatError.message}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {chatError.retryPrompt && !chatError.isQuota && (
                        <button
                          type="button"
                          onClick={() => handleSend(chatError.retryPrompt)}
                          className="px-2.5 py-1 bg-surface border border-red-300 rounded-lg font-semibold text-red-900 hover:bg-red-100"
                        >
                          Retry
                        </button>
                      )}
                      {chatError.isQuota && user?.isAnonymous && (
                        <button
                          type="button"
                          onClick={() => setShowUpgradeForm(true)}
                          className="px-3 py-1 bg-primary text-white rounded-lg font-semibold hover:bg-primary-hover"
                        >
                          Create Free Account for 100 Messages/Day
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Main AI Composer */}
          <div className="p-3 border-t border-border-default bg-surface space-y-2 shrink-0">
            {/* Scope, Language & Structured Output Bar */}
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowScopeDropdown((p) => !p)}
                  className="px-2 py-1 rounded-lg bg-surface-subtle border border-border-subtle text-text-main font-medium flex items-center gap-1"
                >
                  <span>
                    Scope:{' '}
                    {selectedScopeIds.length === 0 || selectedScopeIds.length === documents.length
                      ? `All Docs (${documents.length})`
                      : `${selectedScopeIds.length} Selected`}
                  </span>
                  <ChevronDown className="w-3 h-3" />
                </button>
                {showScopeDropdown && (
                  <div className="absolute bottom-full left-0 mb-1 w-64 bg-surface border border-border-default rounded-xl shadow-lg p-2 z-30 space-y-1 max-h-48 overflow-auto">
                    {documents.length === 0 ? (
                      <div className="text-text-muted p-1">No uploaded documents yet</div>
                    ) : (
                      documents.map((doc) => {
                        const checked = selectedScopeIds.includes(doc.id);
                        return (
                          <label key={doc.id} className="flex items-center gap-2 p-1 hover:bg-surface-subtle rounded cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedScopeIds((prev) => [...new Set([...prev, doc.id])]);
                                } else {
                                  setSelectedScopeIds((prev) => prev.filter((id) => id !== doc.id));
                                }
                              }}
                            />
                            <span className="truncate text-text-main">{doc.title}</span>
                          </label>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <select
                aria-label="Response language"
                value={responseLanguage}
                onChange={(e) => setResponseLanguage(e.target.value)}
                className="bg-surface-subtle border border-border-subtle rounded-lg px-2 py-1 text-text-main"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Structured output format"
                value={outputFormat}
                onChange={(e) => setOutputFormat(e.target.value as 'concise' | 'detailed' | 'bullet')}
                className="bg-surface-subtle border border-border-subtle rounded-lg px-2 py-1 text-text-main"
              >
                <option value="concise">Concise</option>
                <option value="detailed">Detailed</option>
                <option value="bullet">Bullet Breakdown</option>
              </select>
            </div>

            {/* Prompt Input + Attachment */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-end gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    onUploadFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 bg-[#F4F2EC] border border-[#E2DFD6] rounded-xl text-[#525049] hover:text-[#171614]"
                aria-label="Attach documents"
                title="Upload PDF, DOCX, XLSX, CSV, TXT, or scans"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend();
                  }
                }}
                placeholder={
                  documents.length === 0
                    ? 'Attach a document first, then ask a question...'
                    : 'Ask a question grounded in your documents...'
                }
                aria-label="Ask Doc question composer"
                className="flex-1 bg-[#FAF9F5] border border-[#E2DFD6] rounded-xl px-3 py-2 text-xs text-[#171614] placeholder:text-[#525049]/70 focus:outline-none focus:border-[#C93B26] resize-none"
              />

              <button
                type="submit"
                disabled={!input.trim() || isStreaming || authStatus !== 'ready'}
                title={
                  documents.length === 0
                    ? 'Upload at least one document first'
                    : !input.trim()
                    ? 'Type a question to send'
                    : 'Send message'
                }
                className="p-2.5 bg-[#C93B26] text-white rounded-xl hover:bg-[#A92E1C] disabled:opacity-45 transition-colors shrink-0"
                aria-label="Send message"
              >
                {isStreaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </form>

            {(documents.length === 0 || !input.trim()) && (
              <p className="text-[11px] text-[#525049] px-0.5">
                {documents.length === 0
                  ? 'Attach a file above to enable grounded Ask Doc Q&A, AI Signals, and Source Trace.'
                  : 'Enter a question above to inspect cited passages across selected scope.'}
              </p>
            )}
          </div>
        </>
      )}

      {/* TAB 2: AI SIGNALS */}
      {activeTab === 'ai-signals' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-semibold text-base text-[#171614]">Point-by-Point AI Writing Signals</h3>
              <button
                type="button"
                disabled={aiSignalsLoading || (!activeDocumentId && documents.length === 0)}
                onClick={handleRunAiSignals}
                className="px-3 py-1.5 bg-[#1D4ED8] text-white rounded-xl font-semibold hover:opacity-90 disabled:opacity-45 shrink-0"
              >
                {aiSignalsLoading ? 'Scanning...' : 'Run AI Signal Scan'}
              </button>
            </div>
            <p className="text-[11px] text-[#525049]">
              Probabilistic style signals for review only &mdash; not definitive proof of AI or human authorship.
            </p>
            {!activeDocumentId && documents.length === 0 && (
              <p className="text-[11px] font-medium text-[#C93B26]">
                Upload a document first to run a point-by-point signal scan.
              </p>
            )}
          </div>

          {aiSignalsError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900">
              {aiSignalsError.message}
            </div>
          )}

          {aiSignalsResult && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-surface border border-border-default flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-text-muted">Document Summary</div>
                  <div className="font-heading font-bold text-sm capitalize text-text-main">
                    Overall Signal: {aiSignalsResult.result.documentSummary.overallBand}
                  </div>
                </div>
                <span className="font-mono text-[11px] px-2 py-1 rounded bg-surface-subtle">
                  {aiSignalsResult.result.documentSummary.totalPoints} Segments
                </span>
              </div>

              <div className="space-y-2">
                {aiSignalsResult.result.points.map((pt) => (
                  <div key={pt.pointIndex} className="p-3 rounded-xl bg-surface border border-border-subtle space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] text-text-muted">
                        Point #{pt.pointIndex + 1} · p. {pt.page} · {pt.wordCount} words
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${
                          pt.signalBand === 'high'
                            ? 'bg-red-100 text-red-800'
                            : pt.signalBand === 'moderate'
                            ? 'bg-amber-100 text-amber-900'
                            : pt.signalBand === 'low'
                            ? 'bg-mint/30 text-text-main'
                            : 'bg-surface-subtle text-text-muted'
                        }`}
                      >
                        {pt.signalBand}
                      </span>
                    </div>
                    <p className="text-[11px] text-text-main line-clamp-2">&ldquo;{pt.excerpt}&rdquo;</p>
                    <div className="text-[10px] text-text-muted">
                      {pt.reasons.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SOURCE TRACE */}
      {activeTab === 'source-trace' && (
        <div className="min-h-0 flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#E2DFD6] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-semibold text-base text-[#171614]">Source Provenance Trace</h3>
              <button
                type="button"
                disabled={sourceTraceLoading || (!activeDocumentId && documents.length === 0)}
                onClick={handleRunSourceTrace}
                className="px-3 py-1.5 bg-[#1A6B4A] text-white rounded-xl font-semibold hover:opacity-90 disabled:opacity-45 shrink-0"
              >
                {sourceTraceLoading ? 'Tracing...' : 'Run Source Trace'}
              </button>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-[#171614] cursor-pointer">
              <input
                type="checkbox"
                checked={includeExternalTrace}
                onChange={(e) => setIncludeExternalTrace(e.target.checked)}
              />
              <span>Include verified external academic sources (OpenAlex, Crossref, Wikipedia)</span>
            </label>
            {!activeDocumentId && documents.length === 0 && (
              <p className="text-[11px] font-medium text-[#C93B26]">
                Upload a document first to trace internal &amp; external provenance.
              </p>
            )}
          </div>

          {sourceTraceError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-900">
              {sourceTraceError.message}
            </div>
          )}

          {sourceTraceResult && (
            <div className="space-y-4">
              <div className="space-y-2">
                <h4 className="font-semibold text-text-main">
                  Internal Workspace Matches ({sourceTraceResult.result.internalMatches.length})
                </h4>
                {sourceTraceResult.result.internalMatches.length === 0 ? (
                  <p className="text-[11px] text-text-muted">No overlapping passages found in other workspace documents.</p>
                ) : (
                  sourceTraceResult.result.internalMatches.map((m, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-surface border border-border-default space-y-1">
                      <div className="flex justify-between font-semibold text-[11px]">
                        <span>{m.matchedDocumentTitle || m.matchedDocumentId}</span>
                        <span className="text-primary font-mono">{m.overlapScore}% overlap</span>
                      </div>
                      <div className="text-[10px] text-text-muted font-mono">
                        Source p.{m.sourcePage} &rarr; Matched p.{m.matchedPage}
                      </div>
                      <p className="text-[11px] text-text-muted line-clamp-2">&ldquo;{m.matchedExcerpt}&rdquo;</p>
                    </div>
                  ))
                )}
              </div>

              {sourceTraceResult.result.externalMatches.length > 0 && (
                <div className="space-y-2">
                  <h4 className="font-semibold text-text-main">
                    Verified External References ({sourceTraceResult.result.externalMatches.length})
                  </h4>
                  {sourceTraceResult.result.externalMatches.map((ext, idx) => (
                    <a
                      key={idx}
                      href={ext.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block p-3 rounded-xl bg-surface border border-border-default hover:border-primary space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold text-[11px] text-primary">
                        <span className="truncate">{ext.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </div>
                      <div className="text-[10px] text-text-muted font-mono uppercase">
                        {ext.source} {ext.doi ? `· DOI: ${ext.doi}` : ''}
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
