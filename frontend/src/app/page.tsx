'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  FileBarChart,
  FileSpreadsheet,
  FileText,
  GitCompareArrows,
  Languages,
  Layers,
  Lock,
  PenTool,
  RefreshCw,
  ScanText,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { validatePdfPages } from '../utils/pdfValidator';

const UNDERSTAND_STEPS = [
  {
    num: '01',
    title: 'Smart Document Extraction',
    desc: 'Extract text, headings, paragraphs, spreadsheets, and tables from PDFs, Word documents, Excel workbooks, and scanned images via Auto-OCR.',
    previewTitle: 'SaaS_Master_Agreement.pdf',
    previewBody:
      'Clause 4.2 Availability Guarantee: Service maintains 99.95% monthly uptime across all primary regions, excluding scheduled maintenance windows.',
    tableRows: [
      ['>= 99.5%', '5% Credit', '8 Hours'],
      ['< 99.0%', '15% Credit', '2 Hours'],
    ],
  },
  {
    num: '02',
    title: 'Contextual Intelligence',
    desc: 'Ask multi-document questions across uploaded files and inspect sentence-level provenance backed by exact page numbers and chunk coordinates.',
    previewTitle: 'Verified Ask Doc Synthesis',
    previewBody:
      'Cited Answer [Page 4 · Section 4.2]: Liability cap is set at 12 months trailing fees with carve-outs for IP indemnification and breach of confidentiality.',
    tableRows: [
      ['Cited Passages', '18 Chunks', '100% Grounded'],
      ['Cross-Doc Scope', '4 Files', '0 Hallucinations'],
    ],
  },
  {
    num: '03',
    title: 'Document Organization',
    desc: 'Every workspace isolates uploaded artifacts in private encrypted buckets, deduplicated by SHA-256 checksums inside tenant-scoped libraries.',
    previewTitle: 'Workspace Quarantine & Library',
    previewBody:
      'Magic-byte validation passed. Promoted to isolated storage path with 384-dim pgvector index and multi-script Auto-OCR metadata.',
    tableRows: [
      ['Verification', 'SHA-256', 'Magic Bytes'],
      ['Tenant Scope', 'PostgreSQL RLS', 'Strict Isolation'],
    ],
  },
  {
    num: '04',
    title: 'Version Intelligence',
    desc: 'Keep original v1 uploads completely immutable while tracking derived revisions in Document Studio with instant diff inspection and rollback.',
    previewTitle: 'Revision Audit Trail (v1 Immutable)',
    previewBody:
      'v1 Locked Original Preserved -> v2 Indemnification Period updated from 14 days to 30 business days following human acceptance.',
    tableRows: [
      ['Original v1', 'Immutable', 'Locked'],
      ['Derived v2', 'Signed Revision', 'Exportable'],
    ],
  },
];

const OUTCOME_MODES = [
  {
    num: '01',
    title: 'Intelligent Comparison',
    desc: 'Detect exact matches, semantic similarity, contradiction shifts, and external Crossref/OpenAlex/Wikipedia origins across 1:1 or M:N runs.',
    href: '/workspace/compare',
    cta: 'Explore comparison',
    score: '84.6%',
    badge: 'Structural & Semantic Alignment',
    leftText: '"Vendor indemnification liability shall be capped to 12 months of prepaid fees."',
    rightText: '"Vendor indemnification liability shall extend to 24 months with explicit SLA credits."',
  },
  {
    num: '02',
    title: 'Context-Preserving Translation',
    desc: 'Translate clauses and multi-page reports across Tamil, Hindi, Telugu, Malayalam, Kannada, and 40+ global languages with interactive segment review.',
    href: '/workspace/summarize-translate?mode=translate',
    cta: 'Explore translation',
    score: '98.2%',
    badge: 'Layout & Terminology Preserved',
    leftText: '"Confidentiality obligations survive termination for three (3) years."',
    rightText: '"இரகசியத்தன்மை கடமைகள் ஒப்பந்தம் முடிவடைந்த பின்னரும் மூன்று (3) ஆண்டுகளுக்கு தொடரும்."',
  },
  {
    num: '03',
    title: 'AI Summarization',
    desc: 'Synthesize long documents into structured Executive Briefs, Detailed Digests, Action Items, or Multi-Doc comparisons with clickable page citations.',
    href: '/workspace/summarize-translate?mode=summarize',
    cta: 'Explore summarization',
    score: '18',
    badge: 'Verified Page Citations',
    leftText: 'Input: 4 uploaded contracts & regulatory circulars across workspace.',
    rightText: 'Key Finding [p. 4]: Payment schedule net 30 days; auto-renewal requires 45-day notice.',
  },
  {
    num: '04',
    title: 'Excel & Financial Intelligence',
    desc: 'Run deterministic mean, median, correlation, IQR/Z-score anomaly flagging, and formula-injection-safe CSV/XLSX exports on multi-sheet workbooks.',
    href: '/workspace/studio?tab=excel',
    cta: 'Open Excel Intelligence',
    score: 'Z: 3.12',
    badge: 'Statistical Outlier Flagged',
    leftText: 'Trailing Baseline Rows: Mean $52,400 · Median $49,800 · 0 Circular Errors',
    rightText: 'Flagged Cell Revenue!C14: Observed spike exceeds 3 sigma upper bound for review.',
  },
];

const AUDIENCES = [
  {
    id: 'research',
    label: 'Research & Science',
    heading: 'Scientific Dossier & Literature Review',
    sub: 'Synthesize findings across multiple papers, inspect cross-paper semantic overlap, and check Crossref/OpenAlex provenance.',
    steps: [
      { title: '1. Multi-PDF & Dataset Ingest', body: 'Drop papers, protocols, or CSV appendices cleanly into isolated workspaces.' },
      { title: '2. Cross-Synthesis & Trace', body: 'Query across every section with verified chunk citations and web origin search.' },
      { title: '3. Forensic Export', body: 'Compile cited evidence dossiers into PDF, DOCX, XLSX, CSV, JSON, HTML, or TXT.' },
    ],
  },
  {
    id: 'legal',
    label: 'Legal & Compliance',
    heading: 'Contract Redlining & Obligation Audit',
    sub: 'Keep baseline executed agreements immutable while reviewing AI-proposed clause edits side-by-side.',
    steps: [
      { title: '1. Clause Matrix Alignment', body: 'Compare vendor drafts vs baseline playbooks across 1:1 and M:N comparisons.' },
      { title: '2. AI Clause Optimization', body: 'Inspect red/mint inline rewrite diffs in Online Editor—never mutating v1.' },
      { title: '3. Audit-Ready Dossiers', body: 'Export discrepancy tables with page and clause provenance links.' },
    ],
  },
  {
    id: 'business',
    label: 'Business Operations',
    heading: 'Financial Workbooks & Vendor Proposals',
    sub: 'Audit spreadsheets deterministically and convert reports across PDF, DOCX, XLSX, CSV, HTML, and Markdown.',
    steps: [
      { title: '1. Deterministic Workbook Audit', body: 'Flag Z-score revenue/expense outliers and check duplicate rows automatically.' },
      { title: '2. Formula-Safe Conversions', body: 'Convert CSV/XLSX/MD/PDF cleanly with leading-formula CSV sanitization.' },
      { title: '3. Live Activity Tracking', body: 'Watch real-time multi-stage worker pipelines in Recent Activity.' },
    ],
  },
  {
    id: 'education',
    label: 'Education & Academia',
    heading: 'Multilingual Study & Originality Review',
    sub: 'Translate course packs across Tamil, Hindi, Telugu, Malayalam, and Kannada while verifying passage provenance.',
    steps: [
      { title: '1. Auto-OCR Scanned Notes', body: 'Extract searchable text from multi-script scans and flag low-confidence words.' },
      { title: '2. Bilingual Preview Mode', body: 'Read original paragraphs aligned cleanly alongside translated segments.' },
      { title: '3. Quick Revision & Export', body: 'Refine study notes in Document Studio and download formatted DOCX or PDF.' },
    ],
  },
];

const MARQUEE_ITEMS = [
  'DOCUMENT INTELLIGENCE',
  'SEMANTIC SIMILARITY',
  'SIDE-BY-SIDE COMPARISON',
  'AUTO-OCR ENGINE',
  'MULTILINGUAL TRANSLATION',
  'EXCEL INTELLIGENCE',
  'EVIDENCE REPORTS',
];

export default function LandingPage() {
  const router = useRouter();
  const [understandIdx, setUnderstandIdx] = useState<number>(0);
  const [outcomeIdx, setOutcomeIdx] = useState<number>(0);
  const [audienceId, setAudienceId] = useState<string>('research');
  const [quickPickError, setQuickPickError] = useState<string | null>(null);

  const handleQuickFilePick = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) return;
    setQuickPickError(null);
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const check = await validatePdfPages(file).catch(() => ({ isValid: true as const, pageCount: 1 }));
      if (!check.isValid) {
        setQuickPickError(('error' in check && check.error) || 'Selected PDF exceeds limit.');
        return;
      }
      sessionStorage.setItem('doc_page_count', String(check.pageCount || 1));
    }
    const tempUrl = URL.createObjectURL(file);
    sessionStorage.setItem('doc_preview_url', tempUrl);
    sessionStorage.setItem('doc_file_name', file.name);
    router.push('/workspace');
  };

  const activeUnderstand = UNDERSTAND_STEPS[understandIdx];
  const activeOutcome = OUTCOME_MODES[outcomeIdx];
  const activeAudience = AUDIENCES.find((a) => a.id === audienceId) || AUDIENCES[0];

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#FAF9F5] text-[#1B1B1B] flex flex-col antialiased selection:bg-[#FFE5DB] selection:text-[#1B1B1B]">
      {/* Sticky Warm Header */}
      <header className="h-[68px] bg-[#FAF9F5]/90 backdrop-blur-md border-b border-[#E6E4DF]/80 px-6 lg:px-12 flex items-center justify-between sticky top-0 z-40">
        <Link href="/" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-xl bg-[#1B1B1B] text-white flex items-center justify-center font-heading font-bold text-xs tracking-wider group-hover:bg-[#FF5A45] transition-colors">
            DX
          </div>
          <span className="font-heading font-bold text-base tracking-tight text-[#1B1B1B]">
            DocxCheck
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#5C5B56]">
          <a href="#understand" className="hover:text-[#1B1B1B] transition-colors">
            Understand
          </a>
          <a href="#outcomes" className="hover:text-[#1B1B1B] transition-colors">
            Compare
          </a>
          <a href="#capabilities" className="hover:text-[#1B1B1B] transition-colors">
            Capabilities
          </a>
          <a href="#audiences" className="hover:text-[#1B1B1B] transition-colors">
            Use Cases
          </a>
          <a href="#principles" className="hover:text-[#1B1B1B] transition-colors">
            Principles
          </a>
        </nav>

        <Link
          href="/workspace"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-xs font-semibold transition-all shadow-sm hover:-translate-y-0.5"
        >
          <span>Open Workspace</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </header>

      {/* Hero Section with Soft Warm Glow & Interactive Workspace Preview */}
      <section className="hero-peach-glow pt-14 pb-20 px-6 lg:px-12">
        <div className="max-w-5xl mx-auto text-center space-y-6">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="text-4xl sm:text-5xl lg:text-[56px] font-heading font-bold tracking-tight text-[#1B1B1B] leading-[1.08]"
          >
            Make every document
            <br />
            work together.
          </motion.h1>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
            className="flex flex-wrap items-center justify-center gap-3 pt-1"
          >
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-sm font-semibold shadow-sm transition-all hover:-translate-y-0.5"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a
              href="#capabilities"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-full bg-white hover:bg-[#F6F5F0] text-[#1B1B1B] border border-[#E6E4DF] text-sm font-semibold transition-colors"
            >
              <span>Explore Capabilities</span>
            </a>
          </motion.div>

          {/* Floating Hero Preview Shell */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16 }}
            className="relative max-w-4xl mx-auto pt-8"
          >
            {/* Ambient Pastel Warm Glow Behind Frame */}
            <div className="pointer-events-none absolute -inset-x-6 -top-2 -bottom-6 rounded-[40px] bg-gradient-to-tr from-[#FFE5DB]/55 via-[#FAF9F5]/20 to-[#E8E5FD]/55 blur-2xl -z-10" />

            {/* Floating Callout Top-Left */}
            <div className="hidden lg:flex animate-float-slow absolute -left-8 top-12 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E4DF] shadow-editorial text-left">
              <div className="w-7 h-7 rounded-lg bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#1B1B1B]">AI Analysis Report</div>
                <div className="text-[10px] text-[#5C5B56]">Executive Synthesis &middot; 14 citations</div>
              </div>
            </div>

            {/* Floating Callout Top-Right */}
            <div className="hidden lg:flex animate-float-slow absolute -right-8 top-20 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E4DF] shadow-editorial text-left">
              <div className="w-7 h-7 rounded-lg bg-[#FFF0ED] text-[#FF5A45] flex items-center justify-center">
                <GitCompareArrows className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#1B1B1B]">Differences Detected</div>
                <div className="text-[10px] text-[#5C5B56]">Clause discrepancies flagged</div>
              </div>
            </div>

            {/* Floating Callout Bottom-Left */}
            <div className="hidden lg:flex animate-float-slow absolute -left-6 -bottom-4 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E4DF] shadow-editorial text-left">
              <div className="w-7 h-7 rounded-lg bg-[#F3F2FE] text-[#6355D8] flex items-center justify-center">
                <Database className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#1B1B1B]">Isolated Vector Store</div>
                <div className="text-[10px] text-[#5C5B56]">384-dim pgvector &middot; Tenant RLS</div>
              </div>
            </div>

            {/* Floating Callout Bottom-Right */}
            <div className="hidden lg:flex animate-float-slow absolute -right-6 -bottom-4 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E4DF] shadow-editorial text-left">
              <div className="w-7 h-7 rounded-lg bg-[#85CDAE]/25 text-[#1F7A54] flex items-center justify-center">
                <ScanText className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] font-bold text-[#1B1B1B]">Multilingual OCR</div>
                <div className="text-[10px] text-[#5C5B56]">OCR Engine Active &middot; 40+ languages</div>
              </div>
            </div>

            {/* Browser Window Frame */}
            <div className="editorial-card overflow-hidden">
              <div className="h-9 bg-[#F6F5F0] border-b border-[#ECEAE2] px-4 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#FF5A45]/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#F4A938]/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#85CDAE]/80" />
                </div>
                <span className="text-[11px] font-mono text-[#5C5B56]">DocxCheck Workspace</span>
                <span className="text-[10px] font-semibold text-[#1F7A54] bg-[#85CDAE]/25 px-2 py-0.5 rounded-full">
                  RLS Isolated
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[300px] text-left">
                {/* Preview Sidebar */}
                <div className="bg-[#F6F5F0] border-r border-[#ECEAE2] p-3.5 space-y-1.5">
                  <div className="px-3 py-2 rounded-xl bg-[#1B1B1B] text-white text-xs font-semibold flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ask AI Intelligence</span>
                  </div>
                  <Link
                    href="/workspace/library"
                    className="px-3 py-2 rounded-xl text-xs font-medium text-[#5C5B56] hover:bg-[#ECEAE2] flex items-center gap-2 transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Document Library</span>
                  </Link>
                  <Link
                    href="/workspace/compare"
                    className="px-3 py-2 rounded-xl text-xs font-medium text-[#5C5B56] hover:bg-[#ECEAE2] flex items-center gap-2 transition-colors"
                  >
                    <GitCompareArrows className="w-3.5 h-3.5" />
                    <span>Side-by-Side Compare</span>
                  </Link>
                  <Link
                    href="/workspace/summarize-translate"
                    className="px-3 py-2 rounded-xl text-xs font-medium text-[#5C5B56] hover:bg-[#ECEAE2] flex items-center gap-2 transition-colors"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    <span>Context Translation</span>
                  </Link>
                  <Link
                    href="/workspace/studio?tab=excel"
                    className="px-3 py-2 rounded-xl text-xs font-medium text-[#5C5B56] hover:bg-[#ECEAE2] flex items-center gap-2 transition-colors"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel Intelligence</span>
                  </Link>
                </div>

                {/* Preview Canvas */}
                <div className="p-6 bg-[#FAF9F5]/60 flex flex-col justify-between gap-4">
                  <label
                    className="cursor-pointer rounded-2xl bg-white border border-dashed border-[#D6D3CB] hover:border-[#FF5A45] p-5 transition-colors block"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleQuickFilePick(e.dataTransfer.files);
                    }}
                  >
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.docx,.txt,.xlsx,.csv,.md,.png,.jpg,.jpeg"
                      onChange={(e) => handleQuickFilePick(e.target.files)}
                    />
                    <div className="flex items-center justify-between gap-3 mb-3">
                      <span className="text-xs text-[#5C5B56]">Ask anything... about the doc</span>
                      <span className="w-7 h-7 rounded-full bg-[#1B1B1B] text-white flex items-center justify-center shrink-0">
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {['PDF', 'DOCX', 'TXT', 'XLSX'].map((ext) => (
                        <span
                          key={ext}
                          className="px-2 py-0.5 rounded-md bg-[#E3F3F7] text-[10px] font-mono font-bold text-[#1B1B1B]"
                        >
                          {ext}
                        </span>
                      ))}
                      <span className="text-[11px] font-medium text-[#5C5B56] ml-1">
                        Drop files here to analyze instantly
                      </span>
                    </div>
                    {quickPickError && (
                      <p className="mt-2 text-xs text-[#FF5A45] font-medium">{quickPickError}</p>
                    )}
                  </label>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#7A7870]">
                      <span>Active Workspace Files</span>
                      <span className="font-mono font-semibold lowercase text-[#5C5B56]">2 files indexed</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-3 rounded-2xl bg-white border border-[#E6E4DF] flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-[#FF5A45] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1B1B1B] truncate">Merger.docx</div>
                            <div className="text-[10px] text-[#5C5B56]">42 Pages &middot; English</div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] text-[10px] font-semibold shrink-0">
                          Indexed
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl bg-white border border-[#E6E4DF] flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UploadCloud className="w-4 h-4 text-[#6355D8] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1B1B1B] truncate">Trial.pdf</div>
                            <div className="text-[10px] text-[#5C5B56]">42 Pages &middot; German</div>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-[#85CDAE]/25 text-[#1F7A54] text-[10px] font-semibold shrink-0">
                          Indexed
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Capability Marquee Strip */}
      <div className="border-y border-[#E6E4DF] bg-[#F6F5F0] py-3 overflow-hidden">
        <div className="animate-marquee gap-10">
          {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((label, idx) => (
            <span
              key={`${label}-${idx}`}
              className="text-[11px] font-bold tracking-[0.14em] uppercase text-[#5C5B56] whitespace-nowrap flex items-center gap-8"
            >
              <span>{label}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF5A45]/60 inline-block" />
            </span>
          ))}
        </div>
      </div>

      {/* Connected Intelligence Orbit Showcase */}
      <section className="relative py-24 px-6 lg:px-12 max-w-5xl mx-auto text-center overflow-hidden">
        {/* Subtle Concentric Orbital Rings */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center -z-10">
          <div className="w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full border border-[#FFE5DB]/70" />
          <div className="absolute w-[240px] h-[240px] sm:w-[320px] sm:h-[320px] rounded-full border border-[#E6E4DF]/75" />
        </div>

        {/* Orbital Telemetry Pills (Desktop) */}
        <div className="hidden md:flex items-center justify-between max-w-2xl mx-auto mb-6 text-[11px] font-mono">
          <span className="px-3 py-1 rounded-full bg-white border border-[#E6E4DF] shadow-2xs text-[#5C5B56]">
            &bull; Ingesting 14 PDFs &middot; 92%
          </span>
          <span className="px-3 py-1 rounded-full bg-white border border-[#E6E4DF] shadow-2xs text-[#C63623] font-semibold">
            0.819 Clause 14 Indemnity matched
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.45 }}
          className="space-y-4 max-w-xl mx-auto"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-[#E6E4DF] text-xs font-semibold text-[#1B1B1B] shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-[#FF5A45]" />
            <span>pgvector + Cross-Document Provenance</span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            Document Intelligence.
            <br />
            Everything connected.
          </h2>
          <p className="text-sm sm:text-base text-[#5C5B56] max-w-xl mx-auto leading-relaxed">
            Your documents hold more information than you can inspect one by one. Bring every clause, sheet, and translation into one workspace and turn raw files into verifiable decisions.
          </p>
        </motion.div>

        <div className="hidden md:flex items-center justify-between max-w-xl mx-auto mt-6 text-[11px] font-mono">
          <span className="px-3 py-1 rounded-full bg-white border border-[#E6E4DF] shadow-2xs text-[#5C5B56]">
            EN &rarr; DE Layout Locked
          </span>
          <span className="px-3 py-1 rounded-full bg-white border border-[#E6E4DF] shadow-2xs text-[#1F7A54] font-semibold">
            &#10003; 18 citations verified
          </span>
        </div>
      </section>

      {/* Alternating Feature Section 1: Your documents. Fully understood. */}
      <section id="understand" className="py-16 px-6 lg:px-12 max-w-6xl mx-auto w-full">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          {/* Interactive Preview Window */}
          <div className="editorial-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#ECEAE2] pb-3">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-[#FFF0ED] text-[#FF5A45] font-mono text-[10px] font-bold">
                  STEP {activeUnderstand.num}
                </span>
                <span className="text-xs font-bold text-[#1B1B1B] font-mono truncate">
                  {activeUnderstand.previewTitle}
                </span>
              </div>
              <CheckCircle2 className="w-4 h-4 text-[#1F7A54]" />
            </div>

            <div className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] text-xs leading-relaxed text-[#1B1B1B]">
              {activeUnderstand.previewBody}
            </div>

            <div className="rounded-xl border border-[#ECEAE2] overflow-hidden">
              <div className="bg-[#F6F5F0] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#5C5B56]">
                Structured Output Signal
              </div>
              <div className="divide-y divide-[#ECEAE2]">
                {activeUnderstand.tableRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-3 px-3 py-2 text-xs font-mono">
                    <span className="text-[#1B1B1B] font-semibold">{row[0]}</span>
                    <span className="text-[#FF5A45]">{row[1]}</span>
                    <span className="text-[#5C5B56] text-right">{row[2]}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Numbered Steps Selector */}
          <div className="space-y-5">
            <h2 className="text-3xl font-heading font-bold tracking-tight text-[#1B1B1B]">
              Your documents. Fully understood.
            </h2>

            <div className="space-y-3">
              {UNDERSTAND_STEPS.map((step, idx) => {
                const selected = idx === understandIdx;
                return (
                  <button
                    key={step.num}
                    type="button"
                    onClick={() => setUnderstandIdx(idx)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all ${
                      selected
                        ? 'bg-white border-[#1B1B1B]/20 shadow-editorial border-l-4 border-l-[#FF5A45]'
                        : 'bg-[#F6F5F0]/60 border-[#E6E4DF] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-heading font-bold text-[#1B1B1B]">
                        {idx + 1}. {step.title}
                      </span>
                      <span className="text-xs font-mono text-[#7A7870]">{step.num}</span>
                    </div>
                    {selected && (
                      <p className="text-xs text-[#5C5B56] mt-2 leading-relaxed">{step.desc}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Alternating Feature Section 2: Complex documents into clear outcomes */}
      <section id="outcomes" className="py-16 px-6 lg:px-12 max-w-6xl mx-auto w-full">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 items-center">
          <div className="space-y-5 order-2 lg:order-1">
            <h2 className="text-3xl font-heading font-bold tracking-tight text-[#1B1B1B]">
              Complex documents into clear outcomes.
            </h2>

            <div className="space-y-3">
              {OUTCOME_MODES.map((item, idx) => {
                const selected = idx === outcomeIdx;
                return (
                  <button
                    key={item.num}
                    type="button"
                    onClick={() => setOutcomeIdx(idx)}
                    className={`w-full text-left p-4 rounded-2xl border transition-all ${
                      selected
                        ? 'bg-white border-[#1B1B1B]/20 shadow-editorial border-l-4 border-l-[#FF5A45]'
                        : 'bg-[#F6F5F0]/60 border-[#E6E4DF] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-heading font-bold text-[#1B1B1B]">
                        {idx + 1}. {item.title}
                      </span>
                      <span className="text-xs font-mono text-[#7A7870]">{item.num}</span>
                    </div>
                    {selected && (
                      <p className="text-xs text-[#5C5B56] mt-2 leading-relaxed">{item.desc}</p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="editorial-card p-6 space-y-4 order-1 lg:order-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-[#FAF9F5] border border-[#E6E4DF] text-xs text-[#1B1B1B] leading-relaxed">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#5C5B56] mb-1.5">
                  Source Baseline
                </div>
                {activeOutcome.leftText}
              </div>
              <div className="p-3.5 rounded-2xl bg-[#FFF0ED]/70 border border-[#FF5A45]/30 text-xs text-[#1B1B1B] leading-relaxed">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#C63623] mb-1.5">
                  Target Output
                </div>
                {activeOutcome.rightText}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-[#F6F5F0] border border-[#E6E4DF] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1B1B1B]">{activeOutcome.badge}</span>
                <span className="font-mono font-bold text-[#C63623]">{activeOutcome.score}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                <div className="h-full w-4/5 rounded-full bg-gradient-to-r from-[#FF5A45] via-[#F4A938] to-[#85CDAE]" />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <span className="text-[#5C5B56]">Live interactive workspace tool</span>
              <Link
                href={activeOutcome.href}
                className="font-semibold text-[#C63623] hover:text-[#FF5A45] inline-flex items-center gap-1"
              >
                <span>{activeOutcome.cta}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Capabilities Grid */}
      <section id="capabilities" className="py-20 px-6 lg:px-12 max-w-6xl mx-auto w-full space-y-10">
        <div className="text-center space-y-2">
          <h2 className="text-3xl sm:text-4xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            One workspace. Multiple
            <br />
            document capabilities.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              title: 'Cross-Document Ask AI',
              desc: 'Ask natural questions and receive synthesized answers citing exact page numbers across all loaded files.',
              icon: Sparkles,
              href: '/workspace',
              span: 'md:col-span-2',
              tag: 'SSE Cited Stream',
              preview: (
                <div className="p-3 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-2 text-[11px]">
                  <div className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E6E4DF] font-mono text-[#5C5B56]">
                    Q: &ldquo;What are the termination liabilities?&rdquo;
                  </div>
                  <p className="text-[#1B1B1B] leading-relaxed">
                    Under Clause 12 of <span className="underline text-[#FF5A45]">Doc_A.docx</span>, liability is capped at $50k, while{' '}
                    <span className="underline text-[#FF5A45]">Doc_B.pdf</span> extends indemnity to third-party claims.
                  </p>
                </div>
              ),
            },
            {
              title: 'Visual Redline & Diff Engine',
              desc: 'Detect exact overlaps, semantic similarity, contradiction shifts, and external Crossref/OpenAlex/Wikipedia origins.',
              icon: GitCompareArrows,
              href: '/workspace/compare',
              span: 'md:col-span-2',
              tag: '1:1 · 1:N · M:N',
              preview: (
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="p-2.5 rounded-xl bg-[#FFF0ED] border border-[#FF5A45]/25 text-[#C63623]">
                    - Deleted: Standard 30-day grace period
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#85CDAE]/20 border border-[#85CDAE] text-[#1F7A54]">
                    + Added: Immediate breach forfeiture
                  </div>
                </div>
              ),
            },
            {
              title: 'Layout Translation',
              desc: '40+ languages while strictly locking tables, headings, and review segments.',
              icon: Languages,
              href: '/workspace/summarize-translate?mode=translate',
              span: '',
              tag: 'EN · TA · HI',
              preview: (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {['EN', 'TA', 'HI', 'DE', 'ES', '+36 more'].map((lang) => (
                    <span
                      key={lang}
                      className="px-2 py-0.5 rounded bg-[#F6F5F0] border border-[#E6E4DF] text-[10px] font-mono font-semibold text-[#5C5B56]"
                    >
                      {lang}
                    </span>
                  ))}
                </div>
              ),
            },
            {
              title: 'Executive Summarizer',
              desc: 'Condense multi-page reports into action-item briefs with cited provenance.',
              icon: FileText,
              href: '/workspace/summarize-translate?mode=summarize',
              span: '',
              tag: '4 Styles',
              preview: (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-1 text-[10px] text-[#5C5B56]">
                  <div>&#10003; Key Takeaways (5)</div>
                  <div>&#10003; Financial Exposure Summary</div>
                  <div>&#10003; Next Action Items</div>
                </div>
              ),
            },
            {
              title: 'Online Editor',
              desc: 'Live WYSIWYG editing with inline AI Clause diffs keeping v1 immutable.',
              icon: PenTool,
              href: '/workspace/studio?tab=editor',
              span: '',
              tag: 'v1 Immutable',
              preview: (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between text-[10px]">
                  <span className="font-mono font-bold text-[#1B1B1B]">B &middot; I &middot; U</span>
                  <span className="px-2 py-0.5 rounded bg-[#FFF0ED] text-[#C63623] font-semibold">AI Rewrite</span>
                </div>
              ),
            },
            {
              title: 'File Converter',
              desc: 'Pure-JS batch conversions across PDF, DOCX, XLSX, CSV, MD & HTML.',
              icon: RefreshCw,
              href: '/workspace/studio?tab=converter',
              span: '',
              tag: 'Batch Queue',
              preview: (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between text-[10px] font-mono font-semibold">
                  <span>PDF</span>
                  <ArrowRight className="w-3 h-3 text-[#FF5A45]" />
                  <span>Clean DOCX</span>
                </div>
              ),
            },
            {
              title: 'Excel Intelligence',
              desc: 'Deterministic mean, median, correlation, Z-score anomaly flagging, and formula-safe exports.',
              icon: FileSpreadsheet,
              href: '/workspace/studio?tab=excel',
              span: 'md:col-span-2',
              tag: 'Z-Score Outliers',
              preview: (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#5C5B56] truncate">Formula Audit: =SUM(D2:D14)</span>
                  <span className="px-2 py-0.5 rounded bg-[#85CDAE]/25 text-[#1F7A54] font-semibold">Validated</span>
                </div>
              ),
            },
            {
              title: 'Reports & Insights',
              desc: 'Compile cited evidence dossiers scoring discrepancies across PDF, DOCX, XLSX, CSV, JSON, HTML & TXT.',
              icon: FileBarChart,
              href: '/workspace/reports',
              span: 'md:col-span-2',
              tag: '7 Export Formats',
              preview: (
                <div className="p-2.5 rounded-xl bg-[#FAF9F5] border border-[#ECEAE2] flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#1B1B1B]">Document Integrity Score</span>
                  <span className="px-2 py-0.5 rounded bg-[#85CDAE]/25 text-[#1F7A54] font-mono font-bold">
                    Verified Evidence Ready
                  </span>
                </div>
              ),
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <Link
                key={card.title}
                href={card.href}
                className={`editorial-card p-6 flex flex-col justify-between gap-4 hover:-translate-y-1 hover:shadow-editorial-hover transition-all group ${card.span}`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="w-9 h-9 rounded-xl bg-[#F6F5F0] border border-[#E6E4DF] flex items-center justify-center text-[#FF5A45] group-hover:bg-[#1B1B1B] group-hover:text-white transition-colors">
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#F6F5F0] text-[10px] font-mono font-semibold text-[#5C5B56]">
                      {card.tag}
                    </span>
                  </div>
                  <h3 className="text-base font-heading font-bold text-[#1B1B1B]">{card.title}</h3>
                  <p className="text-xs text-[#5C5B56] leading-relaxed">{card.desc}</p>
                  {card.preview}
                </div>

                <div className="text-xs font-semibold text-[#1B1B1B] group-hover:text-[#FF5A45] inline-flex items-center gap-1 transition-colors">
                  <span>Launch in workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Audience Tabs Section */}
      <section id="audiences" className="py-16 px-6 lg:px-12 max-w-5xl mx-auto w-full text-center space-y-8">
        <div className="space-y-2">
          <h2 className="text-3xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            Built for document-heavy work.
          </h2>
          <p className="text-sm text-[#5C5B56]">
            Select your focus area to inspect how DocxCheck accelerates grounded review.
          </p>
        </div>

        <div className="w-full overflow-x-auto pb-1 flex justify-center">
          <div className="inline-flex flex-nowrap justify-center gap-1.5 p-1.5 rounded-full bg-[#F0EFEB] border border-[#E6E4DF] min-w-max">
          {AUDIENCES.map((aud) => {
            const active = aud.id === audienceId;
            return (
              <button
                key={aud.id}
                type="button"
                onClick={() => setAudienceId(aud.id)}
                className={`relative px-4 py-2 rounded-full text-xs font-semibold transition-colors ${
                  active ? 'text-white' : 'text-[#5C5B56] hover:text-[#1B1B1B]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="landing-audience-pill"
                    transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#1B1B1B] z-0"
                  />
                )}
                <span className="relative z-10">{aud.label}</span>
              </button>
            );
          })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeAudience.id}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.22 }}
            className="editorial-card p-8 text-left space-y-6"
          >
            <div>
              <h3 className="text-xl font-heading font-bold text-[#1B1B1B]">
                {activeAudience.heading}
              </h3>
              <p className="text-xs text-[#5C5B56] mt-1">{activeAudience.sub}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {activeAudience.steps.map((s) => (
                <div key={s.title} className="p-4 rounded-2xl bg-[#FAF9F5] border border-[#ECEAE2] space-y-1.5">
                  <div className="text-xs font-bold text-[#1B1B1B]">{s.title}</div>
                  <div className="text-xs text-[#5C5B56] leading-relaxed">{s.body}</div>
                </div>
              ))}
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* Core Principles Section */}
      <section id="principles" className="py-20 px-6 lg:px-12 max-w-6xl mx-auto w-full space-y-10">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            Intelligence should make your
            <br />
            work clearer, not more
            <br />
            complicated.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {[
            {
              title: '1. Evidence before conclusions',
              body: 'Every answer, summary, comparison score, and translation anchors to verified page coordinates and chunk excerpts.',
              icon: Eye,
              accent: 'bg-[#FFF0ED] text-[#FF5A45]',
            },
            {
              title: '2. Human control over AI changes',
              body: 'DocxCheck never mutates documents silently. AI Clause Optimization renders side-by-side diffs requiring explicit acceptance.',
              icon: Cpu,
              accent: 'bg-[#F3F2FE] text-[#6355D8]',
            },
            {
              title: '3. Strict workspace isolation',
              body: 'Original v1 uploads stay immutable in private encrypted storage with PostgreSQL RLS and 24-hour automated guest purge.',
              icon: Lock,
              accent: 'bg-[#85CDAE]/25 text-[#1F7A54]',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="editorial-card p-6 space-y-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${item.accent}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-heading font-bold text-[#1B1B1B]">{item.title}</h3>
                <p className="text-xs text-[#5C5B56] leading-relaxed">{item.body}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Editorial CTA */}
      <section className="pb-20 px-6 lg:px-12 max-w-4xl mx-auto w-full">
        <div className="rounded-[32px] bg-[#F6F5F0] border border-[#E6E4DF] px-6 py-12 sm:py-14 text-center space-y-5 shadow-2xs">
          <div className="w-11 h-11 rounded-2xl bg-[#1B1B1B] text-white flex items-center justify-center mx-auto shadow-sm">
            <Database className="w-5 h-5" />
          </div>
          <h2 className="text-3xl sm:text-4xl font-heading font-bold tracking-tight text-[#1B1B1B]">
            Bring your documents into
            <br />
            focus.
          </h2>
          <p className="text-sm text-[#5C5B56] max-w-md mx-auto">
            Start with your files immediately—no sign-up required for guest access.
          </p>
          <div>
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 px-7 py-3.5 rounded-full bg-[#1B1B1B] hover:bg-black text-white text-sm font-semibold shadow-sm transition-all hover:-translate-y-0.5"
            >
              <span>Open DocxCheck Workspace</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          <p className="text-[11px] text-[#7A7870]">
            Strict workspace isolation &middot; Private encrypted storage &middot; 24-hour automated guest purge
          </p>
        </div>
      </section>

      {/* Ink Black Editorial Footer */}
      <footer className="bg-[#1B1B1B] text-white/80 py-14 px-6 lg:px-12 mt-auto">
        <div className="max-w-6xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-8 pb-10 border-b border-white/10">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-white font-heading font-bold text-base">
              <span className="w-7 h-7 rounded-lg bg-white text-[#1B1B1B] flex items-center justify-center text-xs font-bold">
                DX
              </span>
              <span>DocxCheck</span>
            </div>
            <p className="text-xs text-white/60 leading-relaxed">
              Evidence-first document intelligence workspace with cited Q&amp;A, hybrid comparisons, multilingual Auto-OCR, and deterministic exports.
            </p>
          </div>

          <div className="space-y-2 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Capabilities</div>
            <div className="flex flex-col gap-1.5">
              <Link href="/workspace" className="hover:text-white transition-colors">Ask Doc Cited AI</Link>
              <Link href="/workspace/compare" className="hover:text-white transition-colors">Hybrid Comparison Engine</Link>
              <Link href="/workspace/summarize-translate" className="hover:text-white transition-colors">Summarize &amp; Translate</Link>
              <Link href="/workspace/studio" className="hover:text-white transition-colors">Document Studio</Link>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Workspace</div>
            <div className="flex flex-col gap-1.5">
              <Link href="/workspace/library" className="hover:text-white transition-colors">My Documents</Link>
              <Link href="/workspace/activity" className="hover:text-white transition-colors">Recent Activity</Link>
              <Link href="/workspace/reports" className="hover:text-white transition-colors">Reports &amp; Insights</Link>
              <Link href="/workspace/settings" className="hover:text-white transition-colors">Settings &amp; Quotas</Link>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-white/50">Architecture &amp; Trust</div>
            <div className="flex items-center gap-1.5 text-white">
              <ShieldCheck className="w-3.5 h-3.5 text-[#85CDAE]" />
              <span>PostgreSQL RLS Isolation</span>
            </div>
            <p className="text-white/60 leading-relaxed">
              Private encrypted storage buckets, immutable v1 document versions, and automated 24-hour guest purge.
            </p>
          </div>
        </div>

        <div className="max-w-6xl mx-auto pt-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-white/50">
          <span>DocxCheck Document Intelligence</span>
          <span>Strict workspace isolation &middot; Private encrypted storage &middot; 24-hour guest purge</span>
        </div>
      </footer>
    </div>
  );
}
