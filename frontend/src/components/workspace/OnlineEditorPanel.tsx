'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { AlertCircle, Bold, Check, Download, Italic, List, Loader2, Save, Sparkles } from 'lucide-react';
import { api, EditorStateResponse, ProposeEditResponse } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const ACTIONS: Array<{ id: 'rewrite' | 'shorten' | 'expand' | 'grammar' | 'clarity' | 'tone'; label: string }> = [
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'shorten', label: 'Shorten' },
  { id: 'expand', label: 'Expand' },
  { id: 'grammar', label: 'Fix Grammar' },
  { id: 'clarity', label: 'Improve Clarity' },
  { id: 'tone', label: 'Legal Tone' },
];

export const OnlineEditorPanel: React.FC = () => {
  const { documents } = useWorkspace();
  const [selectedDocId, setSelectedDocId] = useState('');
  const [editorState, setEditorState] = useState<EditorStateResponse | null>(null);
  const [instruction, setInstruction] = useState('');
  const [proposing, setProposing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [proposal, setProposal] = useState<ProposeEditResponse | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const editor = useEditor({
    extensions: [StarterKit],
    content: '<p>Select an indexed document above to edit safely without mutating the immutable v1 original.</p>',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none focus:outline-none min-h-[340px] p-5 text-[#141413] leading-relaxed font-sans',
      },
    },
  });

  useEffect(() => {
    if (documents.length > 0 && !selectedDocId) {
      setSelectedDocId(documents[0].id);
    }
  }, [documents, selectedDocId]);

  const loadDoc = useCallback(
    async (docId: string) => {
      if (!docId) return;
      setError(null);
      try {
        const st = await api.editor.getState(docId);
        setEditorState(st);
        const initialHtml =
          st.latestRevision?.contentHtml ||
          `<p>${(st.currentText || st.immutableBaseVersion?.contentText || 'No extracted text available yet.').replace(/\n/g, '</p><p>')}</p>`;
        editor?.commands.setContent(initialHtml);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load editor state');
      }
    },
    [editor]
  );

  useEffect(() => {
    if (selectedDocId) loadDoc(selectedDocId);
  }, [selectedDocId, loadDoc]);

  const handlePropose = async (action: 'rewrite' | 'shorten' | 'expand' | 'grammar' | 'clarity' | 'tone') => {
    if (!selectedDocId || !editor) return;
    const text = editor.getText().slice(0, 1200).trim();
    if (!text) return;
    setProposing(true);
    setError(null);
    try {
      const res = await api.editor.proposeEdit(selectedDocId, {
        selectedText: text,
        action,
        instruction: instruction.trim() || undefined,
      });
      setProposal(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate proposal');
    } finally {
      setProposing(false);
    }
  };

  const handleSaveRevision = async (overrideText?: string) => {
    if (!selectedDocId || !editor) return;
    setSaving(true);
    setError(null);
    try {
      const html = overrideText ? `<p>${overrideText.replace(/\n/g, '</p><p>')}</p>` : editor.getHTML();
      const text = overrideText || editor.getText();
      if (overrideText) editor.commands.setContent(html);
      await api.editor.saveRevision(selectedDocId, {
        title: editorState?.document?.title,
        contentHtml: html,
        contentText: text,
        aiChangeSummary: proposal ? 'Accepted AI clause revision' : 'Manual editor revision',
      });
      setProposal(null);
      setStatusMsg('Saved new immutable revision.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={selectedDocId}
          onChange={(e) => setSelectedDocId(e.target.value)}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#E6E2D8] text-xs font-semibold text-[#141413]"
        >
          <option value="">Select document...</option>
          {documents.map((d) => (
            <option key={d.id} value={d.id}>{d.title}</option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveRevision()}
            disabled={saving || !selectedDocId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#141413] text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Revision</span>
          </button>
          {selectedDocId && (
            <button
              type="button"
              onClick={async () => {
                const md = await api.editor.exportRevision(selectedDocId, 'md');
                const blob = new Blob([typeof md === 'string' ? md : ''], { type: 'text/markdown' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `revision_${selectedDocId.slice(0, 8)}.md`;
                a.click();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D9381E] text-white text-xs font-semibold"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export MD</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {statusMsg && (
        <div className="p-3 rounded-xl bg-[#EEF6F1] border border-[#C3DFCE] text-xs text-[#1F6E43] flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_290px] gap-5 items-start">
        <div className="editorial-card overflow-hidden">
          <div className="px-4 py-2.5 bg-[#F3F0E8] border-b border-[#E6E2D8] flex items-center gap-1.5">
            <button type="button" onClick={() => editor?.chain().focus().toggleBold().run()} className="p-1.5 rounded hover:bg-white">
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => editor?.chain().focus().toggleItalic().run()} className="p-1.5 rounded hover:bg-white">
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button type="button" onClick={() => editor?.chain().focus().toggleBulletList().run()} className="p-1.5 rounded hover:bg-white">
              <List className="w-3.5 h-3.5" />
            </button>
            <span className="ml-auto text-[10px] font-mono text-[#57534E]">Original v1 Immutable</span>
          </div>

          <EditorContent editor={editor} />

          {proposal && (
            <div className="m-4 p-4 rounded-2xl bg-[#F3F0E8] border border-[#E6E2D8] space-y-3">
              <div className="text-xs font-heading font-bold text-[#141413]">AI Clause Optimization Proposal</div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE]">
                  <div className="text-[10px] font-mono font-bold text-[#D9381E] mb-1">ORIGINAL</div>
                  <p>{proposal.originalText}</p>
                </div>
                <div className="p-3 rounded-xl bg-[#EEF6F1] border border-[#C3DFCE]">
                  <div className="text-[10px] font-mono font-bold text-[#1F6E43] mb-1">PROPOSED REWRITE</div>
                  <p>{proposal.proposedText}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveRevision(proposal.proposedText)}
                  className="px-4 py-1.5 rounded-xl bg-[#141413] text-white text-xs font-semibold"
                >
                  Accept Revision
                </button>
                <button
                  type="button"
                  onClick={() => setProposal(null)}
                  className="px-4 py-1.5 rounded-xl bg-white border border-[#E6E2D8] text-xs font-semibold"
                >
                  Reject
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="editorial-card p-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-heading font-bold text-[#141413]">
            <Sparkles className="w-4 h-4 text-[#D9381E]" />
            <span>Writing Actions</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {ACTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                disabled={proposing || !selectedDocId}
                onClick={() => handlePropose(a.id)}
                className="px-3 py-2 rounded-xl bg-[#F3F0E8] hover:bg-[#141413] hover:text-white text-[11px] font-semibold text-[#141413] transition-colors disabled:opacity-50"
              >
                {a.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Custom clause instruction..."
            className="w-full px-3 py-2 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs focus:outline-none"
          />
          {proposing && <div className="text-[11px] font-mono text-[#D9381E]">Generating clause diff...</div>}
        </div>
      </div>
    </div>
  );
};
