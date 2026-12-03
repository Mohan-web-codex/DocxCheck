# DocxCheck — Evidence-First Document Intelligence Workspace

**DocxCheck** is a full-stack AI document intelligence, hybrid comparison, multilingual Auto-OCR & translation, TipTap revision studio, deterministic spreadsheet audit, and forensic evidence reporting platform. Built for instant guest sessions with strict PostgreSQL Row-Level Security (RLS) tenant isolation and seamless email account linking—engineered to run cleanly on a **$0/month free-tier deployment footprint**.

---

## Core Capability Matrix

| Module | Route | Highlights |
| :--- | :--- | :--- |
| **Ask Doc (Grounded RAG)** | `/workspace` | SSE token streaming backed by `pgvector` chunk retrieval, mandatory page/section citations, strict refusal rules, point-by-point **AI Signals**, and **Source Trace** provenance panels. |
| **My Documents** | `/workspace/library` | Isolated workspace library with client-side PDF gatekeeping, magic-byte validation, SHA-256 deduplication, private bucket promotion, backend Auto-OCR badges, and cross-tool launch actions. |
| **Recent Activity** | `/workspace/activity` | Live worker job tracker with a 5-stage horizontal progress stepper (`Queued → Validating → Processing → Finalizing → Completed`), cooperative cancellation, and chronological grouping. |
| **Hybrid Comparison Engine** | `/workspace/compare` | `1:1`, `1:N`, `M:N`, `Version Diff`, and `Cross-Language` runs combining n-gram exact overlap, Levenshtein near-exact, `pgvector` semantic similarity, structural heading diffs, contradiction flags, **OpenAlex / Crossref / Wikipedia** web origin search, and synchronized Recharts views. |
| **Summarize & Translate** | `/workspace/summarize-translate` | Four summary presets (`Executive Brief`, `Detailed`, `Action Items`, `Multi-Doc Synthesis`), Indic-priority translation (`Tamil`, `Hindi`, `Telugu`, `Malayalam`, `Kannada`, `English`, plus global languages), glossary locking, inline segment review edits, and one-click `Summarize → Translate` handoff. |
| **Document Studio — Editor** | `/workspace/studio?tab=editor` | Code-split TipTap rich-text editor with an inline Vermilion/Forest **AI Clause Optimization Diff Card** (`Accept Revision` / `Reject`), immutable version history, restore, and `.docx` / `.pdf` / `.html` / `.md` exports. |
| **Document Studio — Converter** | `/workspace/studio?tab=converter` | Pure-JavaScript 7-format batch converter across `DOCX`, `PDF`, `XLSX`, `CSV`, `MD`, `HTML`, and `TXT` (zero LibreOffice/Python binary dependency) with `PDF → DOCX` layout disclosure and formula-safe outputs. |
| **Document Studio — Excel** | `/workspace/studio?tab=excel` | Deterministic statistical engine (`mean`, `median`, `stdDev`, Pearson correlations, Z-score / IQR outliers highlighted by `Sheet!Cell`), Recharts visualizations, strictly grounded AI commentary, and **CSV formula-injection neutralization**. |
| **Reports & Insights** | `/workspace/reports` | Compiles structured forensic dossiers from workspace runs and exports deterministic **PDF**, **DOCX**, **XLSX**, **CSV**, **JSON**, **HTML**, and **TXT** artifacts. |
| **Settings & Privacy** | `/workspace/settings` | UI & translation defaults, default backend `tesseract.js` Auto-OCR language priority & low-confidence review flagging, AI routing (`cloud_failover` vs `local_only`), Reduced Motion, Interface Density (`Comfortable` / `Compact`), JSON workspace export, and 1-click guest data purge. |

---

## System Architecture

```mermaid
flowchart LR
    UI["Next.js 14 Frontend<br/>(Archival Press UI · Newsreader + Plus Jakarta Sans · TipTap · Recharts)"] -->|/api/v1/* Reverse Proxy| API["Express 5 Authoritative API<br/>(Rate Limiter · Auth JWT · Quota Engine)"]
    API -->|Enqueues Jobs & Queries| DB[("Supabase PostgreSQL 16<br/>pgvector 384d · 42 RLS Tables")]
    API -->|Private Quarantine & Artifacts| STORE[("Supabase Private Storage<br/>quarantine · documents · artifacts")]
    WORKER["Background Worker<br/>(Embedded or Standalone · SKIP LOCKED)"] -->|Claims & Leases Jobs| DB
    WORKER -->|Default Auto-OCR (tesseract.js) & Extraction| STORE
    WORKER --> AI["AI Adapter Failover Chain<br/>ml_service → Groq → Gemini → OpenRouter"]
    API --> AI
```

---

## Security & Deterministic-Engine Highlights

- **Strict Multi-Tenant Isolation (42 RLS Tables):** Every workspace resource is scoped by `workspace_id` and enforced across **42 Supabase PostgreSQL tables** with `rowsecurity = true` (`user_has_workspace_access`) alongside private storage buckets (`quarantine-private`, `documents-private`, `artifacts-private`).
- **Atomic Quotas & Proxy-Aware Burst Protection:** Concurrency-safe PostgreSQL RPC functions (`check_and_increment_quota`, `release_quota_increment`) pair with `app.set('trust proxy', 1)` sliding-window rate limiting and normalized HTTP `429` upgrade prompts.
- **XML Prompt-Injection Fencing & Grounded Refusals:** Untrusted document text is enclosed in `<untrusted_document_evidence>` XML delimiters before LLM invocation, and citations are post-verified against stored document chunks.
- **Deterministic Math & CSV Formula Shielding:** Spreadsheet means, correlations, and Z-score outliers are computed deterministically in Node.js (never delegated to LLM arithmetic), while spreadsheet/report CSV cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are neutralized to prevent Excel formula injection.
- **Immutable `v1` Originals & 24h Guest Retention:** Original `v1` uploads stay strictly read-only across studio revisions, translations, and conversions; anonymous guest workspaces expire and purge automatically after 24 hours or immediately on user request (`DELETE /api/v1/settings/guest-data`).

---

## Local Quickstart

### Prerequisites
- Node.js `>= 20`
- A free [Supabase](https://supabase.com) project (PostgreSQL with `pgvector` + private storage buckets) and API keys for [Groq](https://console.groq.com) / [Google Gemini](https://aistudio.google.com) / [OpenRouter](https://openrouter.ai) (optional for offline/unit suites).

### 1. Configure Environment
```bash
cp .env.example .env
cp frontend/.env.example frontend/.env.local
```
Fill in `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET` (>= 32 chars), and AI provider keys in `.env`. Keep `.env` and `.env.local` untracked.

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
Open `http://localhost:3000`. Express CORS automatically allows `http://localhost:*` and `http://127.0.0.1:*` when `NODE_ENV !== 'production'`.

### 4. Verification Commands (Windows PowerShell via `cmd /c`)
```bash
# Backend unit & integration test suites
cmd /c "npm test"

# Live Supabase RLS security & full-pipeline audit (requires configured .env)
cmd /c "set RUN_LIVE_DB_TESTS=true&& node --test --test-timeout=45000 test/live_supabase_security.test.js test/live_full_pipeline_audit.test.js"

# Frontend TypeScript & Next.js production build
cmd /c "cd frontend && npm run type-check && npm run build"

# End-to-end UI routes, healthz/readyz, CORS preflight & API proxy smoke check
cmd /c "node scripts/verify-ui-flows.js"
```

---

## $0/Month Production Deployment Guide

DocxCheck is built to deploy on permanent free tiers with zero paid infrastructure:

1. **Database & Private Storage (Supabase Free Tier):**
   - Run `node scripts/run-supabase-migrations.js` to apply all migrations (`001`–`008`), 42 RLS policies, `pgvector` indexes, and atomic queue/quota functions.
   - Verify private buckets exist: `quarantine-private`, `documents-private`, and `artifacts-private`.
2. **Backend + Embedded Worker (Render Free Web Service via [`render.yaml`](render.yaml)):**
   - Connect your repository to Render using `render.yaml` (`EMBEDDED_WORKER=true`, `startCommand: node server.js`, `healthCheckPath: /healthz`).
   - Configure secrets (`DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`) and set `FRONTEND_URL` to your comma-separated Vercel production/preview origins (e.g., `https://your-app.vercel.app`).
3. **Frontend (Vercel Hobby):**
   - Set **Root Directory** to `frontend`.
   - Set `NEXT_PUBLIC_BACKEND_URL=https://docxcheck-api.onrender.com`, `NEXT_PUBLIC_API_URL=/api/v1`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. **Supabase Keepalive & Retention Cleanup (GitHub Actions):**
   - Add `DATABASE_URL` to repository secrets so [`.github/workflows/supabase-keepalive-cleanup.yml`](.github/workflows/supabase-keepalive-cleanup.yml) runs automatically every 3 days (`0 4 */3 * *`) to prevent free-tier pause and invoke `purge_expired_guest_workspaces()`.
   - Optionally ping `GET https://docxcheck-api.onrender.com/healthz` during active hours to minimize Render Free cold starts (the frontend also surfaces an automatic wake-up status banner during cold boots).

---

## Author

Built by **Mohana Priyan**
