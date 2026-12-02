'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  AlertCircle,
  ArrowUp,
  Bold,
  Check,
  Download,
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
  UploadCloud,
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
  const { documents, documentsLoading, refreshDocuments, refreshQuotas } = useWorkspace();
  const [quickConvertFormat, setQuickConvertFormat] = useState<'pdf' | 'docx' | 'html' | 'md'>('pdf');
  const [uploadingDoc, setUploadingDoc] = useState<boolean>(false);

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

  const handleDirectUpload = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setUploadingDoc(true);
    setError(null);
    try {
      const res = await api.documents.uploadFile(file);
      if (res.job?.id) {
        await api.jobs.pollUntilComplete(res.job.id, 700, 40).catch(() => {});
      }
      await Promise.all([refreshDocuments(), refreshQuotas()]);
      if (res.document?.id) {
        setSelectedDocId(res.document.id);
      }
    } catch (err: any) {
      setError(err instanceof ApiError ? err.message : 'Unable to upload file.');
    } finally {
      setUploadingDoc(false);
    }
  };

  if (!documentsLoading && documents.length === 0) {
    return (
      <div className="p-10 rounded-[24px] bg-white border border-[#E6E4DF] text-center space-y-4 shadow-2xs">
        <div className="w-12 h-12 rounded-2xl bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center mx-auto">
          <PenTool className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-[#1B1B1B] font-heading">No Documents in Online Editor</h3>
        <p className="text-xs text-[#5C5B56] max-w-md mx-auto">
          Upload a DOCX, PDF, or text file directly here to begin editing safely—your original v1 file always stays immutable.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#FF5A45] hover:bg-[#E54D35] text-white text-xs font-semibold cursor-pointer transition-colors">
            <UploadCloud className="w-3.5 h-3.5" />
            <span>{uploadingDoc ? 'Uploading...' : 'Upload File'}</span>
            <input type="file" className="hidden" onChange={(e) => handleDirectUpload(e.target.files)} />
          </label>
          <Link
            href="/workspace/library"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#F6F5F0] border border-[#E6E4DF] text-[#1B1B1B] text-xs font-semibold"
          >
            Go to My Documents
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top Action Strip matching Html -> Body-5.png (+ Upload / Switch | Title | Save & Coral Export CTA) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-xs font-semibold text-[#1B1B1B] cursor-pointer shadow-2xs shrink-0 transition-colors">
            <UploadCloud className="w-3.5 h-3.5 text-[#FF5A45]" />
            <span>{uploadingDoc ? 'Uploading...' : '+ Upload / Switch'}</span>
            <input type="file" className="hidden" onChange={(e) => handleDirectUpload(e.target.files)} />
          </label>

          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            aria-label="Select document to edit"
            className="px-3.5 py-2 rounded-full border border-[#E6E4DF] bg-white text-xs font-semibold text-[#1B1B1B] max-w-[220px] truncate"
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
            className="px-3.5 py-2 rounded-full border border-[#E6E4DF] bg-white text-xs font-semibold text-[#1B1B1B] flex-1 min-w-[160px]"
          />

          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F0EFEB] text-[11px] font-mono font-semibold text-[#1B1B1B] shrink-0">
            <Lock className="w-3 h-3 text-[#1F7A54]" />
            <span>{editorState?.currentVersionLabel || 'v1'} &middot; v1 Immutable</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSaveManualRevision}
            disabled={saving || loadingDoc || !selectedDocId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Revision</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('docx')}
            disabled={!!exportingFormat || !selectedDocId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FF5A45] hover:bg-[#E54D35] text-white text-xs font-semibold shadow-sm disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exportingFormat === 'docx' ? 'Exporting...' : 'Export DOCX'}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={!!exportingFormat || !selectedDocId}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-white border border-[#E6E4DF] hover:border-[#1B1B1B] text-xs font-semibold text-[#1B1B1B] disabled:opacity-50"
          >
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Banners */}
      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FFF0ED] border border-[#FF5A45]/30 flex items-center justify-between text-xs text-[#C63623]">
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
            <Check className="w-4 h-4 text-[#1F7A54] shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button onClick={() => setStatusMessage(null)} className="underline text-[#5C5B56]">Dismiss</button>
        </div>
      )}

      {/* Main Editor + Right Copilot Rail matching Html -> Body-5.png */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Center Floating Toolbar + Paper Canvas */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* Floating White Pill Formatting Toolbar */}
          <div className="px-4 py-2 rounded-2xl bg-white border border-[#E6E4DF] shadow-2xs flex items-center gap-1.5 overflow-x-auto max-w-full">
            <span className="px-2.5 py-1 rounded-lg bg-[#FAF9F5] border border-[#ECEAE2] text-[11px] font-medium text-[#5C5B56] shrink-0">
              Editorial Sans
            </span>
            <div className="h-4 w-px bg-[#E6E4DF] mx-1 shrink-0" />
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className={`p-1.5 rounded-lg text-xs shrink-0 ${
                editor?.isActive('bold') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-[#F0EFEB] text-[#1B1B1B]'
              }`}
              title="Bold"
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className={`p-1.5 rounded-lg text-xs shrink-0 ${
                editor?.isActive('italic') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-[#F0EFEB] text-[#1B1B1B]'
              }`}
              title="Italic"
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}
              className={`p-1.5 rounded-lg text-xs shrink-0 ${
                editor?.isActive('heading', { level: 2 }) ? 'bg-[#1B1B1B] text-white' : 'hover:bg-[#F0EFEB] text-[#1B1B1B]'
              }`}
              title="Heading 2"
            >
              <Heading2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              className={`p-1.5 rounded-lg text-xs shrink-0 ${
                editor?.isActive('bulletList') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-[#F0EFEB] text-[#1B1B1B]'
              }`}
              title="Bullet List"
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              className={`p-1.5 rounded-lg text-xs shrink-0 ${
                editor?.isActive('orderedList') ? 'bg-[#1B1B1B] text-white' : 'hover:bg-[#F0EFEB] text-[#1B1B1B]'
              }`}
              title="Ordered List"
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <div className="h-4 w-px bg-[#E6E4DF] mx-1 shrink-0" />
            <button
              type="button"
              onClick={() => editor?.chain().focus().undo().run()}
              className="p-1.5 rounded-lg hover:bg-[#F0EFEB] text-[#1B1B1B] shrink-0"
              title="Undo"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => editor?.chain().focus().redo().run()}
              className="p-1.5 rounded-lg hover:bg-[#F0EFEB] text-[#1B1B1B] shrink-0"
              title="Redo"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Paper Canvas */}
          <div className="rounded-[24px] bg-white border border-[#E6E4DF] shadow-2xs overflow-hidden p-2 sm:p-6">
            <div className="px-4 pt-2 pb-3 border-b border-[#ECEAE2] flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-wider">
              <span className="text-[#C63623] font-bold">
                LIVE DRAFT REVISION &middot; BASELINE LOCKED ({editorState?.immutableBaseVersion?.versionLabel || 'v1'})
              </span>
              <span className="text-[#7A7870]">Select any paragraph to propose an inline AI diff</span>
            </div>

            {loadingDoc ? (
              <div className="p-12 text-center text-xs text-[#5C5B56] flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-[#FF5A45]" />
                <span>Loading document revision into TipTap editor...</span>
              </div>
            ) : (
              <EditorContent editor={editor} />
            )}
          </div>

          {/* Inline AI Clause Optimization Diff Card (Coral vs Mint matching Html -> Body-5.png) */}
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E6E4DF]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAcceptProposal}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-colors"
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5 text-[#85CDAE]" />}
                      <span>Accept Revision</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRejectProposal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#F0EFEB] hover:bg-[#FFF0ED] text-xs font-semibold text-[#C63623] transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleProposeAiEdit}
                    disabled={proposing}
                    className="px-3.5 py-2 rounded-full bg-white border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] hover:border-[#1B1B1B]"
                  >
                    Iterate with Prompt
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right Rail matching Html -> Body-5.png: 2x3 Writing Actions + Quick Convert + Open Excel Intelligence + Version History */}
        <div className="lg:col-span-4 space-y-4">
          {/* Card 1: Writing Actions */}
          <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-3.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#FF5A45]" />
              <h3 className="text-sm font-bold text-[#1B1B1B] font-heading">Writing Actions</h3>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {AI_ACTIONS.slice(0, 6).map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setAiAction(a.id)}
                  className={`px-3 py-2 rounded-xl text-[11px] font-semibold text-left transition-colors ${
                    aiAction === a.id
                      ? 'bg-[#1B1B1B] text-white'
                      : 'bg-[#F6F5F0] text-[#1B1B1B] hover:bg-[#ECEAE2]'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>

            {/* Inline Custom Prompt Input with Round Arrow CTA matching Html -> Body-5.png */}
            <div className="flex items-center gap-2 p-1.5 pl-3 rounded-2xl bg-[#FAF9F5] border border-[#E6E4DF]">
              <input
                type="text"
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && selectedDocId && !proposing) {
                    e.preventDefault();
                    handleProposeAiEdit();
                  }
                }}
                placeholder="Custom editorial instruction..."
                className="flex-1 bg-transparent text-xs text-[#1B1B1B] placeholder:text-[#8E8C84] focus:outline-none min-w-0"
              />
              <button
                type="button"
                onClick={handleProposeAiEdit}
                disabled={proposing || !selectedDocId}
                aria-label="Propose AI Edit"
                className="w-8 h-8 rounded-full bg-[#C63623] hover:bg-[#FF5A45] text-white flex items-center justify-center shrink-0 disabled:opacity-50 transition-colors"
              >
                {proposing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Card 2: Quick Convert & Open Excel Intelligence */}
          <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-3">
            <h3 className="text-sm font-bold text-[#1B1B1B] font-heading">Quick Convert</h3>
            <div className="flex items-center gap-2">
              <select
                aria-label="Quick export format"
                value={quickConvertFormat}
                onChange={(e) => setQuickConvertFormat(e.target.value as 'pdf' | 'docx' | 'html' | 'md')}
                className="flex-1 px-3 py-2 rounded-xl border border-[#E6E4DF] bg-[#FAF9F5] text-xs font-semibold text-[#1B1B1B]"
              >
                <option value="pdf">Export to: PDF</option>
                <option value="docx">Export to: DOCX</option>
                <option value="html">Export to: HTML</option>
                <option value="md">Export to: Markdown</option>
              </select>
              <button
                type="button"
                disabled={!!exportingFormat || !selectedDocId}
                onClick={() => handleExport(quickConvertFormat)}
                className="px-4 py-2 rounded-xl bg-[#FF5A45] hover:bg-[#E54D35] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
              >
                Convert
              </button>
            </div>

            <Link
              href="/workspace/studio?tab=excel"
              className="w-full py-2.5 px-4 rounded-xl bg-[#FAF9F5] hover:bg-[#F0EFEB] border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Open Excel Intelligence &rarr;</span>
            </Link>
          </div>

          {/* Card 3: Version History */}
          <div className="p-5 rounded-[22px] bg-white border border-[#E6E4DF] shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#1B1B1B]" />
                <h3 className="text-sm font-bold text-[#1B1B1B] font-heading">Version History</h3>
              </div>
              <span className="text-[11px] font-mono text-[#7A7870]">
                {(editorState?.revisions.length ?? 0) + 1} versions
              </span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {editorState?.revisions.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#1B1B1B]">{rev.versionLabel}</span>
                    <button
                      type="button"
                      onClick={() => handleRestoreRevision(rev.id)}
                      disabled={restoringId === rev.id}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6355D8] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{restoringId === rev.id ? 'Restoring...' : 'Restore'}</span>
                    </button>
                  </div>
                  <div className="text-[11px] text-[#5C5B56] line-clamp-2">
                    {rev.aiChangeSummary || rev.title}
                  </div>
                  <div className="text-[10px] font-mono text-[#7A7870]">
                    {new Date(rev.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}

              {editorState?.immutableBaseVersion && (
                <div className="p-3 rounded-xl bg-[#F0EFEB] border border-[#E6E4DF] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-[#1B1B1B]">
                      <Lock className="w-3 h-3 text-[#1F7A54]" />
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
                  <div className="text-[11px] text-[#5C5B56]">
                    Original uploaded source file &mdash; strictly immutable.
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
