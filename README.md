# DocxCheck

> Evidence-first AI document intelligence workspace for grounded Q&A, hybrid document comparison, multilingual translation + Auto-OCR, deterministic spreadsheet audits, and immutable revision workflows.

[![Next.js](https://img.shields.io/badge/Frontend-Next.js%2014-141413?style=flat-square)](frontend)
[![Express](https://img.shields.io/badge/API-Express%205-141413?style=flat-square)](backend)
[![Supabase](https://img.shields.io/badge/Database-Supabase%20pgvector-1F6E43?style=flat-square)](supabase/migrations)
[![Vercel](https://img.shields.io/badge/Vercel-Frontend%20Ready-141413?style=flat-square)](frontend)
[![Render](https://img.shields.io/badge/Render-API%20%2B%20Worker-D9381E?style=flat-square)](render.yaml)

---

## Product Screenshots

| Landing & Intake | Ask Doc (Grounded RAG) |
| :---: | :---: |
| ![DocxCheck Landing](docs/screenshots/01-landing.png) | ![Ask Doc Split Reader](docs/screenshots/02-ask-doc.png) |
| *Editorial landing hero & instant file intake* | *Side-by-side reader, SSE citations, AI Signals & Source Trace* |

| Hybrid Document Compare | Document Studio (Editor · Converter · Excel) |
| :---: | :---: |
| ![Hybrid Compare](docs/screenshots/03-compare.png) | ![Document Studio](docs/screenshots/04-document-studio.png) |
| *1:1 / M:N overlap analytics, Web origin search & clause diff* | *TipTap v2 revisions, 7-format converter & Excel outlier audit* |

---

## Core Capabilities

| Feature | Route | Key Capabilities |
| :--- | :--- | :--- |
| **Ask Doc Grounded RAG** | `/workspace` | SSE token streaming over top-4 `pgvector` chunks (5,500-char cap), LRU/TTL cache, clickable page citations, and refusal guardrails. |
| **Hybrid Compare + Web Origin** | `/workspace/compare` | Deterministic `1:1`, `1:N`, `M:N`, `Version Diff`, & `Cross-Language` alignment + **OpenAlex / Crossref / Wikipedia** checks. |
| **Summarize & Translate** | `/workspace/summarize-translate` | 4 summary modes, Indic-first translation (`Tamil`, `Hindi`, `Telugu`, `Malayalam`, `Kannada`), glossary locks & LRU/TTL response cache. |
| **Document Studio** | `/workspace/studio` | **Online Editor** (TipTap v2), 100% deterministic pure-JS **7-format Converter**, & pure-JS **Excel Intelligence**. |
| **Default Auto-OCR & Library** | `/workspace/library` | Client PDF gatekeeping, magic-byte + SHA-256 checks, background `tesseract.js` OCR, and live job queue (`/workspace/activity`). |
| **Evidence Reports & Settings** | `/workspace/reports`, `/workspace/settings` | Multi-run forensic dossiers exported to **PDF / DOCX / XLSX / CSV / JSON / HTML / TXT** plus open-access privacy controls. |

---

## Architecture & Security

```text
DocxCheck/
├── backend/                  # Express 5 API, embedded worker, services, scripts & test suites
├── frontend/                 # Next.js 14 App Router UI (Vercel Root Directory)
├── supabase/migrations/      # Single source of truth SQL migrations (001–009)
└── docs/screenshots/         # Product screenshots
```

- **Strict Multi-Tenant RLS (42 Tables):** Every workspace table enforces `rowsecurity = true` (`user_has_workspace_access`) with private storage buckets (`quarantine-private`, `documents-private`, `artifacts-private`).
- **Open Access & Token-Efficient AI:** Unrestricted guest and registered access without paywalls or daily user caps, paired with LRU/TTL SHA-256 response caching, bounded top-4 RAG retrieval, and proxy-aware sliding-window burst protection.
- **XML Prompt Fencing:** Untrusted document excerpts are isolated inside `<untrusted_document_evidence>` tags before LLM calls, with post-verified page citations and zero LLM arithmetic on financial tables.
- **Immutable `v1` & 24h Guest Purge:** Original uploads stay read-only across edits and conversions; documents are tenant-isolated and auto-cleaned after 24h for guest sessions.

---

## Quickstart

### Local Development
```bash
# 1. Configure secrets (never commit .env files)
cp backend/.env.example backend/.env && cp frontend/.env.example frontend/.env.local

# 2. Install & apply SQL migrations (001–009)
cd backend && npm ci && node scripts/run-supabase-migrations.js
cd ../frontend && npm ci

# 3. Start backend API + embedded worker (port 5000)
cd ../backend && EMBEDDED_WORKER=true npm start

# 4. In a second terminal, start Next.js UI (port 3000)
cd frontend && npm run dev
```

### Verification & $0/Month Deploy
- **Verify locally:** `npm test` (unit & integration), `npm run build:frontend` (TypeScript + Next.js), and `npm run verify:ui` (all routes + `/healthz` + `/readyz` + CORS + API proxy).
- **Render Free (`backend/`):** Deploy [`render.yaml`](render.yaml) (`rootDir: backend`, `EMBEDDED_WORKER=true`, `/healthz`). Set Supabase, AI keys, and `FRONTEND_URL`.
- **Vercel Hobby (`frontend/`) + GitHub Actions:** Deploy `frontend` with `NEXT_PUBLIC_BACKEND_URL`; add repo secret `DATABASE_URL` so [`.github/workflows/supabase-keepalive-cleanup.yml`](.github/workflows/supabase-keepalive-cleanup.yml) keeps Supabase awake and purges expired guest data every 3 days.
