# ADR-017: Phase 2 Document Intelligence & Similarity Architecture

## Status
**ACCEPTED** (Authoritative Architectural Decision — Documentation-Only)

## Date
2026-11-28

## Context
DocxCheck requires a production-grade document intelligence system capable of:
1. Handling scanned, skewed, and image-based PDFs alongside digital documents.
2. Recognizing handwritten evaluated scripts, marginalia, and signatures.
3. Performing forensic similarity comparisons (1:1, 1:N, N:1, M:N) across large corpora (up to 100 documents per project initially) without $O(N^2)$ latency bottlenecks.
4. Generating grounded AI summaries, translations, and conversational Q&A with verifiable, passage-level citations.

## Decision
1. **Multi-Stage Staged Similarity Pipeline:**
   - Eliminate naive all-pairs comparisons.
   - Enforce a 5-stage cascade:
     1. Exact hash matching (`SHA-256`) for verbatim duplicate detection.
     2. Lexical MinHash / LSH (128 permutations, 3-gram character shingles) for candidate pair filtering ($J > 0.40$).
     3. Dense vector semantic retrieval using `pgvector` HNSW indexes and cosine distance.
     4. Myers / Smith-Waterman sequence alignment for character-level diff generation.
     5. Match classification into `exact_verbatim`, `paraphrase`, `structural`, and `cross_lingual`.
2. **Deterministic Evidence vs. Generative Explanation:**
   - Algorithmic matches constitute the ground truth of similarity.
   - Large Language Models are restricted to synthesizing explanations, drafting translations, and answering conversational queries based on retrieved evidence.
3. **OCR & Handwriting Abstraction:**
   - Direct digital extraction (`pdf-parse`, `adm-zip`) is prioritized.
   - If selectable text is $< 90\%$, pages are rasterized at 300 DPI, preprocessed (deskewing, binarization), and routed to printed OCR (Tesseract / Cloud Vision) or handwriting engines (TrOCR / Cloud Vision Document Text).
   - Per-word bounding boxes and confidence scores are persisted in `extracted_pages`. Low confidence ($< 0.70$) triggers human review flags.
4. **Grounded RAG Chatbot with Citation Provenance:**
   - Multi-document chat retrieves top-$k$ chunks from PostgreSQL `document_chunks` scoped strictly to `workspace_id`.
   - Prompts enforce strict closed-book answering from `<document_content>` tags.
   - Citations return `{ documentVersionId, pageNumber, startOffset, endOffset }` linking directly to clickable UI bounding boxes.
5. **Database Extensions:**
   - Authorize PostgreSQL `pgvector` extension for storing 768-dimensional embeddings alongside chunk metadata.
   - Establish `document_chunks`, `comparison_runs`, `matching_passages`, `chat_sessions`, and `chat_messages` tables.

## Consequences
- **Positive:** Zero quadratic latency explosion during large corpus comparisons.
- **Positive:** Unambiguous mathematical proof of similarity with visual character diffs.
- **Positive:** Robust defense against LLM hallucination and indirect prompt injection.
- **Negative:** Requires background worker scaling and PostgreSQL `pgvector` extension availability in the target production environment.
