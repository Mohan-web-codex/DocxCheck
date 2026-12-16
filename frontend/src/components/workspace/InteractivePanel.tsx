'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Loader2, Paperclip, Sparkles } from 'lucide-react';
import { api, ChatMessage, VerifiedCitation } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

interface InteractivePanelProps {
  activeDocumentId: string | null;
  pendingAutoSubmit?: { text: string; key: number } | null;
  onSelectCitation: (citation: VerifiedCitation) => void;
  onUploadFiles?: (files: FileList) => void;
}

export const InteractivePanel: React.FC<InteractivePanelProps> = ({
  activeDocumentId,
  pendingAutoSubmit,
  onSelectCitation,
  onUploadFiles,
}) => {
  const { documents } = useWorkspace();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const lastAutoKey = useRef<number | null>(null);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setError(null);
    const scopeIds = activeDocumentId ? [activeDocumentId] : documents.map((d) => d.id);

    const optimisticUser: ChatMessage = {
      id: `user_${Date.now()}`,
      sessionId: sessionId || 'pending',
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const astId = `ast_${Date.now()}`;
    const optimisticAst: ChatMessage = {
      id: astId,
      sessionId: sessionId || 'pending',
      role: 'assistant',
      content: '',
      citations: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser, optimisticAst]);

    try {
      let sid = sessionId;
      if (!sid) {
        const created = await api.chat.createSession({ title: 'Ask Doc Session', documentScopeIds: scopeIds });
        sid = created.id;
        setSessionId(sid);
      }

      await api.chat.streamMessage(
        sid,
        { message: trimmed, documentScopeIds: scopeIds },
        {
          onToken: (delta) => {
            setMessages((prev) =>
              prev.map((m) => (m.id === astId ? { ...m, content: m.content + delta } : m))
            );
          },
          onCitations: (cits) => {
            setMessages((prev) => prev.map((m) => (m.id === astId ? { ...m, citations: cits } : m)));
          },
          onError: (err) => setError(err.message),
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get response');
    } finally {
      setSending(false);
    }
  };

  useEffect(() => {
    if (pendingAutoSubmit && pendingAutoSubmit.key !== lastAutoKey.current) {
      lastAutoKey.current = pendingAutoSubmit.key;
      sendMessage(pendingAutoSubmit.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingAutoSubmit]);

  return (
    <div className="h-full flex flex-col bg-[#FBF9F5]">
      <div className="h-12 px-4 bg-white border-b border-[#E6E2D8] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-xs font-heading font-bold text-[#141413]">
          <Sparkles className="w-4 h-4 text-[#D9381E]" />
          <span>Ask Doc &mdash; Grounded Chat</span>
        </div>
        <span className="text-[11px] font-mono text-[#57534E]">{documents.length} docs in scope</span>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="p-6 rounded-2xl bg-white border border-[#E6E2D8] text-xs text-[#57534E] space-y-2">
            <div className="font-heading font-bold text-[#141413]">Ready for document-grounded questions</div>
            <p>Ask about clauses, obligations, dates, metrics, or discrepancies. Click any citation badge to jump to the source page.</p>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex flex-col gap-2 ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#141413] text-white'
                  : 'bg-white border border-[#E6E2D8] text-[#141413]'
              }`}
            >
              <div className="whitespace-pre-wrap">{m.content}</div>
              {m.citations && m.citations.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-[#ECE9E0] space-y-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#57534E]">
                    Verified Citations ({m.citations.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {m.citations.map((cit) => (
                      <button
                        key={`${m.id}_${cit.chunkId}`}
                        type="button"
                        onClick={() => onSelectCitation(cit)}
                        className="px-2.5 py-1 rounded-lg bg-[#EFF4F8] border border-[#C5D4E3] text-[11px] font-mono font-semibold text-[#3B5978] hover:border-[#3B5978] transition-colors"
                      >
                        [{cit.index}] p. {cit.page}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-[#57534E] px-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D9381E]" />
            <span>Synthesizing grounded answer...</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E]">{error}</div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const val = input;
          setInput('');
          sendMessage(val);
        }}
        className="p-3 bg-white border-t border-[#E6E2D8] flex items-center gap-2 shrink-0"
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.xlsx,.csv,.md,.png,.jpg,.jpeg,.webp"
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length && onUploadFiles) {
              onUploadFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        {onUploadFiles && (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="p-2 rounded-xl bg-[#F3F0E8] hover:bg-[#E6E2D8] text-[#141413] transition-colors shrink-0"
            title="Attach document"
          >
            <Paperclip className="w-4 h-4" />
          </button>
        )}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask anything about your documents..."
          className="flex-1 bg-[#FBF9F5] border border-[#E6E2D8] rounded-xl px-3 py-2 text-xs text-[#141413] focus:outline-none focus:border-[#141413]"
        />
        <button
          type="submit"
          disabled={!input.trim() || sending}
          className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-[#D9381E] hover:bg-[#B82E18] disabled:opacity-45 text-white text-xs font-semibold transition-colors shrink-0"
        >
          <span>Ask</span>
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
