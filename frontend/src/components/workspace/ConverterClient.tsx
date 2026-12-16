'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeftRight, CheckCircle2, Download, Loader2, ShieldCheck } from 'lucide-react';
import { api, ConversionJob } from '@/lib/api';
import { useWorkspace } from '@/context/WorkspaceContext';

export const ConverterClient: React.FC = () => {
  const { documents } = useWorkspace();
  const [selectedDocId, setSelectedDocId] = useState('');
  const [targetFormat, setTargetFormat] = useState('docx');
  const [preserveTables, setPreserveTables] = useState(true);
  const [preserveImages, setPreserveImages] = useState(true);
  const [stripMacros, setStripMacros] = useState(true);
  const [running, setRunning] = useState(false);
  const [jobs, setJobs] = useState<ConversionJob[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (documents.length > 0 && !selectedDocId) {
      setSelectedDocId(documents[0].id);
    }
    api.conversions.list(20, 0).then((r) => setJobs(r.conversions || [])).catch(() => {});
  }, [documents, selectedDocId]);

  const handleConvert = async () => {
    if (!selectedDocId) {
      setError('Select a document to convert.');
      return;
    }
    setRunning(true);
    setError(null);
    try {
      const res = await api.conversions.create({
        sourceDocumentId: selectedDocId,
        targetFormat,
        options: { preserveTables, preserveImages },
      });
      if (res.job?.id) {
        await api.jobs.pollUntilComplete(res.job.id, 600, 45);
      }
      const list = await api.conversions.list(20, 0);
      setJobs(list.conversions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="editorial-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-heading font-bold text-[#141413]">Deterministic File Converter</h2>
            <p className="text-xs text-[#57534E]">Supports DOCX, PDF, XLSX, CSV, MD, HTML, and TXT up to 50 MB.</p>
          </div>
          <span className="text-[11px] font-mono text-[#1F6E43] font-semibold">Open Access &middot; Pure-JS Engine</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_auto] gap-3 items-center">
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs font-semibold"
          >
            <option value="">Select source document...</option>
            {documents.map((d) => (
              <option key={d.id} value={d.id}>{d.title} ({d.fileType || 'txt'})</option>
            ))}
          </select>
          <select
            value={targetFormat}
            onChange={(e) => setTargetFormat(e.target.value)}
            className="px-3.5 py-2.5 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] text-xs font-mono font-semibold uppercase"
          >
            {['docx', 'pdf', 'txt', 'html', 'md', 'csv', 'xlsx'].map((f) => (
              <option key={f} value={f}>{f.toUpperCase()}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleConvert}
            disabled={running}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#D9381E] text-white text-xs font-semibold disabled:opacity-50"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowLeftRight className="w-3.5 h-3.5" />}
            <span>Convert File</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-[#141413]">
          {[
            { label: 'Preserve Tables', checked: preserveTables, set: setPreserveTables },
            { label: 'Preserve Images', checked: preserveImages, set: setPreserveImages },
            { label: 'Strip Embedded Macros & Scripts', checked: stripMacros, set: setStripMacros },
          ].map((opt) => (
            <label key={opt.label} className="inline-flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={opt.checked} onChange={(e) => opt.set(e.target.checked)} className="accent-[#D9381E]" />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE] text-xs text-[#D9381E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <div className="editorial-card overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E6E2D8] flex items-center justify-between">
          <h3 className="text-sm font-heading font-bold text-[#141413]">Conversion Queue</h3>
          <span className="text-xs font-mono text-[#57534E]">{jobs.length} conversions</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="bg-[#F3F0E8] border-b border-[#E6E2D8] text-[10px] uppercase tracking-wider text-[#57534E]">
              <tr>
                <th className="py-2.5 px-4 font-bold">Source Document</th>
                <th className="py-2.5 px-4 font-bold">Target Format</th>
                <th className="py-2.5 px-4 font-bold">Status</th>
                <th className="py-2.5 px-4 font-bold text-right">Integrity &amp; Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECE9E0]">
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#57534E]">No conversions yet.</td>
                </tr>
              ) : (
                jobs.map((j) => (
                  <tr key={j.id} className="hover:bg-[#FBF9F5]">
                    <td className="py-3 px-4 font-semibold text-[#141413]">{j.source_document_title || j.source_format}</td>
                    <td className="py-3 px-4 font-mono uppercase">{j.target_format}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF6F1] text-[#1F6E43] text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{j.status}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      {j.status === 'completed' ? (
                        <a
                          href={api.conversions.getDownloadUrl(j.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#F3F0E8] hover:bg-[#141413] hover:text-white font-semibold"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#57534E]">
                          <ShieldCheck className="w-3 h-3" />
                          <span>{j.status}</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
