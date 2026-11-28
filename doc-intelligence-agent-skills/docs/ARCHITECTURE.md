# DocxCheck — System Architecture Specification

**Status:** APPROVED ARCHITECTURAL BASELINE  
**Version:** 2.0.0  
**Target Environment:** Production SaaS Document Intelligence Workspace  
**Author:** Principal Software Architect & Staff Backend Engineer  

---

## 1. Executive Architectural Overview

DocxCheck is engineered as a high-throughput, multi-tenant document intelligence workspace capable of ingesting, analyzing, comparing, translating, and querying large collections of sensitive documents (up to 100 documents per project initially, scaling to thousands).

The architecture adheres strictly to six core tenets:
1. **Separation of API Orchestration from Heavy Processing:** HTTP request handlers must never perform CPU/GPU-intensive parsing, OCR, or embedding calculations. All expensive operations run asynchronously in isolated workers.
2. **Deterministic Evidence vs. Generative Explanation:** Algorithmic similarity (exact hashing, lexical MinHash/LSH, dense embedding cosine distance, and character-level alignment) provides immutable proof. Generative AI (LLMs) is restricted to semantic synthesis, citation validation, translation drafting, and question answering.
3. **Immutable Source of Truth:** Uploaded original files and their cryptographic SHA-256 signatures are write-once, immutable artifacts. OCR corrections, derived text, translations, summaries, and annotations are stored as explicitly versioned downstream entities.
4. **Tenant Isolation at Every Layer:** Multi-tenant boundaries (`workspace_id`) are enforced across all database queries, object storage paths, cache keys, worker queues, and export permissions.
5. **Provider-Agnostic Adapters:** External services (LLM, embeddings, OCR, translation, object storage) are abstracted behind strict interfaces with configurable fallbacks, timeouts, and cost controls.
6. **Unified API Boundary:** A single authoritative modular monolith API handles all client traffic; legacy and fragmented Edge API handlers are consolidated into standard versioned `/api/v1` contracts.

---

## 2. System Architecture Diagram

```mermaid
flowchart TD
    subgraph ClientLayer ["Client & Edge Layer"]
        UI["Web Workspace UI (Next.js 14)"]
        Figma["Future Figma-Approved UI"]
    end

    subgraph IngressLayer ["API & Ingress Boundary"]
        LB["TLS 1.3 Reverse Proxy / Cloudflare"]
        API["DocxCheck Modular Monolith API (Node.js / Express 5)"]
        AuthM["Auth & Tenant Guard (JWT / RBAC / Workspace Scope)"]
        ValM["Request Validator & Rate Limiter (Zod / Redis)"]
    end

    subgraph DataPlane ["Persistence & Storage Plane"]
        PG[("PostgreSQL 16 + pgvector (System of Record)")]
        RedisQueue[("Redis 7 (BullMQ Job Queues & Distributed Locks)")]
        ObjStore[("Private S3-Compatible Object Storage")]
        Quarantine["Quarantine Bucket (Write-Once / Sealed)"]
        Artifacts["Artifacts Bucket (Versioned Derived Data)"]
    end

    subgraph WorkerPlane ["Isolated Background Processing Plane"]
        WorkerPool["Durable Background Workers (BullMQ Worker Cluster)"]
        Sandbox["Sandboxed Extraction & OCR Container"]
        VectorEngine["Chunking, Embedding & MinHash Engine"]
        SimEngine["Forensic Comparison & Alignment Engine"]
    end

    subgraph ProviderAdapters ["External Provider Adapters (Plug-and-Play)"]
        OCRAdapter["OCR Adapter (Tesseract / Cloud Vision / Textract)"]
        EmbedAdapter["Embedding Adapter (text-embedding-004 / OpenSource)"]
        LLMAdapter["LLM Adapter (Google Gemini 1.5/2.5 / Groq / Self-Hosted)"]
        TransAdapter["Translation Adapter (Cloud Translation / DeepL)"]
    end

    %% Client Traffic
    UI -->|HTTPS / WSS| LB
    Figma -.->|Future Integration| LB
    LB --> ValM
    ValM --> AuthM
    AuthM --> API

    %% API Direct Interactions
    API -->|Metadata / Relations / Outbox| PG
    API -->|Signed Upload URL Request| ObjStore
    API -->|Enqueue Jobs Transactionally| RedisQueue
    API -->|Direct Cache / Session| RedisQueue

    %% Worker Processing
    RedisQueue -->|Pull Jobs with Backoff| WorkerPool
    WorkerPool --> Sandbox
    Sandbox -->|Fetch Quarantined Bytes| Quarantine
    Sandbox --> OCRAdapter
    Sandbox --> VectorEngine
    VectorEngine --> EmbedAdapter
    VectorEngine -->|Persist Chunks & Embeddings| PG
    VectorEngine --> SimEngine
    SimEngine -->|Persist Passage Matches| PG
    SimEngine --> LLMAdapter
    SimEngine -->|Store Derived Outputs| Artifacts
    WorkerPool --> TransAdapter

    ObjStore --- Quarantine
    ObjStore --- Artifacts
```

---

## 3. Module Boundaries & Responsibilities

The system is organized into decoupled domain modules within the modular monolith:

| Module | Core Responsibility | Persistence Entities | Upstream Dependencies | Downstream Dependencies |
|---|---|---|---|---|
| **Identity & Access (IAM)** | User authentication (OTP/SMS/SSO), session issuance, workspace membership, RBAC. | `users`, `workspaces`, `workspace_members`, `roles` | Client | All modules |
| **Document Ingestion** | Upload session orchestration, pre-signed upload URLs, signature validation, quarantine enforcement. | `upload_sessions`, `documents`, `document_versions` | IAM, Client | Object Storage, Job Queue |
| **Parsing & OCR Engine** | PDF/DOCX/TXT/XLSX text extraction, layout detection, OCR fallback, handwriting script routing. | `extracted_pages`, `document_chunks` | Job Queue, Object Storage | OCR Adapter |
| **Vector & Indexing** | Semantic chunking, dense vector embedding generation, MinHash fingerprinting, lexical indexing. | `document_chunks`, `embeddings` | Parsing Engine | Embedding Adapter, pgvector |
| **Forensic Comparison** | Multi-mode (1:1, 1:N, M:N) similarity analysis, candidate retrieval, passage alignment, citation verification. | `comparisons`, `comparison_runs`, `matching_passages` | Job Queue | Vector Engine, LLM Adapter |
| **AI Synthesis & Intelligence** | Multi-document summarization, contextual chat with citations, glossary-locked translation, spreadsheet analytics. | `chat_sessions`, `chat_messages`, `translation_jobs`, `spreadsheet_analyses` | Vector Engine, LLM Adapter | Object Storage, IAM |
| **Audit & Governance** | Cryptographic hash tracking, immutable action logging, export permissions, retention and legal-hold lifecycle. | `audit_events`, `exports`, `retention_policies` | All modules | Object Storage, IAM |

---

## 4. API Ownership Strategy

### Resolution of Repository Split-Brain
The repository currently contains competing Express (`server.js`) and Next.js (`frontend/src/app/api/*`) routes. Per **ADR-001**:
1. **The Node.js / Express backend is designated as the sole authoritative API boundary.**
2. All endpoints are unified under `/api/v1` with consistent schema validation and error envelopes.
3. The Next.js Edge route handlers (`/api/chat`, `/api/similarity`, `/api/summarize-translate`) will be deprecated and replaced with proxy clients pointing to the authoritative `/api/v1` backend.
4. Next.js functions strictly as an interactive frontend application and rendering client.

---

## 5. Storage Strategy & Data Lifecycle

### A. Dual-Bucket Architecture
Object storage is strictly partitioned into two private buckets with distinct IAM and retention policies:
1. **Quarantine Bucket (`docxcheck-quarantine-private`):**
   - Write-once, read-by-worker-only.
   - Files uploaded via short-lived (15-minute) pre-signed URLs directly from client.
   - Key format: `raw/{workspace_id}/{upload_session_id}/{random_uuid}.bin`
   - Access is restricted exclusively to the Ingestion Validator worker.
2. **Artifacts Bucket (`docxcheck-artifacts-private`):**
   - Stores validated originals, extracted page images, OCR bounding box JSON, generated translations, exported PDF/Excel dossiers.
   - Key format: `artifacts/{workspace_id}/{document_id}/v{version_number}/{artifact_type}/{random_uuid}.ext`
   - Downloads occur strictly via short-lived (5-minute) authenticated pre-signed GET URLs generated upon authorization verification.

### B. Immutability & Retention Invariant
- Original document byte streams are never modified or overwritten under any circumstances.
- If a document is updated, a new `document_versions` record is created pointing to a distinct storage key.
- Deletions trigger an audit event and move records to a `tombstoned` state, verifying active legal holds before purging object storage keys.

---

## 6. Worker & Queue Architecture

### Durable Asynchronous Execution
- Built on **Redis 7** and **BullMQ** using the **Transactional Outbox Pattern**:
  1. API request writes the domain entity (e.g. `processing_jobs`) and an outbox event to PostgreSQL within a single ACID transaction.
  2. An outbox publisher pushes the job to the appropriate BullMQ queue.
  3. Workers pull jobs with bounded concurrency and distributed locking.
- **Queue Partitioning:**
  - `queue:high-priority-interactive`: Chat synthesis, short translation snippets (<5s SLA).
  - `queue:document-ingestion`: File validation, PDF parsing, chunking.
  - `queue:ocr-heavy`: CPU/GPU OCR, image processing, handwriting script analysis.
  - `queue:forensic-comparison`: M:N similarity matrix computation, candidate retrieval, alignment.
  - `queue:batch-export`: Multi-layered PDF and Excel report compilation.
- **Resilience Controls:**
  - Exponential backoff with jitter on transient provider failures (`429`, `503`).
  - Strict retry cap (maximum 3 attempts).
  - Permanent validation failures fail immediately without retry and enter `failed` state with user-actionable error codes.
  - Cooperative job cancellation supported via Redis cancellation tokens.

---

## 7. AI Provider Architecture & Fallback Strategy

AI capabilities are decoupled from vendor SDKs via the `AIProviderAdapter` interface:
```typescript
interface AIProviderAdapter {
  generateText(prompt: TextPrompt, options: InferenceOptions): Promise<TextResult>;
  streamText(prompt: TextPrompt, options: InferenceOptions): AsyncIterable<string>;
  generateEmbeddings(texts: string[]): Promise<number[][]>;
  extractVision(image: Buffer, prompt: string): Promise<VisionResult>;
}
```
- **Primary Cloud Provider:** Google Gemini API (`gemini-1.5-flash` for high-throughput extraction/similarity, `gemini-1.5-pro` for complex legal reasoning and multi-document chat).
- **Secondary Fast Fallback:** Groq SDK (`llama-3.3-70b-versatile`) for low-latency summarization and chat when Google Cloud experiences throttling or outages.
- **Local / Self-Hosted Option:** Compatible with Ollama or vLLM running open-source models (e.g., Qwen2.5, Mistral) for air-gapped or strict data-residency deployments.
- **Cost & Quota Governance:** Token usage and estimated cost are calculated per job attempt and recorded in `job_attempts` for workspace accounting.

---

## 8. Database Strategy (PostgreSQL + pgvector)

Per **ADR-002**, DocxCheck adopts **PostgreSQL 16** with the **pgvector** extension as the authoritative system of record:
- Replaces MongoDB's loose document model with relational schema integrity, foreign keys, transaction boundaries, and row-level security (RLS).
- Eliminates the need for a separate external vector database (such as Pinecone or Milvus) by housing dense 768/1536-dimensional embeddings alongside chunk metadata in `document_chunks`.
- Full-text search and lexical candidate retrieval are executed natively using PostgreSQL `tsvector` and `pg_trgm` GIN indexes.

---

## 9. Security Boundaries & Threat Mitigations

```mermaid
flowchart LR
    UntrustedClient["Untrusted Client Browser"] -->|TLS 1.3 + CORS Strict| Edge["Ingress API Gateway"]
    Edge -->|Sanitized Metadata| AuthGate["Tenant Isolation Gate"]
    AuthGate -->|Scoped Query / RLS| DB[(PostgreSQL)]
    Edge -->|Pre-signed PUT URL| S3Quarantine["Quarantine Storage"]
    S3Quarantine -->|Read-Only Stream| SandboxedWorker["Isolated Parser Worker (No Outbound Net)"]
    SandboxedWorker -->|Normalized Chunks| DB
```

1. **Malicious File Ingestion:** Uploaded files are quarantined. Parsers execute with restricted filesystem privileges, memory limits (512 MB per job), and timeout limits (60 seconds per page). PDF JavaScript, macros, and embedded external links are stripped.
2. **SSRF & Outbound Network Hardening:** Parsing containers operate without external internet egress; calls to external AI APIs are made exclusively by orchestrator worker tasks.
3. **Indirect Prompt Injection:** Document text is treated strictly as untrusted data. Prompts encapsulate document passages within explicit XML delimiters (`<document_content>...</document_content>`) accompanied by strict system instructions forbidding tool execution or prompt overrides from document text.
4. **Formula Injection (CSV/Excel):** All generated spreadsheets neutralize formula execution characters (`=`, `+`, `-`, `@`, `\t`, `\r`) by prepending a single quote `'`.

---

## 10. Deployment Topology

The recommended production deployment follows an independently scalable containerized topology:
- **Web App:** Next.js deployed on container cluster (ECS/Cloud Run/Kubernetes) or Vercel.
- **API Monolith:** Express 5 stateless Node.js containers horizontally scaled behind a cloud load balancer.
- **Workers:** Node.js / Python worker containers autoscaled based on BullMQ queue depth.
- **Persistence:** Managed PostgreSQL (AWS RDS / GCP Cloud SQL) + Managed Redis (AWS ElastiCache / GCP Memorystore).
- **Storage:** S3 or GCS with bucket encryption, versioning, and lifecycle transition rules.
