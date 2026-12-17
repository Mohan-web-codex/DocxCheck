'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  FileBarChart,
  FileCheck2,
  FileSpreadsheet,
  GitCompareArrows,
  Languages,
  LayoutGrid,
  PenTool,
  ScanText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

type RoleTab = 'research' | 'legal' | 'business' | 'education';

const ROLE_TABS: Array<{ id: RoleTab; label: string; title: string; subtitle: string; cards: Array<{ step: string; desc: string }> }> = [
  {
    id: 'research',
    label: 'Research & Science',
    title: 'Scientific Dossier & Literature Review',
    subtitle: 'Synthesize findings across 50+ papers, compare contradictory methodologies, and extract empirical tables.',
    cards: [
      { step: '1. Multi-PDF Ingest', desc: 'Drop arXiv or PubMed whitepapers with instant 384-dim pgvector chunk indexing.' },
      { step: '2. Cross-Synthesis', desc: 'Prompt the workspace to contrast conclusions and statistical p-values with citations.' },
      { step: '3. Formatted Export', desc: 'Export verified dossiers with page-level evidence in PDF, DOCX, CSV, or JSON.' },
    ],
  },
  {
    id: 'legal',
    label: 'Legal & Compliance',
    title: 'Contract Redline & Clause Audit',
    subtitle: 'Detect liability cap shifts, venue changes, and unilateral notice cliffs across MSA revisions.',
    cards: [
      { step: '1. Baseline vs. Candidate', desc: 'Align execution drafts side-by-side with exact verbatim and semantic diffing.' },
      { step: '2. Risk Rationale', desc: 'Propose balanced clause rewrites inside the immutable TipTap Online Editor.' },
      { step: '3. Evidence Matrix', desc: 'Generate structured discrepancy tables with severity ratings for counsel review.' },
    ],
  },
  {
    id: 'business',
    label: 'Business Operations',
    title: 'Financial Variance & Sheet Audits',
    subtitle: 'Audit multi-sheet workbooks deterministically, flag z-score outliers, and reconcile narratives.',
    cards: [
      { step: '1. Deterministic Math', desc: 'Compute totals, growth rates, missing cells, and duplicates in pure JS.' },
      { step: '2. Outlier Detection', desc: 'Pinpoint exact Sheet!Cell anomalies with z-score explanations.' },
      { step: '3. Lossless Conversion', desc: 'Convert DOCX, PDF, XLSX, CSV, MD, and HTML batches cleanly.' },
    ],
  },
  {
    id: 'education',
    label: 'Education & Academia',
    title: 'Multilingual Study & Translation',
    subtitle: 'Translate lecture notes and policy handbooks across Tamil, Hindi, Telugu, Malayalam, and Kannada.',
    cards: [
      { step: '1. Auto-OCR Intake', desc: 'Extract clean Unicode text from scanned PDFs and mobile captures.' },
      { step: '2. Layout Preservation', desc: 'Keep headings, tables, and terminology glossaries locked across languages.' },
      { step: '3. Executive Digests', desc: 'Distill dense readings into balanced, cited study briefs.' },
    ],
  },
];

export default function LandingPage() {
  const [activeRole, setActiveRole] = useState<RoleTab>('research');
  const [understandIdx, setUnderstandIdx] = useState(0);
  const [outcomeIdx, setOutcomeIdx] = useState(0);
  const roleData = ROLE_TABS.find((t) => t.id === activeRole) || ROLE_TABS[0];

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#141413] flex flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-[#FBF9F5]/95 backdrop-blur-sm border-b border-[#E6E2D8]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.jpg" alt="DocxCheck" className="w-8 h-8 rounded-xl object-cover border border-[#E6E2D8]" />
            <span className="font-heading font-bold text-base tracking-tight">DocxCheck</span>
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-[#57534E]">
            <a href="#understand" className="hover:text-[#141413] transition-colors">Understand</a>
            <a href="#compare" className="hover:text-[#141413] transition-colors">Compare</a>
            <a href="#capabilities" className="hover:text-[#141413] transition-colors">Capabilities</a>
            <a href="#use-cases" className="hover:text-[#141413] transition-colors">Use Cases</a>
            <a href="#principles" className="hover:text-[#141413] transition-colors">Principles</a>
          </nav>
          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#141413] hover:bg-[#D9381E] text-white text-xs font-semibold transition-colors"
          >
            <span>Open Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="hero-warm-glow pt-14 pb-12 px-4 sm:px-6 text-center">
        <div className="max-w-4xl mx-auto space-y-6">
          <h1 className="text-4xl sm:text-6xl font-display font-semibold tracking-tight leading-[1.08] text-[#141413]">
            <span className="word-mask"><span style={{ animationDelay: '0ms' }}>Make</span></span>{' '}
            <span className="word-mask"><span style={{ animationDelay: '60ms' }}>every</span></span>{' '}
            <span className="word-mask"><span style={{ animationDelay: '120ms' }}>document</span></span>
            <br />
            <span className="word-mask"><span className="italic text-[#D9381E]" style={{ animationDelay: '180ms' }}>work</span></span>{' '}
            <span className="word-mask"><span className="italic text-[#D9381E]" style={{ animationDelay: '240ms' }}>together.</span></span>
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/workspace"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#141413] hover:bg-[#D9381E] text-white text-xs font-semibold transition-colors"
            >
              <span>Open Workspace</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <a
              href="#capabilities"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-[#E6E2D8] hover:border-[#141413] text-xs font-semibold text-[#141413] transition-colors"
            >
              Explore Capabilities
            </a>
          </div>

          {/* Hero Workspace Frame with Non-Overlapping Floating Telemetry Chips */}
          <div className="relative max-w-4xl mx-auto pt-8">
            <div className="hidden lg:flex absolute -left-6 top-6 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E2D8] shadow-editorial text-left">
              <span className="w-7 h-7 rounded-lg bg-[#FDF2F0] text-[#D9381E] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[11px] font-bold text-[#141413]">AI Analysis Report</div>
                <div className="text-[10px] text-[#57534E]">Executive Synthesis &middot; 14 citations</div>
              </div>
            </div>

            <div className="hidden lg:flex absolute -right-8 top-20 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E2D8] shadow-editorial text-left">
              <span className="w-7 h-7 rounded-lg bg-[#FDF2F0] text-[#D9381E] flex items-center justify-center">
                <GitCompareArrows className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[11px] font-bold text-[#141413]">Differences Detected</div>
                <div className="text-[10px] text-[#57534E]">Clause discrepancies flagged</div>
              </div>
            </div>

            <div className="hidden lg:flex absolute -left-6 -bottom-4 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E2D8] shadow-editorial text-left">
              <span className="w-7 h-7 rounded-lg bg-[#EFF4F8] text-[#3B5978] flex items-center justify-center">
                <Database className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[11px] font-bold text-[#141413]">Isolated Vector Store</div>
                <div className="text-[10px] text-[#57534E]">384-dim pgvector &middot; Tenant RLS</div>
              </div>
            </div>

            <div className="hidden lg:flex absolute -right-6 -bottom-4 z-20 items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white border border-[#E6E2D8] shadow-editorial text-left">
              <span className="w-7 h-7 rounded-lg bg-[#EEF6F1] text-[#1F6E43] flex items-center justify-center">
                <ScanText className="w-4 h-4" />
              </span>
              <div>
                <div className="text-[11px] font-bold text-[#141413]">Multilingual OCR</div>
                <div className="text-[10px] text-[#57534E]">OCR Engine Active &middot; 40+ languages</div>
              </div>
            </div>

            <div className="rounded-[22px] bg-white border border-[#E6E2D8] shadow-editorial overflow-hidden">
              <div className="h-9 bg-[#F3F0E8] border-b border-[#E6E2D8] px-4 flex items-center justify-between text-[11px] text-[#57534E]">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D9381E]/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#B45309]/60" />
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1F6E43]/60" />
                </div>
                <span className="font-mono">DocxCheck Workspace</span>
                <span />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] min-h-[290px] text-left">
                <div className="bg-[#F3F0E8]/60 border-r border-[#E6E2D8] p-3.5 space-y-1.5 text-xs">
                  <div className="px-2.5 py-2 rounded-lg bg-[#141413] text-white font-semibold flex items-center gap-2">
                    <LayoutGrid className="w-3.5 h-3.5" />
                    <span>Ask Doc</span>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg text-[#57534E] flex items-center gap-2">
                    <FileCheck2 className="w-3.5 h-3.5" />
                    <span>My Documents</span>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg text-[#57534E] flex items-center gap-2">
                    <GitCompareArrows className="w-3.5 h-3.5" />
                    <span>Side-by-Side Compare</span>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg text-[#57534E] flex items-center gap-2">
                    <Languages className="w-3.5 h-3.5" />
                    <span>Context Translation</span>
                  </div>
                  <div className="px-2.5 py-2 rounded-lg text-[#57534E] flex items-center gap-2">
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel Intelligence</span>
                  </div>
                </div>
                <div className="p-6 flex flex-col justify-center items-center bg-[#FBF9F5]/40 space-y-4">
                  <div className="w-full max-w-md rounded-2xl bg-white border border-[#E6E2D8] p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 border border-[#E6E2D8] rounded-xl px-3 py-2 text-xs text-[#57534E]">
                      <span>Ask anything about the loaded contracts...</span>
                      <span className="w-6 h-6 rounded-lg bg-[#141413] text-white flex items-center justify-center text-[10px]">&uarr;</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-[#EFF4F8] text-[#3B5978]">PDF</span>
                      <span className="px-2 py-0.5 rounded bg-[#F3F0E8] text-[#141413]">DOCX</span>
                      <span className="px-2 py-0.5 rounded bg-[#EEF6F1] text-[#1F6E43]">XLSX</span>
                      <span className="text-[#57534E] ml-1">Drop files here to analyze</span>
                    </div>
                  </div>
                  <div className="w-full max-w-md grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-white border border-[#E6E2D8]">
                      <div className="flex items-center justify-between font-semibold">
                        <span>Merger_v4.docx</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#EEF6F1] text-[#1F6E43] text-[10px]">Indexed</span>
                      </div>
                      <div className="text-[10px] text-[#57534E] mt-1 font-mono">42 Pages &middot; English</div>
                    </div>
                    <div className="p-3 rounded-xl bg-white border border-[#E6E2D8]">
                      <div className="flex items-center justify-between font-semibold">
                        <span>Trial_Protocol.pdf</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#EEF6F1] text-[#1F6E43] text-[10px]">Indexed</span>
                      </div>
                      <div className="text-[10px] text-[#57534E] mt-1 font-mono">18 Pages &middot; Tamil/EN</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capability Marquee */}
      <div className="border-y border-[#E6E2D8] bg-[#F3F0E8]/60 py-3 overflow-hidden">
        <div className="roller-viewport">
          <div className="roller-track flex items-center gap-8 text-[11px] font-mono font-semibold uppercase tracking-wider text-[#57534E]">
            {[0, 1].map((dup) => (
              <div key={dup} className="flex items-center gap-8 pr-8 shrink-0">
                <span>DOCUMENT INTELLIGENCE</span>
                <span>&bull;</span>
                <span>SEMANTIC SIMILARITY</span>
                <span>&bull;</span>
                <span>SIDE-BY-SIDE COMPARISON</span>
                <span>&bull;</span>
                <span>AUTO-OCR ENGINE</span>
                <span>&bull;</span>
                <span className="text-[#1F6E43]">INDEXING 14 PDFS &middot; 72%</span>
                <span>&bull;</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Understand Section */}
      <section id="understand" className="py-16 px-4 sm:px-6 max-w-6xl mx-auto w-full space-y-16">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h2 className="text-3xl sm:text-4xl font-display font-semibold tracking-tight">
            Document Intelligence. Everything connected.
          </h2>
          <p className="text-sm text-[#57534E] leading-relaxed">
            Your documents hold more information than you can read one by one. Bring it all into focus, discover critical differences, and turn unstructured files into verifiable decisions.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div className="rounded-2xl bg-white border border-[#E6E2D8] p-5 space-y-4 shadow-editorial">
            <div className="text-xs font-mono text-[#57534E] border-b border-[#ECE9E0] pb-2">
              Master_SaaS_Agreement_2026.pdf
            </div>
            <p className="text-xs text-[#141413] leading-relaxed bg-[#FBF9F5] p-3.5 rounded-xl border border-[#E6E2D8]">
              &ldquo;Vendor warrants minimum monthly service availability of 99.95%, excluding scheduled maintenance windows agreed upon under Exhibit C.&rdquo;
            </p>
            <div className="text-[11px] font-mono text-[#D9381E]">TABLE 4B: PENALTY MATRIX &middot; Parsed 4x3 cells</div>
          </div>

          <div className="space-y-3">
            <h3 className="text-2xl font-display font-semibold">Your documents. Fully understood.</h3>
            {[
              ['1. Smart Document Extraction', 'Extract text, headings, paragraphs, and tables from PDFs, Word documents, and scanned files.'],
              ['2. Contextual Intelligence', 'Search across your documents and discover relevant evidence using natural language.'],
              ['3. Document Organization', 'Keep files structured, searchable, and isolated inside your workspace library.'],
              ['4. Version Intelligence', 'Understand exactly what changed between document versions, including additions and removals.'],
            ].map(([title, desc], idx) => (
              <button
                key={title}
                type="button"
                onClick={() => setUnderstandIdx(idx)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  understandIdx === idx ? 'bg-white border-[#D9381E]' : 'bg-white/70 border-[#E6E2D8] hover:border-[#D6D0C2]'
                }`}
              >
                <div className="text-xs font-heading font-bold text-[#141413]">{title}</div>
                <div className="text-xs text-[#57534E] mt-1">{desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Outcomes / Compare Section */}
        <div id="compare" className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
          <div className="space-y-3 order-2 lg:order-1">
            <h3 className="text-2xl font-display font-semibold">Complex documents into clear outcomes.</h3>
            {[
              ['1. Intelligent Comparison', 'Find exact matches, semantic similarities, and important clause differences between files.'],
              ['2. Context-Preserving Translation', 'Translate documents across 5+ Indic and global scripts while keeping layout intact.'],
              ['3. AI Summarization', 'Turn lengthy agreements into structured executive briefs with page citations.'],
              ['4. Data Intelligence', 'Analyze Excel data deterministically, discover z-score outliers, and plot trends.'],
            ].map(([title, desc], idx) => (
              <button
                key={title}
                type="button"
                onClick={() => setOutcomeIdx(idx)}
                className={`w-full text-left p-4 rounded-xl border transition-colors ${
                  outcomeIdx === idx ? 'bg-white border-[#D9381E]' : 'bg-white/70 border-[#E6E2D8] hover:border-[#D6D0C2]'
                }`}
              >
                <div className="text-xs font-heading font-bold text-[#141413]">{title}</div>
                <div className="text-xs text-[#57534E] mt-1">{desc}</div>
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-white border border-[#E6E2D8] p-5 space-y-4 shadow-editorial order-1 lg:order-2">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8]">
                <div className="text-[10px] font-mono text-[#57534E] mb-1">FILE A (BASELINE)</div>
                <p>Vendor indemnification liability shall be capped at 12 months of prepaid fees.</p>
              </div>
              <div className="p-3 rounded-xl bg-[#FDF2F0] border border-[#F5C6BE]">
                <div className="text-[10px] font-mono text-[#D9381E] mb-1">FILE B (REVISED)</div>
                <p>Vendor indemnification liability shall extend to 24 months with uncapped IP claims.</p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F3F0E8] border border-[#E6E2D8] flex items-center justify-between text-xs font-mono">
              <span>Semantic Similarity Score</span>
              <span className="font-bold text-[#D9381E]">81.4% (Material Divergence)</span>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities 6-Card Grid */}
      <section id="capabilities" className="py-14 px-4 sm:px-6 max-w-6xl mx-auto w-full space-y-8">
        <h2 className="text-3xl font-display font-semibold text-center">One workspace. Multiple document capabilities.</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {[
            { icon: Sparkles, title: 'Cross-Document Ask AI', desc: 'Ask natural questions and receive grounded answers citing exact page numbers.' },
            { icon: GitCompareArrows, title: 'Visual Redline & Diff Engine', desc: 'Automatic side-by-side clause alignment with semantic drift alerts.' },
            { icon: Languages, title: 'Layout Translation', desc: 'Translate across Tamil, Hindi, Telugu, Malayalam, Kannada, and global languages.' },
            { icon: PenTool, title: 'Online Editor', desc: 'TipTap editing with non-destructive v2 clause revisions and instant rollback.' },
            { icon: FileSpreadsheet, title: 'Excel Intelligence', desc: 'Deterministic workbook audits, z-score outlier coordinates, and trend plots.' },
            { icon: FileBarChart, title: 'Reports & Insights', desc: 'Compile cited evidence dossiers and export in PDF, DOCX, XLSX, CSV, or JSON.' },
          ].map((c, idx) => {
            const Icon = c.icon;
            return (
              <div
                key={c.title}
                style={{ animationDelay: `${idx * 60}ms` }}
                className="editorial-card tactile-card reveal-card p-5 flex flex-col justify-between gap-3 h-full"
              >
                <div className="space-y-2">
                  <span className="w-8 h-8 rounded-lg bg-[#F3F0E8] text-[#141413] flex items-center justify-center">
                    <Icon className="w-4 h-4" />
                  </span>
                  <h3 className="text-sm font-heading font-bold">{c.title}</h3>
                  <p className="text-xs text-[#57534E] leading-relaxed">{c.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Role-Based Use Cases with Stable min-h-[260px] */}
      <section id="use-cases" className="py-14 px-4 sm:px-6 max-w-5xl mx-auto w-full space-y-6 text-center">
        <h2 className="text-3xl font-display font-semibold">Built for document-heavy work.</h2>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {ROLE_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveRole(t.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                activeRole === t.id
                  ? 'bg-[#141413] text-white border-[#141413]'
                  : 'bg-white text-[#57534E] border-[#E6E2D8] hover:text-[#141413]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="editorial-card p-6 sm:p-8 text-left space-y-6 min-h-[260px]">
          <div>
            <h3 className="text-lg font-heading font-bold">{roleData.title}</h3>
            <p className="text-xs text-[#57534E] mt-1">{roleData.subtitle}</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {roleData.cards.map((c) => (
              <div key={c.step} className="p-4 rounded-xl bg-[#FBF9F5] border border-[#E6E2D8] space-y-1.5">
                <div className="text-xs font-heading font-bold">{c.step}</div>
                <div className="text-xs text-[#57534E] leading-relaxed">{c.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Principles & CTA */}
      <section id="principles" className="py-14 px-4 sm:px-6 max-w-5xl mx-auto w-full space-y-8">
        <h2 className="text-3xl font-display font-semibold text-center">
          Intelligence should make your work clearer, not more complicated.
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            ['1. Evidence before conclusions', 'Every summary, diff, and Q&A answer links back to verified page citations.'],
            ['2. Human control over AI changes', 'Original v1 uploads remain immutable; proposed edits require explicit approval.'],
            ['3. Tenant-isolated privacy', 'Guest sessions auto-clean after 24 hours with zero cross-workspace leakage.'],
          ].map(([title, desc], idx) => (
            <div
              key={title}
              style={{ animationDelay: `${idx * 70}ms` }}
              className="editorial-card tactile-card reveal-card p-5 space-y-2"
            >
              <ShieldCheck className="w-4 h-4 text-[#1F6E43]" />
              <div className="text-xs font-heading font-bold">{title}</div>
              <p className="text-xs text-[#57534E] leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>

        <div className="editorial-card p-8 text-center space-y-4">
          <CheckCircle2 className="w-6 h-6 text-[#D9381E] mx-auto" />
          <h3 className="text-2xl font-display font-semibold">Bring your documents into focus.</h3>
          <p className="text-xs text-[#57534E]">Start with your files immediately—open access, no sign-up required.</p>
          <Link
            href="/workspace"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#141413] hover:bg-[#D9381E] text-white text-xs font-semibold transition-colors"
          >
            <span>Open DocxCheck Workspace</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* Dark Archival Footer */}
      <footer className="bg-[#141413] text-[#FBF9F5] py-10 px-4 sm:px-6 mt-auto">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2">
            <img src="/logo.jpg" alt="DocxCheck" className="w-7 h-7 rounded-lg object-cover border border-white/15" />
            <span className="font-heading font-bold">DocxCheck</span>
            <span className="text-[#A8A29E] ml-2">Evidence-First Document Intelligence</span>
          </div>
          <div className="text-[#A8A29E] font-mono text-[11px]">
            Open Access &middot; Tenant-Isolated &middot; Grounded Citations
          </div>
        </div>
      </footer>
    </div>
  );
}
