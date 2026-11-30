/**
 * DocxCheck - Structure-Aware Document Chunking Service
 * Splits extracted document pages by headings and paragraphs, preserving table boundaries.
 * Targets 300-450 tokens per chunk with ~50-token overlap.
 * Supports PostgreSQL + pgvector persistence with in-memory fallback.
 */

const crypto = require('crypto');
const { getPool, isLiveDbEnabled, batchInsert, clampLimit } = require('../db/pool');
const { hashProjection } = require('./aiAdapter');

const CHUNK_SELECT_COLS = `
  id, workspace_id, document_id, version_id, document_version_id,
  page_number, section_heading, chunk_index, chunk_ordinal,
  content, raw_content, token_count, content_hash, embedding
`;

const TARGET_TOKEN_MIN = 300;
const TARGET_TOKEN_MAX = 450;
const OVERLAP_TOKENS = 50;
const CHARS_PER_TOKEN = 4;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ChunkingService {
  constructor() {
    this.memoryChunks = new Map(); // versionId -> chunk[]
  }

  estimateTokens(text) {
    if (!text) return 0;
    return Math.ceil(text.length / CHARS_PER_TOKEN);
  }

  isHeading(line) {
    if (!line || line.length > 200 || line.length < 2) return false;
    if (/^#{1,6}\s+/.test(line)) return true;
    if (/^(\d+\.)+\s+[A-Z]/.test(line)) return true;
    if (/^(chapter|section|part|appendix)\s+\d/i.test(line)) return true;
    if (line.length <= 80 && line === line.toUpperCase() && /[A-Z]{3,}/.test(line) && !line.includes('|')) return true;
    return false;
  }

  isTableLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return false;
    if (/^\|.*\|$/.test(trimmed)) return true;
    if ((trimmed.match(/\|/g) || []).length >= 2) return true;
    if ((trimmed.match(/\t/g) || []).length >= 2) return true;
    return false;
  }

  detectSections(text) {
    const lines = String(text || '').split('\n');
    const sections = [];
    let currentSection = { heading: null, lines: [] };

    for (const line of lines) {
      const trimmed = line.trim();
      if (this.isHeading(trimmed)) {
        if (currentSection.lines.length > 0 || currentSection.heading) {
          sections.push(currentSection);
        }
        currentSection = { heading: trimmed, lines: [] };
      } else {
        currentSection.lines.push(line);
      }
    }
    if (currentSection.lines.length > 0 || currentSection.heading) {
      sections.push(currentSection);
    }
    return sections;
  }

  /**
   * Parses a section into structural blocks: tables (atomic) and paragraphs.
   */
  extractStructuralBlocks(lines) {
    const blocks = [];
    let currentType = null;
    let currentLines = [];

    const flush = () => {
      if (currentLines.length === 0) return;
      const text = currentLines.join('\n').trim();
      if (text) blocks.push({ type: currentType, text });
      currentLines = [];
      currentType = null;
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        flush();
        continue;
      }
      const lineType = this.isTableLine(trimmed) ? 'table' : 'paragraph';
      if (currentType && currentType !== lineType) {
        flush();
      }
      currentType = lineType;
      currentLines.push(line);
    }
    flush();
    return blocks;
  }

  splitSentences(text) {
    const raw = String(text || '').split(/(?<=[.!?])\s+(?=[A-Z\d"'(\[])/);
    const sentences = [];
    for (const s of raw) {
      const trimmed = s.trim();
      if (trimmed.length > 0) sentences.push(trimmed);
    }
    return sentences.length > 0 ? sentences : (text.trim() ? [text.trim()] : []);
  }

  /**
   * Splits oversized prose paragraph respecting sentence boundaries and ~50-token overlap.
   */
  splitOversizedParagraph(text) {
    const sentences = this.splitSentences(text);
    const pieces = [];
    let currentSentences = [];
    let currentTokens = 0;

    for (const sentence of sentences) {
      const sTokens = this.estimateTokens(sentence);
      if (currentTokens + sTokens > TARGET_TOKEN_MAX && currentSentences.length > 0) {
        pieces.push(currentSentences.join(' ').trim());

        const overlap = [];
        let overlapTokens = 0;
        for (let i = currentSentences.length - 1; i >= 0 && overlapTokens < OVERLAP_TOKENS; i--) {
          overlap.unshift(currentSentences[i]);
          overlapTokens += this.estimateTokens(currentSentences[i]);
        }
        currentSentences = [...overlap, sentence];
        currentTokens = overlapTokens + sTokens;
      } else {
        currentSentences.push(sentence);
        currentTokens += sTokens;
      }
    }
    if (currentSentences.length > 0) {
      pieces.push(currentSentences.join(' ').trim());
    }
    return pieces;
  }

  /**
   * Combines structural blocks within a section into 300-450 token chunks while keeping
   * tables intact and preserving ~50-token prose overlap across chunk boundaries.
   */
  splitIntoChunks(sectionLines, sectionHeading = null) {
    const blocks = this.extractStructuralBlocks(Array.isArray(sectionLines) ? sectionLines : String(sectionLines || '').split('\n'));
    if (blocks.length === 0) return [];

    const chunks = [];
    let bufferParts = [];
    let bufferTokens = 0;
    let lastProseForOverlap = '';

    const flushBuffer = () => {
      if (bufferParts.length === 0) return;
      const content = bufferParts.join('\n\n').trim();
      if (content) {
        chunks.push({
          content,
          tokenCount: this.estimateTokens(content),
          sectionHeading,
        });
      }
      bufferParts = [];
      bufferTokens = 0;
    };

    const getOverlapPrefix = (prevText) => {
      if (!prevText) return '';
      const sentences = this.splitSentences(prevText);
      const picked = [];
      let toks = 0;
      for (let i = sentences.length - 1; i >= 0 && toks < OVERLAP_TOKENS; i--) {
        picked.unshift(sentences[i]);
        toks += this.estimateTokens(sentences[i]);
      }
      return picked.join(' ').trim();
    };

    for (const block of blocks) {
      const blockTokens = this.estimateTokens(block.text);

      if (block.type === 'table') {
        // Never split or truncate an intact table boundary
        if (bufferTokens > 0 && bufferTokens + blockTokens > TARGET_TOKEN_MAX) {
          flushBuffer();
        }
        if (blockTokens > TARGET_TOKEN_MAX) {
          flushBuffer();
          // Large table: split only on whole-row boundaries, preserving header row
          const rows = block.text.split('\n');
          const header = rows[0] || '';
          let rowGroup = [header];
          let groupTokens = this.estimateTokens(header);
          for (let r = 1; r < rows.length; r++) {
            const rt = this.estimateTokens(rows[r]);
            if (groupTokens + rt > TARGET_TOKEN_MAX && rowGroup.length > 1) {
              const tableSlice = rowGroup.join('\n').trim();
              chunks.push({ content: tableSlice, tokenCount: this.estimateTokens(tableSlice), sectionHeading });
              rowGroup = [header, rows[r]];
              groupTokens = this.estimateTokens(header) + rt;
            } else {
              rowGroup.push(rows[r]);
              groupTokens += rt;
            }
          }
          if (rowGroup.length > 0) {
            const tableSlice = rowGroup.join('\n').trim();
            chunks.push({ content: tableSlice, tokenCount: this.estimateTokens(tableSlice), sectionHeading });
          }
          lastProseForOverlap = '';
          continue;
        }
        bufferParts.push(block.text);
        bufferTokens += blockTokens;
        lastProseForOverlap = '';
        continue;
      }

      // Prose paragraph handling
      if (blockTokens > TARGET_TOKEN_MAX) {
        if (bufferTokens > 0) {
          flushBuffer();
        }
        const subPieces = this.splitOversizedParagraph(block.text);
        for (const piece of subPieces) {
          chunks.push({
            content: piece,
            tokenCount: this.estimateTokens(piece),
            sectionHeading,
          });
          lastProseForOverlap = piece;
        }
        continue;
      }

      if (bufferTokens > 0 && bufferTokens + blockTokens > TARGET_TOKEN_MAX) {
        const overlap = getOverlapPrefix(lastProseForOverlap);
        flushBuffer();
        if (overlap && this.estimateTokens(overlap) + blockTokens <= TARGET_TOKEN_MAX) {
          bufferParts.push(overlap);
          bufferTokens += this.estimateTokens(overlap);
        }
      }

      bufferParts.push(block.text);
      bufferTokens += blockTokens;
      lastProseForOverlap = block.text;
    }

    flushBuffer();
    return chunks;
  }

  /**
   * Chunks extracted document pages preserving metadata required by ADR & Stage 2.
   */
  async chunkDocument(documentId, versionId, workspaceId, pages, options = {}) {
    if (!pages || pages.length === 0) return [];

    const language = options.language || 'en';
    const allChunks = [];
    let globalChunkIndex = 0;
    let charOffset = 0;

    for (const page of pages) {
      const pageNum = page.pageNumber || 1;
      const sections = this.detectSections(page.rawText || '');

      for (const section of sections) {
        const chunks = this.splitIntoChunks(section.lines, section.heading);

        for (const chunk of chunks) {
          if (chunk.content.trim().length < 5) continue;
          const startChar = charOffset;
          const endChar = charOffset + chunk.content.length;
          charOffset = endChar + 1;

          const chunkRecord = {
            id: crypto.randomUUID(),
            documentId,
            versionId,
            workspaceId,
            page: pageNum,
            pageNumber: pageNum,
            section: chunk.sectionHeading || null,
            sectionHeading: chunk.sectionHeading || null,
            chunkIndex: globalChunkIndex++,
            content: chunk.content,
            tokenCount: chunk.tokenCount || this.estimateTokens(chunk.content),
            contentHash: crypto.createHash('sha256').update(chunk.content).digest('hex'),
            startCharOffset: startChar,
            endCharOffset: endChar,
            language,
          };
          allChunks.push(chunkRecord);
        }
      }
    }

    this.memoryChunks.set(versionId, allChunks);
    return allChunks;
  }

  /**
   * Persists chunks & embeddings to memory cache and PostgreSQL document_chunks.
   */
  async persistChunks(chunks, embeddings = null) {
    if (!chunks || chunks.length === 0) return;

    // Attach embeddings in memory for fast similarity fallback in unit/offline tests
    const versionGroups = new Map();
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (embeddings && embeddings[i]) {
        c.embedding = embeddings[i];
      }
      if (!versionGroups.has(c.versionId)) versionGroups.set(c.versionId, []);
      versionGroups.get(c.versionId).push(c);
    }
    for (const [vId, group] of versionGroups.entries()) {
      this.memoryChunks.set(vId, group);
    }

    if (!isLiveDbEnabled()) return;
    const pool = getPool();
    if (!pool) return;

    const rowsToInsert = [];
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (!UUID_RE.test(c.workspaceId) || !UUID_RE.test(c.documentId) || !UUID_RE.test(c.versionId)) {
        continue;
      }

      const embedding = c.embedding || embeddings?.[i] || null;
      const embeddingStr = Array.isArray(embedding) ? `[${embedding.join(',')}]` : null;
      rowsToInsert.push([
        c.id,
        c.workspaceId,
        c.documentId,
        c.versionId,
        c.versionId,
        c.pageNumber,
        c.sectionHeading,
        c.chunkIndex,
        c.chunkIndex,
        c.startCharOffset || 0,
        c.endCharOffset || c.content.length,
        c.content,
        c.content,
        c.content,
        c.tokenCount,
        c.contentHash,
        embeddingStr,
        embedding ? 'docxcheck-embed-v1' : null,
      ]);
    }

    if (rowsToInsert.length > 0) {
      try {
        await batchInsert(pool, {
          table: 'document_chunks',
          columns: [
            'id', 'workspace_id', 'document_id', 'version_id', 'document_version_id',
            'page_number', 'section_heading', 'chunk_index', 'chunk_ordinal',
            'start_char_offset', 'end_char_offset',
            'content', 'raw_content', 'normalized_content',
            'token_count', 'content_hash', 'embedding', 'model_version',
          ],
          rows: rowsToInsert,
          batchSize: 50,
          suffixSql: 'ON CONFLICT (id) DO NOTHING',
        });
      } catch (dbErr) {
        console.error('[ChunkingService] DB persistChunks batch error:', dbErr.message);
      }
    }
  }

  async deleteChunksForVersion(versionId) {
    this.memoryChunks.delete(versionId);
    if (!isLiveDbEnabled() || !UUID_RE.test(versionId)) return;
    const pool = getPool();
    if (!pool) return;
    try {
      await pool.query('DELETE FROM document_chunks WHERE version_id = $1 OR document_version_id = $1;', [versionId]);
    } catch (dbErr) {
      console.error('[ChunkingService] DB deleteChunks error:', dbErr.message);
    }
  }

  async deleteChunksForDocument(documentId) {
    for (const [vId, chunks] of this.memoryChunks.entries()) {
      if (chunks[0]?.documentId === documentId) {
        this.memoryChunks.delete(vId);
      }
    }
    if (!isLiveDbEnabled() || !UUID_RE.test(documentId)) return;
    const pool = getPool();
    if (!pool) return;
    try {
      await pool.query('DELETE FROM document_chunks WHERE document_id = $1;', [documentId]);
    } catch (dbErr) {
      console.error('[ChunkingService] DB deleteDocChunks error:', dbErr.message);
    }
  }

  _mapDbChunk(r) {
    const content = r.content || r.raw_content || '';
    return {
      id: r.id,
      documentId: r.document_id,
      versionId: r.version_id || r.document_version_id,
      workspaceId: r.workspace_id,
      page: r.page_number,
      pageNumber: r.page_number,
      section: r.section_heading,
      sectionHeading: r.section_heading,
      chunkIndex: r.chunk_index ?? r.chunk_ordinal ?? 0,
      content,
      tokenCount: r.token_count,
      contentHash: r.content_hash,
      embedding: r.embedding,
    };
  }

  async getChunksForVersion(versionId, workspaceId, { limit = 500 } = {}) {
    if (isLiveDbEnabled() && UUID_RE.test(versionId) && UUID_RE.test(workspaceId)) {
      const pool = getPool();
      if (pool) {
        try {
          const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000);
          const res = await pool.query(
            `SELECT ${CHUNK_SELECT_COLS} FROM document_chunks
             WHERE (version_id = $1 OR document_version_id = $1) AND workspace_id = $2
             ORDER BY COALESCE(chunk_index, chunk_ordinal) ASC
             LIMIT $3;`,
            [versionId, workspaceId, safeLimit]
          );
          if (res.rows.length > 0) {
            return res.rows.map((r) => this._mapDbChunk(r));
          }
        } catch (dbErr) {
          console.error('[ChunkingService] DB getChunks error:', dbErr.message);
        }
      }
    }

    const mem = this.memoryChunks.get(versionId) || [];
    return mem.filter((c) => c.workspaceId === workspaceId);
  }

  async getChunksForDocuments(documentIds, workspaceId, { limit = 500 } = {}) {
    if (!documentIds || documentIds.length === 0) return [];

    if (isLiveDbEnabled() && UUID_RE.test(workspaceId) && documentIds.every((id) => UUID_RE.test(id))) {
      const pool = getPool();
      if (pool) {
        try {
          const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 500, 1), 1000);
          const res = await pool.query(
            `SELECT ${CHUNK_SELECT_COLS} FROM document_chunks
             WHERE document_id = ANY($1) AND workspace_id = $2
             ORDER BY document_id, COALESCE(chunk_index, chunk_ordinal) ASC
             LIMIT $3;`,
            [documentIds, workspaceId, safeLimit]
          );
          if (res.rows.length > 0) {
            return res.rows.map((r) => this._mapDbChunk(r));
          }
        } catch (dbErr) {
          console.error('[ChunkingService] DB getChunksForDocs error:', dbErr.message);
        }
      }
    }

    const results = [];
    for (const chunks of this.memoryChunks.values()) {
      for (const c of chunks) {
        if (documentIds.includes(c.documentId) && c.workspaceId === workspaceId) {
          results.push(c);
        }
      }
    }
    return results;
  }

  /**
   * Workspace-scoped hybrid retrieval combining PostgreSQL full-text search
   * and pgvector cosine similarity with in-memory fallback.
   */
  async retrieveHybridChunks(documentIds, workspaceId, query, queryEmbedding = null, limit = 10) {
    if (!documentIds || documentIds.length === 0) return [];
    const safeLimit = clampLimit(limit, 10, 50);

    if (
      isLiveDbEnabled() &&
      UUID_RE.test(workspaceId) &&
      documentIds.every((id) => UUID_RE.test(id)) &&
      Array.isArray(queryEmbedding)
    ) {
      const pool = getPool();
      if (pool) {
        try {
          const vecStr = `[${queryEmbedding.join(',')}]`;
          const res = await pool.query(
            `SELECT ${CHUNK_SELECT_COLS},
                    ts_rank_cd(COALESCE(tsv_content, to_tsvector('english', COALESCE(content, ''))), plainto_tsquery('english', $3)) AS text_score,
                    CASE WHEN embedding IS NOT NULL THEN 1 - (embedding <=> $4::vector) ELSE 0 END AS vector_score
             FROM document_chunks
             WHERE document_id = ANY($1) AND workspace_id = $2
             ORDER BY (
               0.55 * CASE WHEN embedding IS NOT NULL THEN GREATEST(0, 1 - (embedding <=> $4::vector)) ELSE 0 END +
               0.45 * ts_rank_cd(COALESCE(tsv_content, to_tsvector('english', COALESCE(content, ''))), plainto_tsquery('english', $3))
             ) DESC
             LIMIT $5;`,
            [documentIds, workspaceId, query, vecStr, safeLimit * 2]
          );
          if (res.rows.length > 0) {
            return res.rows.map((r) => ({
              ...this._mapDbChunk(r),
              textScore: Number(r.text_score || 0),
              vectorScore: Number(r.vector_score || 0),
            }));
          }
        } catch (dbErr) {
          console.error('[ChunkingService] DB retrieveHybridChunks error:', dbErr.message);
        }
      }
    }

    // Memory / local hybrid scoring
    const chunks = await this.getChunksForDocuments(documentIds, workspaceId);
    const qVec = queryEmbedding || hashProjection(query, 384);
    return chunks.map((c) => {
      const cVec = Array.isArray(c.embedding) ? c.embedding : hashProjection(c.content, 384);
      let dot = 0;
      for (let i = 0; i < Math.min(qVec.length, cVec.length); i++) dot += qVec[i] * cVec[i];
      return { ...c, vectorScore: Math.max(0, dot), textScore: 0 };
    });
  }

  /**
   * Checks whether any chunks exist for documentIds under a different workspace (tenant leak detection).
   */
  async hasChunksInOtherWorkspace(documentIds, callerWorkspaceId) {
    if (!documentIds || documentIds.length === 0) return false;

    for (const chunks of this.memoryChunks.values()) {
      for (const c of chunks) {
        if (documentIds.includes(c.documentId) && c.workspaceId !== callerWorkspaceId) {
          return true;
        }
      }
    }

    if (isLiveDbEnabled() && UUID_RE.test(callerWorkspaceId) && documentIds.every((id) => UUID_RE.test(id))) {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(
            'SELECT EXISTS(SELECT 1 FROM document_chunks WHERE document_id = ANY($1) AND workspace_id <> $2 LIMIT 1) AS found;',
            [documentIds, callerWorkspaceId]
          );
          return Boolean(res.rows[0]?.found);
        } catch (dbErr) {
          console.error('[ChunkingService] DB hasChunksInOtherWorkspace error:', dbErr.message);
        }
      }
    }

    return false;
  }
}

const chunkingService = new ChunkingService();

module.exports = {
  ChunkingService,
  chunkingService,
  TARGET_TOKEN_MIN,
  TARGET_TOKEN_MAX,
  OVERLAP_TOKENS,
};
