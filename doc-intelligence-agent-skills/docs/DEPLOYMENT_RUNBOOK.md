# DocxCheck — Production Deployment Runbook

**Target Environments:**
- **Web & API:** Vercel (Next.js 14 App Router + Route Handlers)
- **Database, Auth & Storage:** Supabase (PostgreSQL 16 + pgvector, Supabase Auth, Private Storage)
- **Background Worker:** Standalone Persistent Container / Node Process (Railway / Render / AWS ECS)

---

## 1. Architecture Topology

```mermaid
flowchart TD
    Client["Browser Client"] -->|HTTPS / WSS| VercelEdge["Vercel Edge Network / WAF"]
    VercelEdge --> NextApp["Next.js 14 App & Route Handlers (/api/v1/*)"]
    NextApp -->|Short-Lived Queries / Outbox| SupabaseDB[("Supabase PostgreSQL 16 + pgvector")]
    NextApp -->|Signed Upload Request| SupabaseStorage[("Private Supabase Storage")]
    Client -->|Direct Upload to Quarantine| SupabaseStorage

    SupabaseDB -->|Transactional Skip-Locked Queue| WorkerDaemon["Standalone Persistent Worker (worker/index.js)"]
    WorkerDaemon -->|Inspect & Extract| SupabaseStorage
    WorkerDaemon -->|Write Chunks & Embeddings| SupabaseDB
```

---

## 2. Step-by-Step Deployment Procedure

### Step 1: Supabase Infrastructure Provisioning
1. Create a new Supabase project in the target cloud region.
2. In **Authentication > Settings**:
   - Enable **Anonymous Sign-Ins**.
   - Enable **Email Magic Link** and/or **Google OAuth**.
3. In **Storage > Buckets**:
   - Create private bucket: `quarantine-private` (Public access: OFF).
   - Create private bucket: `documents-private` (Public access: OFF).
   - Create private bucket: `artifacts-private` (Public access: OFF).
4. Run version-controlled SQL migrations in sequence:
   ```bash
   supabase db push
   # or execute via psql:
   psql "$DATABASE_URL" -f migrations/001_initial_hybrid_schema.sql
   psql "$DATABASE_URL" -f migrations/002_rls_policies.sql
   psql "$DATABASE_URL" -f migrations/003_quota_and_queue_functions.sql
   ```

### Step 2: Vercel Deployment (Frontend & API)
1. Link GitHub repository to Vercel.
2. Configure Root Directory: `frontend` (or project root with Next.js build output).
3. Set environment variables in Vercel Dashboard (Production & Preview):
   - `DATABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `JWT_SECRET`
   - `TURNSTILE_SECRET_KEY`
   - `ANTI_ABUSE_HMAC_SECRET`
   - `GEMINI_API_KEY`
4. Deploy and verify `/healthz` and `/api/v1/quotas`.

### Step 3: Standalone Background Worker Deployment
1. Deploy `worker/index.js` as a long-lived persistent service (e.g. on Railway, Render, or Docker container).
2. Configure Dockerfile / runtime:
   ```dockerfile
   FROM node:20-alpine
   WORKDIR /app
   COPY package*.json ./
   RUN npm ci --omit=dev
   COPY src/ ./src/
   COPY worker/ ./worker/
   CMD ["node", "worker/index.js"]
   ```
3. Inject `DATABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and `JWT_SECRET`.
4. Scale worker replicas horizontally based on unleased job count in `processing_jobs`.

---

## 3. Health & Readiness Monitoring

- **API Liveness Probe:** `GET /healthz` -> Returns 200 `{ status: "ok" }`.
- **Database Readiness Probe:** `GET /readyz` -> Verifies active PostgreSQL connection pool.
- **Worker Telemetry:** Worker logs heartbeat every 30 seconds to `processing_jobs.last_heartbeat_at`. Alert if `leased_until < now()` for $> 2$ consecutive minutes.
