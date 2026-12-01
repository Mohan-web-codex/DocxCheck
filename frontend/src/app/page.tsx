'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  Zap,
  Cpu,
  Layers,
  ArrowRight,
  Database,
  ExternalLink,
} from 'lucide-react';
import { DropzoneHero } from '../components/landing/DropzoneHero';
import { DemoDocCards, DemoDoc } from '../components/landing/DemoDocCards';
import { PdfValidationResult } from '../utils/pdfValidator';

export default function LandingPage() {
  const router = useRouter();

  const handleValidatedFile = (file: File, validation: any) => {
    // In a stateless session, store preview URL and base64 temporarily
    const tempUrl = validation.previewUrl || URL.createObjectURL(file);
    sessionStorage.setItem('doc_preview_url', tempUrl);
    sessionStorage.setItem('doc_file_name', file.name);
    sessionStorage.setItem(
      'doc_page_count',
      validation.isValid ? validation.pageCount.toString() : '1'
    );
    if (validation.base64) {
      sessionStorage.setItem('doc_base64', validation.base64);
    }
    router.push('/workspace');
  };

  const handleSelectDemo = (demo: DemoDoc) => {
    sessionStorage.setItem('doc_preview_url', demo.url);
    sessionStorage.setItem('doc_file_name', demo.title);
    sessionStorage.setItem('doc_page_count', demo.pages.toString());
    router.push('/workspace');
  };

  return (
    <div className="min-h-screen bg-canvas text-text-main flex flex-col antialiased">
      {/* Top Header */}
      <header className="h-16 bg-surface border-b border-border-default px-6 lg:px-12 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary text-white flex items-center justify-center font-bold text-sm tracking-wider shadow-xs">
            DX
          </div>
          <div>
            <div className="text-xs font-bold tracking-wider uppercase text-primary flex items-center gap-1.5">
              <span>DocXcheck</span>
              <span className="text-[10px] px-1.5 py-0.2 bg-primary-soft text-primary rounded font-mono font-medium">
                Stateless
              </span>
            </div>
            <div className="text-[11px] text-text-muted">Zero-Auth Document Intelligence</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/workspace"
            className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white hover:bg-primary-hover text-xs font-semibold rounded-md shadow-xs transition-colors"
          >
            <span>Launch Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 flex flex-col py-12 px-6 lg:px-12 max-w-6xl mx-auto w-full space-y-12">
        {/* Hero Section */}
        <div className="text-center space-y-4 max-w-3xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-soft border border-primary/20 text-xs font-medium text-primary">
            <Zap className="w-3.5 h-3.5 text-amber-500" />
            <span>Non-Pausing Free Tier &bull; Vercel Edge &bull; Gemini 1.5 &bull; Groq</span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-text-main leading-tight">
            High-speed document intelligence with zero auth and zero maintenance.
          </h1>

          <p className="text-sm sm:text-base text-text-muted leading-relaxed">
            Upload any PDF up to 5 pages for instant forensic analysis, vector similarity, and highlighted-text operations. All files are client-validated before upload to protect free-tier resources.
          </p>
        </div>

        {/* Client-Gated Dropzone */}
        <DropzoneHero onValidatedFile={handleValidatedFile} />

        {/* Demo Documents Fast-Path */}
        <DemoDocCards onSelectDemo={handleSelectDemo} />

        {/* Free-Tier Infrastructure Architecture Badges */}
        <div className="pt-8 border-t border-border-default grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-left">
          <div className="p-4 bg-surface border border-border-default rounded-lg">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-main mb-1">
              <Cpu className="w-4 h-4 text-primary" /> Vercel Edge Runtime
            </div>
            <p className="text-[11px] text-text-muted">
              Zero serverless timeouts. API routes run strictly on the V8 Edge engine.
            </p>
          </div>

          <div className="p-4 bg-surface border border-border-default rounded-lg">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-main mb-1">
              <Zap className="w-4 h-4 text-amber-500" /> Groq Sub-Second LLM
            </div>
            <p className="text-[11px] text-text-muted">
              Sub-second document translation and executive summaries via Llama 3.3.
            </p>
          </div>

          <div className="p-4 bg-surface border border-border-default rounded-lg">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-main mb-1">
              <Database className="w-4 h-4 text-emerald-500" /> Supabase PostgreSQL + pgvector
            </div>
            <p className="text-[11px] text-text-muted">
              Row-level isolated workspace tenancy and semantic vector search across document chunks.
            </p>
          </div>

          <div className="p-4 bg-surface border border-border-default rounded-lg">
            <div className="flex items-center gap-2 text-xs font-semibold text-text-main mb-1">
              <ShieldCheck className="w-4 h-4 text-indigo-500" /> Private Quarantine Storage
            </div>
            <p className="text-[11px] text-text-muted">
              Magic-byte signature verification, Auto-OCR indexing, and immutable v1 versioned artifacts.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
