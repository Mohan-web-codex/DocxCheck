# ADR-006: Algorithmic Similarity & Passage Alignment vs LLM Generation

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead  

---

## 1. Context & Problem Statement
The current prototype in `server.js` and `frontend/src/app/api/similarity/route.ts` asks Google Gemini to "Analyze the similarity between the reference and target" and return JSON containing `similarity_score`, `directMatchPct`, and `matched_words`.
This generative approach fails every criterion of forensic and professional document intelligence:
- Non-deterministic: The same two documents produce different similarity percentages across repeated runs.
- Hallucinated metrics: LLMs cannot accurately count words or calculate mathematical token overlaps across multi-page corpora.
- Context window collapse: Sending dozens of documents (up to 100 per project) into an LLM prompt exceeds token context windows and incurs massive API costs.
- Lack of passage evidence: Generative summaries cannot guarantee verifiable character start/end offsets against the original source documents.

---

## 2. Alternatives Considered

### Option A: Pure LLM Evaluation with Large Context Windows
- *Pros:* Trivial to implement (single API prompt).
- *Cons:* Extremely expensive ($10–$50 per comparison batch); non-reproducible; slow (30–90 seconds); prone to attention degradation ("lost in the middle"); completely unacceptable for legal, academic, or compliance scrutiny.

### Option B: Pure Exact Lexical Hashing
- *Pros:* Instantaneous; 100% deterministic; zero AI cost.
- *Cons:* Cannot detect paraphrasing, structural rearrangement, semantic equivalents, or cross-language overlaps.

### Option C: Hybrid Algorithmic Pipeline with Deterministic Evidence & Generative Synthesis (Chosen)
- *Pros:*
  - Combines deterministic mathematical guarantees with advanced semantic retrieval.
  - Multi-stage funnel scales efficiently to 100+ documents without quadratic LLM cost.
  - Verifiable evidence: Every match is tied to immutable document versions, page numbers, and exact character offsets.
  - Strict compliance with ethical guidelines: Similarity is reported as algorithmic overlap evidence, not an automated accusation of plagiarism.
- *Cons:* Requires engineering a multi-stage indexing and alignment worker pipeline.

---

## 3. Decision
Adopt a **Hybrid Multi-Stage Algorithmic Similarity & Passage Alignment Pipeline**.

### The 5-Stage Funnel:
1. **Extraction & Normalization:**
   - Text extracted with preserved bounding boxes and character offsets.
   - Unicode NFKC normalization, whitespace collapse, and lowercase normalization for matching, while retaining original text for display.
2. **Candidate Retrieval (Pruning $O(N^2)$ to $O(K)$):**
   - Exact whole-file and paragraph duplicate check via SHA-256.
   - Lexical candidate retrieval using MinHash / LSH (Locality Sensitive Hashing) with 5-gram word shingles.
   - Semantic candidate retrieval using dense vector embeddings in pgvector (cosine distance threshold $\ge 0.82$).
3. **Passage-Level Sequence Alignment:**
   - Dynamic programming local alignment (Smith-Waterman or Hirschberg algorithm) executed on candidate chunks to locate exact matching spans and character offset boundaries `[start_offset, end_offset]`.
4. **Classification & Categorization:**
   - Every matched passage is classified into an explainable category:
     - `EXACT_OVERLAP` (100% verbatim token match)
     - `NEAR_EXACT` (Lexical shingle overlap $\ge 80\%$)
     - `SEMANTIC_PARAPHRASE` (Embedding similarity $\ge 0.85$ with lexical overlap $< 50\%$)
     - `CITATION_QUOTATION` (Matching passage enclosed in quotes or immediately preceding a bibliographic citation)
     - `OCR_UNCERTAIN` (Matching passage contains tokens with OCR confidence $< 70\%$)
5. **AI Synthesis (Optional & Bounded):**
   - The LLM is invoked *only* to generate qualitative explanations of identified aligned passages or suggest likely external web sources, receiving only the bounded matched spans—never the entire document corpus.

---

## 4. Security & Compliance Impact
- Results are 100% reproducible and auditable in legal or scientific disputes.
- System outputs a clear forensic disclaimer: "Similarity scores represent algorithmic text and semantic overlap; they do not constitute an automated verdict of plagiarism or misconduct."

---

## 5. Cost & Computational Complexity
- Reduces computation from $O(N^2 \times \text{LLM tokens})$ to $O(N \log N)$ vector/lexical search + bounded $O(K)$ alignment.
- Decreases LLM token expenditure by over 90% compared to brute-force prompts.

---

## 6. Rollback Strategy
Algorithms are versioned via the `algorithm_version` column in `comparison_runs` (e.g. `lexical_v1_minhash`, `embed_v1_text_embedding_004`). If an algorithm revision requires tuning, previous comparison runs remain immutable, and runs can be re-executed under previous algorithm versions.

---

## 7. Validation Plan
- Benchmark suite using a labeled corpus containing known exact duplicates, paraphrased legal clauses, scrambled paragraphs, and unrelated controls.
- Verify that identical inputs generate identical similarity scores and offset spans across 100 consecutive runs.
