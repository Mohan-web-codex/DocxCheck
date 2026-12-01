'use client';

import React from 'react';
import Link from 'next/link';
import {
  FileText,
  RefreshCw,
  FileSpreadsheet,
  FileBarChart,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Zap,
  Lock,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';

export const ToolsClient: React.FC = () => {
  const { documents, user } = useWorkspace();

  const heroTools = [
    {
      id: 'converter',
      title: 'File Converter',
      badge: 'Deterministic',
      desc: 'Convert seamlessly between PDF, DOCX, XLSX, CSV, MD, HTML, and TXT without losing document structure.',
      href: '/workspace/converter',
      icon: RefreshCw,
      accent: 'border-coral/20 bg-coral/5 hover:border-coral/40 text-coral',
      btnColor: 'bg-coral text-white hover:bg-coral/90',
    },
    {
      id: 'excel',
      title: 'Excel Intelligence',
      badge: 'Forensic Math',
      desc: 'Deterministic column analytics, IQR/z-score anomaly detection, Recharts visualizations, and formula-injection safe export.',
      href: '/workspace/excel',
      icon: FileSpreadsheet,
      accent: 'border-mint/30 bg-mint/5 hover:border-mint/50 text-[#1E8E64]',
      btnColor: 'bg-mint text-ink hover:bg-mint/90',
    },
    {
      id: 'reports',
      title: 'Reports & Insights',
      badge: 'Multi-Layer Dossier',
      desc: 'Compile comprehensive forensic evidence dossiers from comparisons, summaries, translations, and tabular intelligence.',
      href: '/workspace/reports',
      icon: FileBarChart,
      accent: 'border-violet/30 bg-violet/5 hover:border-violet/50 text-violet',
      btnColor: 'bg-violet text-white hover:bg-violet/90',
    },
    {
      id: 'editor',
      title: 'Document Studio & Editor',
      badge: 'Grounded Live',
      desc: 'Interactive document workspace with live grounded Q&A, AI signals, structural verification, and source provenance trace.',
      href: '/workspace',
      icon: FileText,
      accent: 'border-border-default bg-surface hover:border-ink/40 text-ink',
      btnColor: 'bg-ink text-white hover:bg-ink/90',
    },
  ];

  return (
    <div className="flex-1 flex flex-col bg-canvas min-h-screen">
      {/* Header */}
      <div className="bg-surface border-b border-border-default px-6 py-5 shrink-0">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-heading font-bold text-ink tracking-tight">
                All Tools &amp; Intelligence Directory
              </h1>
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-subtle border border-border-default text-text-muted font-mono font-medium">
                Phase 2 Suite
              </span>
            </div>
            <p className="text-xs text-text-muted mt-1">
              Select a specialized intelligence engine to analyze, transform, or export verified documents.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-xs text-text-muted flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-subtle border border-border-subtle">
              <ShieldCheck className="w-4 h-4 text-success" />
              <span>RLS Tenancy: {user?.isAnonymous ? 'Guest Sandbox' : 'Registered Pro'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="flex-1 p-6 max-w-6xl w-full mx-auto space-y-8">
        {/* 2x2 Hero Tool Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {heroTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <div
                key={tool.id}
                className={`p-6 rounded-[22px] border transition-all duration-200 shadow-xs flex flex-col justify-between ${tool.accent}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="w-12 h-12 rounded-2xl bg-surface border border-border-subtle flex items-center justify-center shadow-xs">
                      <Icon className="w-6 h-6" />
                    </div>
                    <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-surface border border-border-subtle text-text-muted font-semibold">
                      {tool.badge}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-lg font-heading font-bold text-ink">{tool.title}</h2>
                    <p className="text-xs text-text-muted mt-1 leading-relaxed">{tool.desc}</p>
                  </div>
                </div>

                <div className="pt-6">
                  <Link
                    href={tool.href}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition-colors ${tool.btnColor}`}
                  >
                    <span>Launch {tool.title}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Launch Workspace Files */}
        <div className="bg-surface rounded-[22px] border border-border-default p-6 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-coral" />
              <h3 className="text-sm font-heading font-bold text-ink">
                Quick-Launch Workspace Documents
              </h3>
            </div>
            <Link
              href="/workspace/library"
              className="text-xs text-text-muted hover:text-ink font-medium flex items-center gap-1"
            >
              <span>View Library ({documents.length})</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>

          {documents.length === 0 ? (
            <div className="p-6 text-center text-xs text-text-muted bg-surface-subtle/50 rounded-xl border border-border-subtle">
              No documents in your workspace yet. Upload documents in your{' '}
              <Link href="/workspace/library" className="text-coral underline font-semibold">
                Library
              </Link>{' '}
              to quickly run analyses and conversions.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {documents.slice(0, 8).map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-subtle border border-border-subtle text-xs hover:border-border-default transition-colors group"
                >
                  <FileText className="w-3.5 h-3.5 text-text-muted group-hover:text-ink" />
                  <span className="font-medium text-ink max-w-[180px] truncate">{doc.title}</span>
                  <div className="flex items-center gap-1 pl-2 border-l border-border-default">
                    <Link
                      href={`/workspace/excel?doc=${doc.id}`}
                      className="text-[10px] text-text-muted hover:text-coral font-semibold uppercase"
                      title="Analyze in Excel Intelligence"
                    >
                      Excel
                    </Link>
                    <span className="text-text-muted">&bull;</span>
                    <Link
                      href={`/workspace/converter?doc=${doc.id}`}
                      className="text-[10px] text-text-muted hover:text-coral font-semibold uppercase"
                      title="Convert Format"
                    >
                      Convert
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
