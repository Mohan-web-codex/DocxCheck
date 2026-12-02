# DocxCheck — Evidence-First Document Intelligence Workspace

**DocxCheck** is a full-stack AI document intelligence, comparison, multilingual Auto-OCR & translation, TipTap revision studio, deterministic spreadsheet audit, and forensic evidence reporting platform. Built for instant guest sessions with strict PostgreSQL Row-Level Security (RLS) tenant isolation and seamless email account linking—at a **$0/month free-tier deployment footprint**.

---

## Core Capability Matrix

| Module | Route | Highlights |
| :--- | :--- | :--- |
| **Ask Doc (Grounded RAG)** | `/workspace` | SSE token streaming backed by `pgvector` chunk retrieval, mandatory page/section citations, strict evidence refusal rules, Point-by-Point **AI Signals**, and **Source Provenance Tracing**. |
| **My Documents** | `/workspace/library` | Isolated workspace library with client-side PDF gatekeeping, magic-byte validation, SHA-256 deduplication, private bucket promotion, Auto-OCR badges, and cross-tool launch actions. |
| **Recent Activity** | `/workspace/activity` | Live worker job tracker with a 5-stage horizontal progress stepper (`Queued → Validating → Processing → Finalizing → Completed`), cooperative cancellation, and Today/Yesterday grouping. |
| **Hybrid Comparison Engine** | `/workspace/compare` | `1:1`, `1:N`, `M:N`, `Version Diff`, and `Cross-Language` runs combining n-gram exact overlap, Levenshtein near-exact, `pgvector` semantic similarity, structural heading diffs, contradiction flags, **OpenAlex / Crossref / Wikipedia** origin search, and synchronized Recharts views. |
| **Summarize & Translate** | `/workspace/summarize-translate` | Four summary presets (`Executive Brief`, `Detailed`, `Action Items`, `Multi-Doc Synthesis`), Indic-priority translation (`Tamil`, `Hindi`, `Telugu`, `Malayalam`, `Kannada`, `English`, global languages), glossary locking, inline segment review edits, and one-click `Summarize → Translate` handoff. |
| **Document Studio — Editor** | `/workspace/studio?tab=editor` | TipTap rich-text editor featuring an inline Coral/Mint **AI Clause Optimization Diff Card** (`Accept Revision` / `Reject`), version history, restore, and `.docx` / `.pdf` / `.html` / `.md` exports—while keeping original `v1` uploads strictly immutable. |
| **Document Studio — Converter** | `/workspace/studio?tab=converter` | Pure-JavaScript batch conversions across `DOCX`, `PDF`, `XLSX`, `CSV`, `MD`, `HTML`, and `TXT` (zero LibreOffice/Python binary dependency) with `PDF → DOCX` layout disclosure and formula-safe outputs. |
| **Document Studio — Excel** | `/workspace/studio?tab=excel` | Deterministic statistical analysis (`mean`, `median`, `stdDev`, Pearson correlations, Z-score / IQR outliers highlighted by `Sheet!Cell`), Recharts visualizations, AI commentary strictly grounded in deterministic JSON, and **CSV formula-injection neutralization**. |
| **Reports & Insights** | `/workspace/reports` | Compiles structured forensic dossiers from workspace runs and exports deterministic **PDF**, **DOCX**, **XLSX**, **CSV**, **JSON**, **HTML**, and **TXT** artifacts. |
| **Settings & Privacy** | `/workspace/settings` | UI & translation language defaults, backend `tesseract.js` Auto-OCR language priority & low-confidence flagging, AI routing (`cloud_failover` vs `local_only`), Reduced Motion, Interface Density (`Comfortable` / `Compact`), JSON workspace export, and 1-click guest data purge. |

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 14 Frontend<br/>(Warm Ivory UI · TipTap · Recharts · Framer Motion)"] -->|/api/v1/* Reverse Proxy| API["Express 5 Authoritative API<br/>(Rate Limiter · Auth JWT · Quota Engine)"]
    API -->|Enqueues Jobs & Queries| DB[("Supabase PostgreSQL 16<br/>pgvector 384d · 42 RLS Tables")]
    API -->|Private Quarantine & Artifacts| STORE[("Supabase Private Storage<br/>quarantine · documents · artifacts")]
    WORKER["Background Worker<br/>(Embedded or Standalone · SKIP LOCKED)"] -->|Claims & Leases Jobs| DB
    WORKER -->|Auto-OCR (tesseract.js) & Extraction| STORE
    WORKER --> AI["AI Adapter Failover Chain<br/>ml_service → Groq → Gemini → OpenRouter"]
    API --> AI
```

---

## Security & Engineering Highlights

- **Strict Multi-Tenant Isolation:** Every workspace resource is scoped by `workspace_id` and protected across **42 Supabase PostgreSQL tables** with `rowsecurity = true` (`user_has_workspace_access`) and private storage buckets (`quarantine-private`, `documents-private`, `artifacts-private`).
- **Atomic Quotas & Abuse Protection:** Concurrency-safe PostgreSQL RPC functions (`check_and_increment_quota`, `release_quota_increment`) paired with proxy-aware sliding-window burst limiting (`app.set('trust proxy', 1)`) and normalized HTTP `429 QUOTA_EXCEEDED` upgrade prompts.
- **Prompt-Injection Fencing & Grounding:** Untrusted document passages are enclosed inside `<untrusted_document_evidence>` delimiters before LLM calls; citations are post-verified against stored document chunks.
- **Deterministic Financial & Document Math:** Spreadsheet means, correlations, and Z-score anomalies are computed deterministically in Node.js (never delegated to LLM arithmetic), with `=, +, -, @` leading-character CSV formula-injection neutralization.
- **Immutable Original Artifacts & 24h Guest Retention:** Original `v1` uploads remain read-only across edits/translations/conversions; anonymous guest workspaces automatically expire and purge via scheduled worker cleanup or manual `DELETE /api/v1/settings/guest-data`.

---

## Local Quickstart

### Prerequisites
- Node.js `>= 20`
- A free [Supabase](https://supabase.com) project (PostgreSQL with `pgvector` + Storage buckets) and API keys for [Groq](https://console.groq.com) / [Google Gemini](https://aistudio.google.com) / [OpenRouter](https://openrouter.ai) (optional for test mocks).

### 1. Configure Environment
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```
Fill in `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` (>= 32 chars), and your AI provider keys inside `.env`.

### 2. Install & Run Migrations
```bash
npm install
cd frontend && npm install && cd ..
node scripts/run-supabase-migrations.js
```

### 3. Run Development Servers
In terminal 1 (API + Embedded Background Worker on port `5000`):
```bash
EMBEDDED_WORKER=true npm start
```
In terminal 2 (Next.js frontend on port `3000`):
```bash
cd frontend && npm run dev
```
Open `http://localhost:3000`.

### 4. Verification Commands (Windows PowerShell via `cmd /c`)
```bash
# Backend unit & integration tests (128 tests, 33 suites)
cmd /c "npm test"

# Live Supabase RLS security & full-pipeline audit (requires configured .env)
cmd /c "set RUN_LIVE_DB_TESTS=true&& node --test --test-timeout=45000 test/live_supabase_security.test.js test/live_full_pipeline_audit.test.js"

# Frontend TypeScript & Next.js production build
cmd /c "cd frontend && npm run type-check && npm run build"

# End-to-end UI routes + live API proxy smoke test
cmd /c "node scripts/verify-ui-flows.js"
```

---

## $0/Month Production Deployment Guide

DocxCheck runs cleanly on permanent free tiers with zero paid infrastructure:

1. **Database & Storage (Supabase Free Tier):**
   - Run `node scripts/run-supabase-migrations.js` to provision all 42 RLS tables, `pgvector`, and queue/quota functions.
   - Ensure private buckets exist: `quarantine-private`, `documents-private`, `artifacts-private`.
2. **Backend + Embedded Worker (Render Free Web Service via [`render.yaml`](render.yaml)):**
   - Connect your GitHub repo to Render using `render.yaml` (`EMBEDDED_WORKER=true`, `startCommand: node server.js`, `healthCheckPath: /healthz`).
   - Add secrets (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`) and set `FRONTEND_URL` to your comma-separated Vercel domains (e.g. `https://your-app.vercel.app`).
3. **Frontend (Vercel Hobby):**
   - Set **Root Directory** to `frontend`.
   - Set `NEXT_PUBLIC_BACKEND_URL=https://docxcheck-api.onrender.com`, `NEXT_PUBLIC_API_URL=/api/v1`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. **Optional Cold-Start Keepalive (GitHub Actions):**
   - Schedule a cron workflow every 14 minutes hitting `GET https://docxcheck-api.onrender.com/healthz` during active hours to minimize Render Free cold starts (~30–50s wake-up banner is built into the frontend automatically when sleeping).

---

## Author

Built by **Mohana Priyan**
