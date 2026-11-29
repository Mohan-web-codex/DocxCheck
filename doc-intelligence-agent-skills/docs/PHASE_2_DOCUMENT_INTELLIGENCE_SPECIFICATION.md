# DocxCheck — Phase 2 Document Intelligence Architecture Specification

**Status:** APPROVED ARCHITECTURAL SPECIFICATION (DOCUMENTATION-ONLY)
**Milestone:** Phase 2 (Document Intelligence, OCR, Similarity, Multilingual & Grounded Chat)
**Classification:** Production Engineering Blueprint
**Author:** Principal Software Architect, Staff Backend Engineer & Application Security Engineer

---

## 1. Executive Summary & Core Invariants

Phase 2 expands DocxCheck from the verified Phase 1 ingestion, quarantine, and extraction foundation into a full-scale forensic document intelligence engine.

### Core Architectural Invariants:
1. **Deterministic Evidence vs. Generative Explanation:** Algorithmic similarity (exact SHA-256 / rolling rabin-karp hashing, lexical MinHash/LSH, dense embedding cosine distance, and character-level alignment) provides immutable mathematical proof. Generative AI (LLMs) is restricted strictly to semantic synthesis, citation validation, translation drafting, and question answering.
2. **Strict Traceability & Citations:** Every AI-generated statement, summary point, translation, or comparison match must carry a cryptographic pointer to its source document, version, page, and character/byte offset range (`{ documentVersionId, pageNumber, startOffset, endOffset }`).
3. **Tenant & Workspace Boundary:** Vector indexes, OCR jobs, cached embeddings, and comparison runs are hard-partitioned by `workspace_id`. Cross-workspace candidate retrieval is strictly impossible at the query and storage layer.
4. **Asynchronous Worker Execution:** Heavy computations (OCR rendering, vector embedding generation, M:N comparison matrix calculation) are executed strictly in durable background workers via PostgreSQL transactional leasing (`SKIP LOCKED`); no HTTP request thread ever performs CPU-intensive OCR or matrix operations.

---

## 2. OCR & Handwriting Recognition Pipeline

Scanned documents, photographed contracts, and image-based PDFs require multi-stage processing before text can enter the similarity or indexing pipeline.

```mermaid
flowchart TD
    Doc["Uploaded Document Version (PDF / Image)"] --> Detect{"Selectable Text Check"}
    Detect -->|Selectable Text >= 90%| DigitalText["Direct Digital Text Parser (pdf-parse / adm-zip)"]
    Detect -->|Scanned / Mixed (< 90%)| PageRaster["Page Rasterizer (Render to PNG @ 300 DPI)"]

    PageRaster --> Preprocess["Image Preprocessor (Deskew, Binarize, Contrast Normalization)"]
    Preprocess --> ScriptDetect{"Script & Handwriting Classifier"}

    ScriptDetect -->|Printed Text| PrintedOCR["High-Throughput OCR (Tesseract / Cloud Vision OCR)"]
    ScriptDetect -->|Handwriting Detected| HWEngine["Handwriting Recognition Engine (Cloud Vision / TrOCR)"]

    PrintedOCR --> Merge["Layout & Bounding Box Assembler"]
    HWEngine --> Merge
    DigitalText --> LayoutAlign["Layout Alignment Engine"]
    Merge --> LayoutAlign

    LayoutAlign --> PageRecords["Save to extracted_pages (with Bounding Boxes & Confidence)"]
    LayoutAlign --> Chunking["Semantic Passage Chunking"]
```

### 2.1 OCR Ingestion Workflow
1. **Digital vs. Scanned Page Classification:**
   - During initial ingestion, the worker inspects each page's text stream.
   - If selectable text contains fewer than 50 characters or has a glyph-to-area ratio indicating rasterized scans, the page is flagged as `needs_ocr`.
2. **Page Rasterization & Preprocessing:**
   - Scanned pages are rendered to 300 DPI PNG buffers in memory.
   - Preprocessing includes deskewing ($\pm 15^\circ$), Otsu binarization, and adaptive contrast enhancement to remove background noise and paper texture.
3. **Printed vs. Handwriting Routing:**
   - A convolutional classifier assesses stroke variance and cursive connectivity.
   - Pages or regions containing evaluated handwritten scripts, signatures, or marginalia are tagged `has_handwriting: true` and routed to handwriting-specialized model endpoints (e.g. Google Cloud Vision Document Text Detection or fine-tuned TrOCR).
4. **Bounding Box & Confidence Preservation:**
   - OCR output is stored in `extracted_pages` accompanied by normalized bounding boxes (`[x_min, y_min, x_max, y_max]` relative to page dimensions) and per-token confidence scores ($0.0 - 1.0$).
   - Text with confidence $< 0.70$ is tagged `low_confidence: true` to enable human-in-the-loop review in the workspace UI without discarding raw machine output.

---

## 3. Forensic Similarity & Comparison Engine

DocxCheck supports four distinct comparison modes:
- **1:1 Comparison:** Single target document against single reference document.
- **1:N Comparison:** Single target document against a collection of reference documents (up to 100 documents).
- **N:1 Comparison:** Collection of target documents against a single authoritative baseline document.
- **M:N Comparison:** Full cross-comparison matrix across an entire workspace corpus.

```mermaid
flowchart LR
    TargetDoc["Target Document Chunks"] --> ExactMatch["Stage 1: Exact Hash Matching (SHA-256)"]
    Corpus["Workspace Document Corpus"] --> ExactMatch

    ExactMatch --> LexicalMatch["Stage 2: Lexical Near-Match (MinHash / LSH / n-grams)"]
    LexicalMatch --> VectorMatch["Stage 3: Dense Semantic Retrieval (pgvector Cosine Sim)"]

    VectorMatch --> Alignment["Stage 4: Passage Alignment & Overlap Calculation"]
    Alignment --> EvidenceGen["Stage 5: Forensic Evidence Card Generation"]
    EvidenceGen --> Persist["Persist to matching_passages & comparison_runs"]
```

### 3.1 Multi-Stage Hybrid Comparison Architecture
To scale to multi-document collections without naive $O(N^2)$ quadratic explosion, comparisons use a staged cascade:

1. **Stage 1 — Exact Duplicate Detection:**
   - Cryptographic SHA-256 hash matching on full documents and normalized paragraphs.
   - Instantly detects verbatim copy-paste with zero LLM or embedding overhead.
2. **Stage 2 — Lexical Near-Duplicate Detection (MinHash / Shingling):**
   - 3-gram character shingles hashed into 128 MinHash permutations.
   - Locality Sensitive Hashing (LSH) bins identify candidate passage pairs sharing Jaccard similarity $> 0.40$.
3. **Stage 3 — Dense Semantic Retrieval (`pgvector`):**
   - Chunks are embedded into 768-dimensional dense vectors using `text-embedding-004` (or local `nomic-embed-text`).
   - Query vectors find nearest neighbors via PostgreSQL `pgvector` HNSW indexes:
     ```sql
     SELECT id, document_version_id, page_number, content,
            1 - (embedding <=> $query_embedding) AS cosine_similarity
     FROM document_chunks
     WHERE workspace_id = $workspace_id
       AND 1 - (embedding <=> $query_embedding) > $threshold
     ORDER BY embedding <=> $query_embedding
     LIMIT 20;
     ```
4. **Stage 4 — Sequence Alignment:**
   - Candidate pairs undergo Smith-Waterman or Myers character-level diff alignment to identify exact start/end match boundaries and highlight paraphrased insertions, deletions, and substitutions.
5. **Stage 5 — Match Classification:**
   Matches are categorized strictly into distinct forensic classes:
   - `exact_verbatim`: Identical character sequence ($\ge 99\%$ match).
   - `paraphrase`: High semantic cosine similarity ($\ge 0.85$) with structural word reordering.
   - `structural`: Similar outline, section headers, and statistical distribution.
   - `cross_lingual`: Semantic match translated across distinct languages.

---

## 4. Multilingual Translation & Summarization Pipeline

### 4.1 Document Translation Engine
1. **Glossary-Locked Translation:**
   - Terminology dictionaries (industry terms, proper nouns, legal entity names) are preserved verbatim without translation.
2. **Chunk-Level Context Awareness:**
   - Documents are translated in sliding windows with a 1-paragraph lookback to preserve grammatical tense and pronominal references across page breaks.
3. **Format Retention:**
   - Paragraph offsets, bullet hierarchies, bold/italic markers, and tabular columns are reconstructed in the target language version record.

### 4.2 Multi-Tier Document Summarization
DocxCheck provides structured summarization across configurable levels of detail:
- **Executive Digest (`short`):** High-level 3-paragraph summary covering objectives, methodology, and outcome ($\approx 500 - 800$ words).
- **Comprehensive Brief (`medium`):** Detailed analysis with key findings, data points, and risk assessment ($\approx 1200 - 1500$ words).
- **Exhaustive Sectional Breakdown (`long`):** Section-by-section analytical synthesis with extracted metrics ($\approx 2000+$ words).
- **Custom Word Count & Detail Slider:** User-defined word ceiling ($N$ words) and density level ($1 - 5$).

---

## 5. Grounded Document Chatbot with Provenance Citations

```mermaid
sequenceDiagram
    actor User as User / Workspace
    participant API as Chat API (/api/v1/chat/sessions)
    participant Vector as pgvector (document_chunks)
    participant Guard as Prompt Injection Guard
    participant LLM as Grounded LLM (Gemini 1.5 Pro)

    User->>API: Query: "What is the indemnification cap in clause 14?"
    API->>Vector: Search top-k chunks in workspace (cosine similarity)
    Vector-->>API: 5 Relevant Chunks with doc_id, page, offsets
    API->>Guard: Inspect & sanitize chunk text + system prompt
    Guard-->>API: Hardened prompt with <document_content> delimiters
    API->>LLM: Stream prompt with citation requirements
    LLM-->>API: SSE Stream with [Doc A, p. 14, §3] citation tags
    API-->>User: Plain text / SSE stream with interactive citation pills
```

### 5.1 Anti-Hallucination & Provenance Invariants
1. **Strict Closed-Book System Prompt:** The LLM is instructed to answer solely from supplied `<document_content>` blocks. If the answer is not present, it must output: `"The provided documents do not contain information regarding this question."`
2. **Interactive Citation Pills:** Inline citation markers (e.g. `[Doc 1, Page 4]`) are resolved into interactive client-side links that jump directly to the target page and highlight the exact character bounding box in the document viewer.
3. **Indirect Prompt Injection Shield:** Document chunks are wrapped in unforgeable boundary tokens with instructions forbidding the model from executing code, ignoring previous constraints, or altering system behavior.

---

## 6. Spreadsheet & Tabular Intelligence (XLSX / CSV)

1. **Formula-Safe Extraction:** All formulas are evaluated into static cached values; formula execution characters (`=`, `+`, `-`, `@`) are escaped to prevent client-side CSV formula injection.
2. **Tabular Schema Detection:** Detects column types (currency, dates, percentages, identifiers) and extracts statistical distributions (mean, median, variance, outliers).
3. **Cross-Spreadsheet Reconciliation:** Compares financial statements or datasets across versions to highlight altered numbers, added rows, and deleted columns.

---

## 7. PostgreSQL Schema Extensions for Phase 2

```sql
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Document Chunks & Vector Embeddings
CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    chunk_index INT NOT NULL,
    page_number INT NOT NULL,
    start_char_offset INT NOT NULL,
    end_char_offset INT NOT NULL,
    content TEXT NOT NULL,
    token_count INT NOT NULL,
    has_handwriting BOOLEAN DEFAULT FALSE,
    embedding vector(768),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chunks_workspace ON document_chunks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chunks_version ON document_chunks(document_version_id);
CREATE INDEX IF NOT EXISTS idx_chunks_vector ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- Comparison Runs
CREATE TABLE IF NOT EXISTS comparison_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    mode VARCHAR(32) NOT NULL, -- '1:1', '1:N', 'N:1', 'M:N'
    status VARCHAR(32) NOT NULL DEFAULT 'queued',
    overall_similarity_score NUMERIC(5, 2),
    config JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- Matching Passages Evidence
CREATE TABLE IF NOT EXISTS matching_passages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comparison_run_id UUID NOT NULL REFERENCES comparison_runs(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    target_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    source_version_id UUID NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    target_chunk_id UUID REFERENCES document_chunks(id),
    source_chunk_id UUID REFERENCES document_chunks(id),
    match_type VARCHAR(32) NOT NULL, -- 'exact_verbatim', 'paraphrase', 'structural', 'cross_lingual'
    similarity_score NUMERIC(5, 2) NOT NULL,
    target_snippet TEXT NOT NULL,
    source_snippet TEXT NOT NULL,
    target_page_number INT NOT NULL,
    source_page_number INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Chat Sessions & Messages
CREATE TABLE IF NOT EXISTS chat_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID NOT NULL,
    title VARCHAR(255) NOT NULL DEFAULT 'New Chat Session',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    role VARCHAR(32) NOT NULL, -- 'user', 'assistant', 'system'
    content TEXT NOT NULL,
    citations JSONB DEFAULT '[]'::jsonb, -- Array of { documentId, pageNumber, snippet }
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 8. Summary of Phase 2 Implementation Gates
Before any Phase 2 code is deployed or activated:
1. `pgvector` must be provisioned in the PostgreSQL target environment.
2. Embedding provider API keys (or local model endpoints) must be configured in environment secrets.
3. The multi-document comparison benchmark dataset must be established to validate false positive / false negative rates.
4. The frontend UI components for side-by-side passage diffs and interactive citation pills must be aligned with the approved Figma design system.
