# DocxCheck — Comprehensive Repository & Security Audit

**Audit Date:** 2026-11-28  
**Auditor:** Principal Software Architect, Staff Backend Engineer & Application Security Engineer  
**Repository:** `Mohan-web-codex/DocxCheck`  
**Base Branch:** `main`  
**Working Branch:** `chore/antigravity-engineering-foundation`  
**Commit Inspected:** `d889fed docs: clarify Antigravity skill discovery layout`  
**Audit Scope:** Full codebase audit covering root Express application (`server.js`, `package.json`), Next.js 14 frontend (`frontend/`), API route handlers, data models, authentication mechanisms, AI integration points, upload handling, error handling, Git history, and secrets configuration.

---

## 1. Executive Summary

DocxCheck represents an early-stage prototype transitioning toward an enterprise document intelligence workspace. The current codebase is characterized by an architectural split-brain: an older CommonJS Express/MongoDB backend at the root (`server.js`), an independent Next.js 14 application with Edge API routes under `frontend/`, and dead client-side API bindings (`apiClient.ts`).

Critical vulnerabilities exist in authentication (hardcoded JWT fallback secret, insecure pseudo-random OTP generation, plaintext OTP storage, absence of rate limiting), file handling (unbounded in-memory Multer storage creating immediate DoS vectors, absence of server-side magic byte validation), and AI similarity logic (prompting an LLM to hallucinate similarity percentages rather than computing deterministic lexical and semantic passage alignment).

Before developing additional product features, the repository requires strict architectural consolidation, elimination of security defects, and establishment of a durable background processing pipeline.

---

## 2. Categorized Findings Matrix

### [CRITICAL] SEC-01: Insecure JWT Fallback Secret and Verification Inconsistency
- **File & Function:** `server.js` — `app.post('/api/auth/verify-otp')` (line 167) and `authMiddleware` (line 95)
- **Actual Evidence:**
  ```javascript
  // Line 167:
  const token = jwt.sign(
    { _id: user._id, phone: user.phone },
    process.env.JWT_SECRET || 'fallback_secret_key',
    { expiresIn: '7d' }
  );

  // Line 95:
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  ```
- **Impact:** If `JWT_SECRET` is unset in the environment, tokens are signed with the well-known public string `'fallback_secret_key'`. Any attacker knowing this string can forge arbitrary JWTs with any `userId` or administrative identity. Furthermore, `jwt.verify` at line 95 attempts verification with `undefined` when `JWT_SECRET` is missing, causing erratic verification behavior or unhandled exceptions.
- **Recommended Correction:** Remove the fallback string entirely. Centralize environment configuration with fail-fast startup validation. The server must terminate immediately on startup if `JWT_SECRET` is not provided or fails minimum entropy requirements (minimum 256 bits / 32 bytes).
- **Required Regression Test:** `test_jwt_fails_fast_on_missing_secret` and `test_jwt_rejects_arbitrary_signature_with_fallback_key`.
- **Priority:** CRITICAL

---

### [CRITICAL] SEC-02: Cryptographically Weak OTP Generation, Plaintext Storage, and Brute-Force Exposure
- **File & Function:** `server.js` — `app.post('/api/auth/send-otp')` (lines 122–130) and `app.post('/api/auth/verify-otp')` (lines 153–166)
- **Actual Evidence:**
  ```javascript
  // Line 122:
  const otp = Math.floor(100000 + Math.random() * 900000).toString(); // 6 digit OTP

  // Lines 127-130:
  await User.findOneAndUpdate(
    { phone },
    { otp, otpExpires },
    { upsert: true, new: true }
  );

  // Line 143:
  console.log(`[TEST MODE] OTP generated for ${phone}: ${otp}`);
  ```
- **Impact:**
  1. `Math.random()` is a pseudo-random number generator (PRNG) that is cryptographically insecure and predictable.
  2. The generated OTP is stored in plaintext in the MongoDB `User` document.
  3. The OTP is emitted directly to server `stdout` via `console.log`.
  4. There is no rate limiting, IP throttling, or maximum attempt counter on `/api/auth/verify-otp`. An attacker can brute-force all 1,000,000 possible 6-digit combinations within the 10-minute validity window without triggering lockouts or delays.
- **Recommended Correction:**
  1. Use `crypto.randomInt(100000, 1000000).toString()`.
  2. Store a salted cryptographic hash (SHA-256 or bcrypt) of the OTP in the database.
  3. Redact OTP from all logs unconditionally.
  4. Implement strict rate limiting (max 3 verification attempts per 10 minutes per phone/IP, with progressive exponential backoff and lockout).
- **Required Regression Test:** `test_otp_rate_limiting_lockout_after_3_attempts`, `test_otp_hash_storage_not_plaintext`.
- **Priority:** CRITICAL

---

### [CRITICAL] SEC-03: Denial of Service via Unbounded In-Memory File Uploads (Multer MemoryStorage)
- **File & Function:** `server.js` — `upload.fields`, `upload.single` (lines 57, 179, 219, 253)
- **Actual Evidence:**
  ```javascript
  const upload = multer({ storage: multer.memoryStorage() });
  ```
- **Impact:** Uploaded files (`refFile`, `tgtFile`, `document`) are buffered entirely in Node.js V8 heap memory. Multer is configured without `limits` (`fileSize`, `files`, `fieldSize`). An attacker or concurrent legitimate users uploading several 50 MB PDFs or DOCX files will immediately trigger Node.js heap exhaustion (`JavaScript heap out of memory`), crashing the single-threaded server process.
- **Recommended Correction:** Replace `memoryStorage` with streaming uploads directly to a private quarantine bucket in object storage (or bounded disk storage). Enforce strict multipart limits: maximum file size (50 MB), maximum files (2 for 1:1, bounded batches for N), and file signature validation before persistence.
- **Required Regression Test:** `test_upload_rejects_payload_exceeding_size_limit_with_413`.
- **Priority:** CRITICAL

---

### [CRITICAL] ARCH-01: Non-Deterministic LLM-Hallucinated Document Similarity
- **File & Function:** `server.js` — `app.post('/api/analyze')` (lines 179–216) and `frontend/src/app/api/similarity/route.ts` (lines 18–186)
- **Actual Evidence:**
  ```javascript
  // server.js:
  const prompt = `You are a forensic document similarity analyzer. 
  Analyze the similarity between the reference and target...
  Return strictly JSON matching this schema:
  { "similarity_score": <0-100>, "matched_words": <number>, "total_words": <number>, "common_phrases": ["phrase1", "phrase2"], ... }`;
  const result = await model.generateContent(...);
  ```
- **Impact:** The core value proposition of DocxCheck is presented as "forensic similarity & plagiarism detection". However, the system delegates similarity calculation entirely to an LLM instruction prompt. LLMs cannot deterministically compute mathematical word counts, token overlaps, or exact character offset spans across multi-page documents. The resulting percentages, matched word counts, and "High/Moderate/Low" verdicts are generative hallucinations that fluctuate between requests, rendering the product legally, scientifically, and commercially unusable.
- **Recommended Correction:** Establish an algorithmic document processing pipeline:
  1. Section-aware text extraction and Unicode normalization.
  2. Exact match detection via cryptographic chunk hashing.
  3. Near-exact overlap via MinHash/LSH shingling.
  4. Semantic passage retrieval via dense embeddings (pgvector).
  5. Exact character/token offset alignment.
  6. LLM utilization strictly limited to qualitative explanation of identified passages, never for calculating metrics or scores.
- **Required Regression Test:** `test_deterministic_similarity_returns_identical_score_for_identical_runs`.
- **Priority:** CRITICAL

---

### [HIGH] SEC-04: Unauthenticated and Unbounded Next.js Edge API Routes
- **File & Function:** `frontend/src/app/api/chat/route.ts`, `frontend/src/app/api/similarity/route.ts`, `frontend/src/app/api/summarize-translate/route.ts`
- **Actual Evidence:** All three Next.js Edge route handlers accept `POST` requests without session verification, JWT validation, or API key checks. They directly read `process.env.GEMINI_API_KEY` and forward requests to Google's Gemini API (`gemini-1.5-flash`).
- **Impact:** Any unauthorized internet client can invoke these endpoints directly, consuming the product's Google Cloud / Gemini API quotas, inflating billing, and causing resource starvation for authorized users.
- **Recommended Correction:** Enforce server-side authentication and workspace-scoped authorization on all API routes. Consolidate API ownership so that all document operations flow through the authoritative backend with tenant verification.
- **Required Regression Test:** `test_edge_routes_reject_unauthenticated_requests_with_401`.
- **Priority:** HIGH

---

### [HIGH] ARCH-02: Backend Architecture Split-Brain and Dead Client Bindings
- **File & Function:** `server.js`, `frontend/src/app/api/*`, `frontend/src/lib/api.ts`, `frontend/src/utils/apiClient.ts`
- **Actual Evidence:**
  - `server.js` hosts `/api/auth/*`, `/api/analyze`, `/api/webscan`, `/api/summarize`, `/api/history`.
  - Next.js hosts `/api/chat`, `/api/similarity`, `/api/summarize-translate`.
  - `frontend/src/lib/api.ts` connects to `http://localhost:5000` (`server.js`).
  - `frontend/src/utils/apiClient.ts` attempts to call non-existent endpoints:
    - `${BACKEND_URL}/api/fast-tools/summarize` (Does not exist)
    - `${BACKEND_URL}/api/fast-tools/translate` (Does not exist)
    - `${BACKEND_URL}/api/vectors/index` (Does not exist)
- **Impact:** Duplicate business logic across two runtimes, confusion regarding API source of truth, and runtime crashes when frontend components invoke `apiClient.ts` methods that call 404 endpoints.
- **Recommended Correction:** Designate a single authoritative API boundary (modular Node.js/Express monolith transitioning to versioned `/api/v1` routes), decommission orphaned Next.js API routes, and align client SDKs to the unified OpenAPI contract.
- **Required Regression Test:** `test_api_client_endpoints_exist_in_contract`.
- **Priority:** HIGH

---

### [HIGH] SEC-05: Absence of Multi-Tenant Scoping and Workspace Isolation (IDOR/BOLA Vulnerability)
- **File & Function:** `server.js` — `HistorySchema` (line 76) and `app.get('/api/history')` (lines 284–291)
- **Actual Evidence:**
  ```javascript
  const HistorySchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    docs: { type: String, required: true },
    ...
  });
  ```
- **Impact:** The database model is strictly flat and user-centric. There are no entities for `workspaces`, `organizations`, `projects`, `workspace_members`, or role-based access control (RBAC). In an enterprise context where teams collaborate on document collections, documents and history cannot be shared securely, nor can tenant data be quarantined or audited.
- **Recommended Correction:** Implement a multi-tenant relational schema (PostgreSQL) where every document, job, version, comparison, and audit event belongs to a `workspace_id`. Enforce workspace membership and role checks on every database access.
- **Required Regression Test:** `test_cross_workspace_document_access_returns_404_or_403`.
- **Priority:** HIGH

---

### [HIGH] PERF-01: Synchronous Heavy Document Processing in HTTP Request Handlers
- **File & Function:** `server.js` — `/api/analyze`, `/api/webscan`, `/api/summarize`; `frontend/src/app/api/similarity/route.ts`
- **Actual Evidence:** All file conversion, multimodal LLM calls, and search grounding occur synchronously inside the HTTP request/response cycle (`await model.generateContent(...)`).
- **Impact:** Multi-page documents (e.g. 50-page PDF or 100-document batches) take tens of seconds or minutes to parse and analyze. HTTP clients encounter 30-second gateway timeouts (`504 Gateway Timeout`), connections abort, and server worker threads are blocked.
- **Recommended Correction:** Transition all document processing, OCR, indexing, comparison, and export tasks to durable background jobs. HTTP handlers must immediately validate inputs, persist a `queued` job record, return a `jobId` (`202 Accepted`), and allow clients to poll or receive SSE updates.
- **Required Regression Test:** `test_comparison_returns_202_with_job_id_immediately`.
- **Priority:** HIGH

---

### [MEDIUM] SEC-06: Missing Global Error Handling and Stack Trace Leakage
- **File & Function:** `server.js` (lines 1–297)
- **Actual Evidence:**
  - No global Express error handling middleware (`app.use((err, req, res, next) => ...)`).
  - No catch-all 404 handler (`app.use((req, res) => res.status(404).json(...))`).
  - CORS failure throws an uncaught error: `callback(new Error('CORS blocked: Origin ${origin} not allowed'))`.
- **Impact:** When an unhandled exception or CORS rejection occurs, Express returns an HTML error page containing full Node.js call stacks, revealing server internals, file paths, and package versions to clients. Requesting non-existent routes returns HTML instead of JSON.
- **Recommended Correction:** Implement centralized error handling middleware returning standardized JSON error envelopes `{ error: { code, message, requestId } }`. Add explicit JSON 404 handler and health endpoints.
- **Required Regression Test:** `test_unknown_route_returns_json_404`, `test_error_response_does_not_contain_stack_trace`.
- **Priority:** MEDIUM

---

### [MEDIUM] SEC-07: Unvalidated Server Startup and Environment Configuration
- **File & Function:** `server.js` (lines 50–63)
- **Actual Evidence:**
  ```javascript
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('✅ MongoDB Connected'))
    .catch(err => console.error('❌ MongoDB Connection Error:', err));
  ```
- **Impact:** If `GEMINI_API_KEY` or `MONGODB_URI` is missing or invalid, the server still boots and binds to port 5000. It logs a console error for MongoDB but continues running in a degraded state. Inbound requests immediately crash on database operations.
- **Recommended Correction:** Implement a strict startup configuration schema (using Zod or Joi) that validates all required environment variables (`PORT`, `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, etc.) before initializing drivers or starting the HTTP listener. If validation fails, exit with code 1.
- **Required Regression Test:** `test_server_fails_fast_on_missing_env_vars`.
- **Priority:** MEDIUM

---

### [MEDIUM] SEC-08: Client-Side Direct Firebase Storage Ingestion
- **File & Function:** `frontend/src/utils/firebaseStorage.ts` (lines 30–74)
- **Actual Evidence:**
  ```javascript
  const docUniqueId = `doc_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const storagePath = `documents/${docUniqueId}/${file.name}`;
  const storageRef = ref(storage, storagePath);
  uploadBytesResumable(storageRef, validation.arrayBuffer, ...);
  ```
- **Impact:** Files are uploaded directly from the browser to Firebase Storage using client-side credentials (`NEXT_PUBLIC_FIREBASE_*`). If Firebase Security Rules are insufficiently restrictive, malicious actors can write arbitrary uninspected files, overwrite objects, or read documents from other users. Server-side validation, malware scanning, and immutable versioning are bypassed.
- **Recommended Correction:** Ingest files exclusively through authenticated, server-issued pre-signed upload URLs with strict object key generation, content-type locks, byte limits, and quarantine isolation.
- **Required Regression Test:** `test_upload_requires_server_signed_session`.
- **Priority:** MEDIUM

---

### [LOW] OPS-01: Legacy HTML / Monolithic Root Index File
- **File & Function:** `index.html` (112 KB root file)
- **Actual Evidence:** The root contains a 112 KB static HTML file from the original vanilla prototype, alongside the Next.js application in `frontend/`.
- **Impact:** Causes repository bloat and developer confusion regarding which frontend is active.
- **Recommended Correction:** Archive legacy prototype files into an isolated documentation/historical directory once Next.js components are fully integrated with the backend API.
- **Priority:** LOW

---

### [LOW] OPS-02: Package Metadata and Project Naming Inconsistency
- **File & Function:** `package.json` (line 2)
- **Actual Evidence:** `"name": "glitch-coders"`
- **Impact:** Internal package naming reflects a hackathon team moniker rather than the canonical product name `docxcheck`.
- **Recommended Correction:** Update package manifest metadata to `"name": "docxcheck-backend"`.
- **Priority:** LOW

---

### [TECHNICAL DEBT] DEBT-01: Placeholder Root Test Script
- **File & Function:** `package.json` (line 7)
- **Actual Evidence:** `"test": "echo \"Error: no test specified\" && exit 1"`
- **Impact:** No automated testing pipeline exists for the backend. Running `npm test` intentionally exits with status 1.
- **Recommended Correction:** Install and configure Jest or Vitest with Supertest. Establish a suite of unit and integration tests covering configuration validation, error middleware, authentication, and API endpoints.
- **Priority:** TECHNICAL DEBT

---

### [TECHNICAL DEBT] DEBT-02: Hardcoded UI Mock Data and Speculative Telemetry
- **File & Function:** `frontend/src/app/workspace/compare/page.tsx`, `library/page.tsx`, `translate/page.tsx`, `components/shell/CentralCanvas.tsx`
- **Actual Evidence:** Frontend components contain hardcoded strings for document titles (`Clinical_Trial_Protocol_v3.pdf`), fake passage counts ("142 Matched Passages"), and hardcoded German translations.
- **Impact:** Gives a false impression of completed features while actual backend data binding is nonexistent.
- **Recommended Correction:** As stated in the core prompt rules, leave frontend UI visual redesign frozen until approved Figma designs are delivered; replace hardcoded mock states with standard loading/empty states when connecting real backend APIs in Phase 4.
- **Priority:** TECHNICAL DEBT

---

## 3. Secrets & Configuration Security Audit

1. **Git History Inspection:**
   - Git log analysis identified that `.env` was previously committed in commit `054f7b0a246372c744d6618417f41fc6d938608f` (added 4 lines) and subsequently removed from tracking in commit `94f1232d816086b191ccce0ab4be9b406df65c3e`.
   - Inspection of commit `054f7b0a` verified:
     - `PORT=5000`
     - `MONGODB_URI=mongodb://localhost:27017/docxcheck` (Local unauthenticated URI, no credentials)
     - `JWT_SECRET=any_random_secret_here` (Generic placeholder)
     - `GEMINI_API_KEY=your_gemini_api_key_here` (Generic placeholder)
   - *Verdict:* No live production secrets or private cloud tokens were leaked in Git history.
2. **Current Environment Files:**
   - `.env.example` exists at root containing empty placeholder strings.
   - `.gitignore` properly includes `.env`, `.env.*`, `*.pem`, `*.key`, `secrets/`, and `credentials/`.
   - Local working tree has no uncommitted `.env` file (`Test-Path ".env"` is `False`).
3. **Client-Side Exposure (`NEXT_PUBLIC_`):**
   - `NEXT_PUBLIC_FIREBASE_*` variables are used in `frontend/src/utils/firebase.ts` and `firebaseStorage.ts`. While Firebase client keys are designed to be public, they require backend security rules on Firestore and Storage to prevent unauthorized access.
   - No server secrets (such as `GEMINI_API_KEY`, `JWT_SECRET`, or `MONGODB_URI`) are prefixed with `NEXT_PUBLIC_`.

---

## 4. Verification Matrix

| Area | Check | Tool / Command | Result | Evidence / Notes |
|---|---|---|---|---|
| Git Remote & Branch | Verify origin & active branch | `git remote -v; git status` | PASS | `origin` is `Mohan-web-codex/DocxCheck.git`; on branch `chore/antigravity-engineering-foundation`. |
| Uncommitted Work | Check working tree cleanliness | `git status` | PASS | Working tree completely clean; no uncommitted user files. |
| Root Test Gate | Verify current test status | `npm test` | FAIL | Intentionally exits with code 1 (`Error: no test specified`). |
| Secret Leak Scan | Scan git history for credentials | `git log -p --all -- .env` | PASS | Historical `.env` contained only local placeholders; no live keys leaked. |
| Runtime Verification | Check dependency installation | `Test-Path node_modules` | NOT RUN | Dependencies not yet installed in root or frontend in this workspace. |
