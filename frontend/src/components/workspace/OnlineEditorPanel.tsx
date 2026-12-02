'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlertCircle,
  Bold,
  Check,
  Download,
  FileText,
  Heading2,
  History,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Lock,
  PenTool,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import {
  api,
  ApiError,
  EditorStateResponse,
  ProposeEditResponse,
} from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

const AI_ACTIONS: Array<{
  id: 'rewrite' | 'shorten' | 'expand' | 'grammar' | 'clarity' | 'tone' | 'translate' | 'explain';
  label: string;
}> = [
  { id: 'rewrite', label: 'Rewrite' },
  { id: 'clarity', label: 'Improve Clarity' },
  { id: 'shorten', label: 'Shorten' },
  { id: 'expand', label: 'Expand' },
  { id: 'grammar', label: 'Fix Grammar' },
  { id: 'tone', label: 'Formal Tone' },
  { id: 'translate', label: 'Translate' },
  { id: 'explain', label: 'Explain' },
];

export const OnlineEditorPanel: React.FC = () => {
  const { documents, documentsLoading } = useWorkspace();

  const [selectedDocId, setSelectedDocId] = useState<string>('');
  const [editorState, setEditorState] = useState<EditorStateResponse | null>(null);
  const [docTitle, setDocTitle] = useState<string>('');
  const [loadingDoc, setLoadingDoc] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);

  // AI Proposal State
  const [aiAction, setAiAction] = useState<
    'rewrite' | 'shorten' | 'expand' | 'grammar' | 'clarity' | 'tone' | 'translate' | 'explain'
  >('rewrite');
  const [instruction, setInstruction] = useState<string>('');
  const [proposing, setProposing] = useState<boolean>(false);
  const [proposal, setProposal] = useState<ProposeEditResponse | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const editor = useEditor({
    extensions: [StarterKit],
    content: '<p>Select a document above to begin editing safely without modifying your original v1 file.</p>',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class:
          'prose prose-sm max-w-none focus:outline-none min-h-[340px] p-5 text-[#1B1B1B] leading-relaxed font-sans',
      },
    },
  });

  useEffect(() => {
    if (documents.length > 0 && !selectedDocId) {
      setSelectedDocId(documents[0].id);
    }
  }, [documents, selectedDocId]);

  const loadEditorState = useCallback(
    async (docId: string) => {
      if (!docId) return;
      setLoadingDoc(true);
      setError(null);
      setProposal(null);
      setStatusMessage(null);
      try {
        const state = await api.editor.getState(docId);
        setEditorState(state);
        setDocTitle(state.currentTitle || state.document.title);
        if (editor) {
          editor.commands.setContent(state.currentHtml || '<p></p>');
        }
      } catch (err: any) {
        setError(err instanceof ApiError ? err.message : 'Unable to load document into editor.');
      } finally {
        setLoadingDoc(false);
      }
    },
    [editor]
  );

  useEffect(() => {
    if (selectedDocId && editor) {
      loadEditorState(selectedDocId);
    }
  }, [selectedDocId, editor, loadEditorState]);

  const handleProposeAiEdit = async () => {
    if (!selectedDocId || !editor) return;
    setError(null);
    setProposing(true);
    setStatusMessage(null);

    const { from, to } = editor.state.selection;
    const selectedText =
      from !== to ? editor.state.doc.textBetween(from, to, ' ') : editor.getText();

    try {
      const res = await api.editor.proposeEdit(selectedDocId, {
        selectedText,
        instruction: instruction.trim() || undefined,
        action: aiAction,
      });
      setProposal(res);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to generate AI edit proposal.');
    } finally {
      setProposing(false);
    }
  };

  const handleAcceptProposal = async () => {
    if (!proposal || !editor || !selectedDocId) return;
    const { from, to } = editor.state.selection;
    if (from !== to) {
      editor.chain().focus().insertContentAt({ from, to }, proposal.proposedText).run();
    } else {
      const paragraphs = proposal.proposedText
        .split(/\n{2,}/)
        .map((p) => `<p>${p.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('');
      editor.commands.setContent(paragraphs || `<p>${proposal.proposedText}</p>`);
    }

    // Persist explicitly accepted revision immediately as derived revision
    setSaving(true);
    try {
      const res = await api.editor.saveRevision(selectedDocId, {
        title: docTitle || editorState?.document.title,
        contentHtml: editor.getHTML(),
        contentText: editor.getText(),
        aiChangeSummary: proposal.diffSummary,
        baseVersionId: editorState?.immutableBaseVersion.id,
      });
      setProposal(null);
      setInstruction('');
      setStatusMessage(`Saved accepted AI revision as ${res.revision.versionLabel} (original v1 locked).`);
      await loadEditorState(selectedDocId);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to save accepted revision.');
    } finally {
      setSaving(false);
    }
  };

  const handleRejectProposal = () => {
    setProposal(null);
    setStatusMessage('AI proposal rejected; editor buffer unchanged.');
  };

  const handleSaveManualRevision = async () => {
    if (!selectedDocId || !editor) return;
    setSaving(true);
    setError(null);
    setStatusMessage(null);
    try {
      const res = await api.editor.saveRevision(selectedDocId, {
        title: docTitle || editorState?.document.title,
        contentHtml: editor.getHTML(),
        contentText: editor.getText(),
        aiChangeSummary: 'Manual revision saved in Online Editor',
        baseVersionId: editorState?.immutableBaseVersion.id,
      });
      setStatusMessage(`Saved ${res.revision.versionLabel}. Original v1 remains immutable.`);
      await loadEditorState(selectedDocId);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Failed to save revision.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreRevision = async (revisionId: string) => {
    if (!selectedDocId) return;
    setRestoringId(revisionId);
    setError(null);
    try {
      const res = await api.editor.restoreRevision(selectedDocId, revisionId);
      setStatusMessage(`Restored into new revision ${res.revision.versionLabel}.`);
      await loadEditorState(selectedDocId);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Restore failed.');
    } finally {
      setRestoringId(null);
    }
  };

  const handleExport = async (format: 'docx' | 'pdf' | 'html' | 'md') => {
    if (!selectedDocId) return;
    setExportingFormat(format);
    setError(null);
    try {
      const data = await api.editor.exportRevision(selectedDocId, format);
      const blob = typeof data === 'string' ? new Blob([data], { type: 'text/plain;charset=utf-8' }) : data;
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(docTitle || 'document').replace(/[^a-zA-Z0-9._-]+/g, '_')}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Export failed.');
    } finally {
      setExportingFormat(null);
    }
  };

  if (!documentsLoading && documents.length === 0) {
    return (
      <div className="p-10 rounded-[22px] bg-white border border-black/5 text-center space-y-3">
        <PenTool className="w-8 h-8 text-[#FF5A45] mx-auto" />
        <h3 className="text-base font-bold text-[#1B1B1B] font-display">No Documents to Edit</h3>
        <p className="text-xs text-[#1B1B1B]/60 max-w-md mx-auto">
          Upload a document in My Documents first. Your original v1 stays locked while revisions are tracked safely.
        </p>
        <Link
          href="/workspace/library"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1B1B1B] text-white text-xs font-semibold"
        >
          Go to My Documents
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Document & Save Header */}
      <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            aria-label="Select document to edit"
            className="px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-xs font-medium text-[#1B1B1B] min-w-[220px]"
          >
            {documents.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title} ({d.fileType.toUpperCase()})
              </option>
            ))}
          </select>

          <input
            type="text"
            value={docTitle}
            onChange={(e) => setDocTitle(e.target.value)}
            placeholder="Document revision title"
            className="px-3.5 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-xs font-semibold text-[#1B1B1B] flex-1"
          />

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F0EFEB] text-[11px] font-mono font-semibold text-[#1B1B1B] shrink-0">
            <Lock className="w-3 h-3 text-[#85CDAE]" />
            <span>Active: {editorState?.currentVersionLabel || 'v1'} · v1 Immutable</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveManualRevision}
            disabled={saving || loadingDoc || !selectedDocId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Revision</span>
          </button>

          {(['docx', 'pdf', 'html', 'md'] as const).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => handleExport(fmt)}
              disabled={!!exportingFormat || !selectedDocId}
              className="px-2.5 py-2 rounded-xl bg-[#F0EFEB] hover:bg-black/10 text-[11px] font-semibold uppercase text-[#1B1B1B] flex items-center gap-1"
            >
              <Download className="w-3 h-3" />
              <span>{fmt}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Banners */}
      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FF5A45]/10 border border-[#FF5A45]/30 flex items-center justify-between text-xs text-[#FF5A45]">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button onClick={() => setError(null)} className="underline">Dismiss</button>
        </div>
      )}

      {statusMessage && (
        <div className="p-3.5 rounded-2xl bg-[#85CDAE]/20 border border-[#85CDAE]/50 flex items-center justify-between text-xs text-[#1B1B1B]">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-[#85CDAE] shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="underline text-[#1B1B1B]/60">Dismiss</button>
        </div>
      )}

      {/* Main Editor + History Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Center Editor Column */}
        <div className="lg:col-span-8 space-y-4">
          {/* TipTap Formatting Toolbar */}
          <div className="rounded-[22px] bg-white border border-black/5 shadow-sm overflow-hidden">
            <div className="px-4 py-2.5 bg-[#F0EFEB] border-b border-black/5 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => editor?.chain().focus().toggleBold().run()}
                className={`p-1.5 rounded-lg text-xs ${
                  editor?.isActive('bold') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-black/5 text-[#1B1B1B]'
                }`}
                title="Bold"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().toggleItalic().run()}
                className={`p-1.5 rounded-lg text-xs ${
                  editor?.isActive('italic') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-black/5 text-[#1B1B1B]'
                }`}
                title="Italic"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
                className={`p-1.5 rounded-lg text-xs ${
                  editor?.isActive('heading', { level: 2 }) ? 'bg-[#1B1B1B] text-white' : 'hover:bg-black/5 text-[#1B1B1B]'
                }`}
                title="Heading 2"
              >
                <Heading2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().toggleBulletList().run()}
                className={`p-1.5 rounded-lg text-xs ${
                  editor?.isActive('bulletList') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-black/5 text-[#1B1B1B]'
                }`}
                title="Bullet List"
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                className={`p-1.5 rounded-lg text-xs ${
                  editor?.isActive('orderedList') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-black/5 text-[#1B1B1B]'
                }`}
                title="Ordered List"
              >
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
              <div className="h-4 w-px bg-black/10 mx-1" />
              <button
                type="button"
                onClick={() => editor?.chain().focus().undo().run()}
                className="p-1.5 rounded-lg hover:bg-black/5 text-[#1B1B1B]"
                title="Undo"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor?.chain().focus().redo().run()}
                className="p-1.5 rounded-lg hover:bg-black/5 text-[#1B1B1B]"
                title="Redo"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {loadingDoc ? (
              <div className="p-12 text-center text-xs text-[#1B1B1B]/60 flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF5A45]" />
                <span>Loading document revision into TipTap editor...</span>
              </div>
            ) : (
              <EditorContent editor={editor} />
            )}
          </div>

          {/* Inline AI Clause Optimization Diff Card (Coral vs Mint) */}
          <AnimatePresence>
            {proposal && (
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.99 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.99 }}
                transition={{ duration: 0.22 }}
                className="p-6 rounded-[24px] bg-[#FAF9F5] border-2 border-[#9D92F4]/40 shadow-editorial space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-7 h-7 rounded-lg bg-[#FF5A45] text-white flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-[#1B1B1B] font-heading">
                        AI Clause Optimization &middot; {proposal.action.toUpperCase()}
                      </h4>
                      <p className="text-[11px] text-[#5C5B56]">{proposal.diffSummary}</p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] font-semibold">
                    Original v1 Untouched
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-2xl bg-[#FFE9E5] border border-[#FAC6BE] space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#C63623]">
                      <span>ORIGINAL (BEFORE)</span>
                      <span>Current Clause</span>
                    </div>
                    <p className="text-[#1B1B1B]/80 whitespace-pre-wrap leading-relaxed line-through decoration-[#C63623]/40">
                      {proposal.originalText}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#E7F5EE] border border-[#85CDAE] space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#1F7A54]">
                      <span>PROPOSED REWRITE</span>
                      <span>Recommended</span>
                    </div>
                    <p className="text-[#1B1B1B] whitespace-pre-wrap leading-relaxed font-medium">
                      {proposal.proposedText}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E6E4DF]">
                  <button
                    type="button"
                    onClick={handleRejectProposal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F0EFEB] hover:bg-[#FFF0ED] text-xs font-semibold text-[#C63623] transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleAcceptProposal}
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
                  >
                    {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-[#85CDAE]" />}
                    <span>Accept Revision</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Column: AI Copilot & Version History Rail */}
        <div className="lg:col-span-4 space-y-4">
          {/* AI Edit Assistant */}
          <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5A45]" />
              <h3 className="text-sm font-bold text-[#1B1B1B] font-display">AI Editorial Copilot</h3>
            </div>
            <p className="text-[11px] text-[#1B1B1B]/60">
              Select text inside the editor (or leave unselected for full text) and propose a diff-reviewed edit.
            </p>

            <div className="flex flex-wrap gap-1.5">
              {AI_ACTIONS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAiAction(a.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    aiAction === a.id
                      ? 'bg-[#1B1B1B] text-white'
                      : 'bg-[#F0EFEB] text-[#1B1B1B]/70 hover:bg-black/5'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            <textarea
              rows={2}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              placeholder="Optional editorial guidance (e.g., make concise for executive summary)..."
              className="w-full px-3 py-2 rounded-xl border border-black/10 bg-[#FAF9F5] text-xs text-[#1B1B1B]"
            />

            <button
              type="button"
              onClick={handleProposeAiEdit}
              disabled={proposing || !selectedDocId}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#9D92F4] hover:bg-[#8B7FE8] text-white text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {proposing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Propose AI Edit (Diff Preview)</span>
            </button>
          </div>

          {/* Version History Rail */}
          <div className="p-5 rounded-[22px] bg-white border border-black/5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#1B1B1B]" />
                <h3 className="text-sm font-bold text-[#1B1B1B] font-display">Version History</h3>
              </div>
              <span className="text-[11px] font-mono text-[#1B1B1B]/50">
                {(editorState?.revisions.length ?? 0) + 1} versions
              </span>
            </div>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {/* Derived Revisions */}
              {editorState?.revisions.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3 rounded-xl bg-[#FAF9F5] border border-black/5 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#1B1B1B]">{rev.versionLabel}</span>
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision(rev.id)}
                      disabled={restoringId === rev.id}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9D92F4] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{restoringId === rev.id ? 'Restoring...' : 'Restore'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-[#1B1B1B]/70 line-clamp-2">
                    {rev.aiChangeSummary || rev.title}
                  </div>
                  <div className="text-[10px] font-mono text-[#1B1B1B]/40">
                    {new Date(rev.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}

              {/* Immutable v1 Base Version */}
              {editorState?.immutableBaseVersion && (
                <div className="p-3 rounded-xl bg-[#F0EFEB] border border-black/10 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[#1B1B1B]">
                      <Lock className="w-3 h-3 text-[#85CDAE]" />
                      <span>{editorState.immutableBaseVersion.versionLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision('v1')}
                      disabled={restoringId === 'v1'}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B1B1B] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore Base</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-[#1B1B1B]/60">
                    Original uploaded source file — strictly immutable.
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Quick Studio Switch */}
          <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-3">
            <div className="text-xs font-heading font-bold text-[#1B1B1B]">Quick Studio Tools</div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/workspace/studio?tab=converter"
                className="flex-1 text-center px-3 py-2 rounded-xl bg-[#F6F5F0] hover:bg-[#ECEAE2] text-xs font-semibold text-[#1B1B1B] transition-colors"
              >
                Convert Format &rarr;
              </Link>
              <Link
                href="/workspace/studio?tab=excel"
                className="flex-1 text-center px-3 py-2 rounded-xl bg-[#F6F5F0] hover:bg-[#ECEAE2] text-xs font-semibold text-[#1B1B1B] transition-colors"
              >
                Excel Audit &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
