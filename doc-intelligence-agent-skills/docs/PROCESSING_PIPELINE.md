# DocxCheck — End-to-End Document Processing Pipeline & Large Corpus Architecture

**Target Throughput:** Collections up to 100+ documents per project (10,000+ pages)  
**Status:** APPROVED ARCHITECTURAL SPECIFICATION  
**Author:** Principal Software Architect & Staff Backend Engineer  

---

## 1. Pipeline Overview & Processing Invariants

Processing multi-page, sensitive documents across complex comparison modes requires an asynchronous, fault-tolerant processing pipeline.

### Core Engineering Invariants:
1. **Never Load Whole Corpora into Memory or LLM Prompts:** Processing is strictly streaming, section-aware, and chunked. LLMs are never fed raw multi-megabyte PDFs.
2. **Deterministic Evidence Before Generative Reasoning:** Every similarity claim must be supported by reproducible lexical and semantic passage alignments with exact character/token offsets.
3. **Bounded Algorithmic Complexity:** Direct all-pairs $O(N^2)$ LLM inference on 100 documents requires $\approx 4,950$ LLM calls, costing hundreds of dollars and tens of minutes. The pipeline applies Locality Sensitive Hashing (MinHash/LSH) and pgvector cosine distance filtering to prune candidate pairs to $O(K)$, ensuring near-linear execution time.
4. **Idempotence & Checkpointed Resumption:** Every pipeline stage is idempotent. If a worker crashes on stage 7, the retry resumes from the last persisted stage checkpoint without re-running stages 1–6.

---

## 2. The 14-Stage Processing Pipeline Flow

```mermaid
flowchart TD
    S1["1. Direct Upload"] -->|Pre-signed PUT| S2["2. Magic Signature Validation"]
    S2 --> S3["3. Quarantine Isolation"]
    S3 --> S4["4. Sandboxed Text & Layout Extraction"]
    S4 --> S5["5. OCR & Handwriting Recognition"]
    S5 --> S6["6. Chunk-Level Language Detection"]
    S6 --> S7["7. Unicode & Lexical Normalization"]
    S7 --> S8["8. Structure-Aware Semantic Chunking"]
    S8 --> S9["9. Dense Vector Embedding"]
    S9 --> S10["10. pgvector & Lexical MinHash Indexing"]
    S10 --> S11["11. Candidate Retrieval & Similarity Alignment"]
    S11 --> S12["12. AI Contextual Reasoning & Verification"]
    S12 --> S13["13. Evidence Packaging & Review Flagging"]
    S13 --> S14["14. Multi-Layer Report Generation & Export"]
```

---

## 3. Detailed Stage-by-Stage Architecture

### Stage 1: Upload Orchestration
- **Input:** Multipart file stream via authenticated pre-signed PUT URL.
- **Process:** Client uploads directly to the Quarantine bucket (`raw/{workspace_id}/{upload_session_id}/{random_uuid}.bin`). The API server acts only as an authorization and session issuer; binary data never touches API application memory.
- **Limits:** Max file size: 50 MB per file. Max files per upload batch: 10.

### Stage 2: Validation & Antivirus / Anti-Bomb Gate
- **Input:** Quarantined binary stream.
- **Checks:**
  1. **Magic Byte Signature Verification:** Validates true file signature regardless of client extension:
     - PDF: `%PDF-` (`0x25 0x50 0x44 0x46 0x2D`)
     - DOCX / XLSX: `PK\x03\x04` (`0x50 0x4B 0x03 0x04`)
     - TXT: Valid UTF-8 / UTF-16 byte sequences with no control characters.
  2. **Archive Expansion Ratio:** Decompression bomb protection (rejects archives or DOCX files with decompression ratios exceeding 20:1).
  3. **Malware / Antivirus Scanning:** ClamAV / VirusTotal hook integration where configured.
- **Failure:** Rejects invalid files with HTTP 415 (`UNSUPPORTED_MEDIA_TYPE`) and logs an audit event.

### Stage 3: Quarantine Isolation & Provenance Sealing
- **Process:** File is verified, stamped with server-calculated SHA-256 hash, and moved to the immutable Artifacts bucket:
  `artifacts/{workspace_id}/{document_id}/v{version_number}/original/{sha256}.bin`
- **Output:** Emits `document_versions` record and creates an asynchronous `document_ingest` job via the Transactional Outbox.

### Stage 4: Sandboxed Text & Layout Extraction
- **Environment:** Isolated worker container with restricted network egress, 512 MB memory limit, and 60-second execution timeout.
- **Engines:**
  - PDF: Native text stream parsing with bounding-box extraction.
  - DOCX: XML parsing extracting headings, paragraphs, tables, and footnotes.
  - XLSX: Structured cell parsing with formula neutralization.
- **Output:** Writes records to `extracted_pages` containing raw text, normalized text, page numbers, and structural layout blocks.

### Stage 5: OCR & Handwriting Recognition
- **Routing Decision:**
  - If a page has selectable text layer $\ge 90\%$ confidence $\rightarrow$ Bypass OCR.
  - If page is an image or scanned document $\rightarrow$ Route to OCR adapter.
  - If handwritten text is flagged by layout analysis $\rightarrow$ Route to evaluated handwriting engine.
- **Confidence Tracking:** OCR confidence (0–100%) recorded per block. If confidence $< 70\%$, the page is marked with `needs_review` and flagged for human side-by-side snippet verification.
- **Provenance:** Raw OCR text is preserved; user corrections are saved as new `document_revisions` without mutating the raw extraction.

### Stage 6: Language Detection & Script Analysis
- **Scope:** Evaluated per page and per chunk (because legal, academic, and clinical dossiers are frequently multilingual).
- **Process:** Fast text language classification (ISO 639-1) stored with chunk metadata. Script detection (Latin, Cyrillic, Kanji, Arabic) ensures appropriate tokenizers and embeddings are selected.

### Stage 7: Unicode & Lexical Normalization
- **Dual Representation Invariant:**
  - **Display Text:** Retains original casing, punctuation, footnotes, and whitespace for UI presentation and evidence inspection.
  - **Normalized Matching Text:** Unicode NFKC normalized, lowercased, hyphenation stripped, ligature expanded (`ﬁ` $\rightarrow$ `fi`), and whitespace collapsed for matching.
  - Offsets are tracked to map matching normalized spans back to exact character indices in the display text.

### Stage 8: Structure-Aware Semantic Chunking
- **Chunking Strategy:** Never chunk blindly by arbitrary character count.
- **Rules:**
  - Paragraph- and section-aware chunking (respecting headings and natural document breaks).
  - Target chunk size: 400–600 tokens ($\approx 1,500$ characters).
  - Overlap: 50 tokens (to preserve boundary context).
  - Every chunk retains: `page_number`, `start_char_offset`, `end_char_offset`, and structural path (`Chapter 3 > Section 4.2`).

### Stage 9: Dense Vector Embedding
- **Input:** Chunk text.
- **Provider:** Embedding Adapter (`text-embedding-004`, 768 dimensions).
- **Batching:** Generated in batches of 32 chunks with exponential backoff on provider rate limits.
- **Persistence:** Stored in the `embeddings` table with foreign key to `document_chunks`.

### Stage 10: Indexing (Vector & Lexical Co-Location)
- **Vector Index:** PostgreSQL `HNSW` index (`vector_cosine_ops`) for sub-15ms approximate nearest neighbor retrieval.
- **Lexical Index:**
  - MinHash 128-integer signature generated per chunk using 5-word shingles.
  - PostgreSQL `tsvector` with GIN index for full-text keyword retrieval.

### Stage 11: Candidate Retrieval & Passage Alignment
- **Complexity Pruning for Large Projects (Up to 100 documents):**
  - **Step A (Exact Match):** Cryptographic SHA-256 chunk matching identifies identical paragraphs instantly ($O(1)$).
  - **Step B (Lexical Candidates):** MinHash Jaccard similarity identifies near-exact candidates with shingle overlap $\ge 70\%$.
  - **Step C (Semantic Candidates):** pgvector cosine search retrieves top $K$ candidate chunks ($cosine \ge 0.82$).
- **Local Sequence Alignment:**
  - Selected candidate chunk pairs are aligned using the Hirschberg sequence alignment algorithm to determine exact matching character boundaries:
    `[target_start, target_end] <--> [source_start, source_end]`.

### Stage 12: AI Contextual Reasoning & Verification
- **Strict Limitation:** The LLM does *not* calculate similarity scores.
- **Tasks:**
  1. Inspect aligned matching passages to explain contextual nuance (e.g., distinguishing legitimate legal boilerplate or standard clinical criteria from copied proprietary analysis).
  2. Verify whether matching passages are preceded by valid bibliographic citations or enclosed in quotation marks.
  3. Suggest potential public web sources for unreferenced matches.
- **Prompt Isolation:** Passages are injected using strict XML boundary delimiters (`<passage_under_review>`) with system instructions forbidding prompt overrides.

### Stage 13: Evidence Packaging & Human Review Flagging
- **Classification:** Every match is persisted in `matching_passages` with its category:
  - `EXACT_OVERLAP`
  - `NEAR_EXACT`
  - `SEMANTIC_PARAPHRASE`
  - `CITATION_QUOTATION`
  - `OCR_UNCERTAIN`
- **Ethical Safeguard:** System automatically attaches the mandatory disclaimer:
  *"Similarity scores represent algorithmic text overlap; they do not constitute an automated plagiarism accusation or legal misconduct finding. Human review required."*

### Stage 14: Report Generation & Multi-Layer Export
- **Formats:** Multi-layer PDF dossier, Excel forensic matrix, and raw JSON evidence package.
- **Security in Export:**
  - Neutralizes spreadsheet formula injection in CSV/Excel (`=`, `+`, `-`, `@`).
  - Downloads use 5-minute pre-signed URLs verified against workspace export permissions.
- **Audit:** Records actor, target, timestamp, and hash in `audit_events`.
