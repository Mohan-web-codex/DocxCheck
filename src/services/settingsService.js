/**
 * DocxCheck - Workspace Settings & Privacy Controls Service
 * Manages per-workspace UI/AI/Translation language defaults, Default Auto-OCR settings,
 * AI privacy mode ('cloud_failover' vs 'local_only'), reduced motion, data export,
 * and strict caller-owned guest workspace deletion.
 */

const { getPool, isLiveDbEnabled } = require('../db/pool');
const { documentService } = require('./documentService');
const { storageService } = require('./storageService');
const { chunkingService } = require('./chunkingService');

const DEFAULT_SETTINGS = Object.freeze({
  ui_language: 'en',
  default_ai_language: 'en',
  default_translation_language: 'ta',
  auto_ocr_enabled: true,
  ocr_languages: ['eng', 'tam'],
  flag_low_confidence_ocr: true,
  ai_privacy_mode: 'cloud_failover',
  reduced_motion: false,
});

function isUuid(val) {
  return typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

class SettingsService {
  constructor() {
    this.memorySettings = new Map();
  }

  _normalizeRow(workspaceId, row = {}) {
    const ocrLangs = Array.isArray(row.ocr_languages)
      ? row.ocr_languages
      : Array.isArray(row.ocrLanguages)
      ? row.ocrLanguages
      : [...DEFAULT_SETTINGS.ocr_languages];

    return {
      workspace_id: workspaceId,
      workspaceId,
      ui_language: row.ui_language || row.uiLanguage || DEFAULT_SETTINGS.ui_language,
      default_ai_language: row.default_ai_language || row.defaultAiLanguage || DEFAULT_SETTINGS.default_ai_language,
      default_translation_language:
        row.default_translation_language || row.defaultTranslationLanguage || DEFAULT_SETTINGS.default_translation_language,
      auto_ocr_enabled:
        typeof row.auto_ocr_enabled === 'boolean'
          ? row.auto_ocr_enabled
          : typeof row.autoOcrEnabled === 'boolean'
          ? row.autoOcrEnabled
          : DEFAULT_SETTINGS.auto_ocr_enabled,
      ocr_languages: ocrLangs,
      flag_low_confidence_ocr:
        typeof row.flag_low_confidence_ocr === 'boolean'
          ? row.flag_low_confidence_ocr
          : typeof row.flagLowConfidenceOcr === 'boolean'
          ? row.flagLowConfidenceOcr
          : DEFAULT_SETTINGS.flag_low_confidence_ocr,
      ai_privacy_mode:
        row.ai_privacy_mode || row.aiPrivacyMode || DEFAULT_SETTINGS.ai_privacy_mode,
      reduced_motion:
        typeof row.reduced_motion === 'boolean'
          ? row.reduced_motion
          : typeof row.reducedMotion === 'boolean'
          ? row.reducedMotion
          : DEFAULT_SETTINGS.reduced_motion,
      updated_at: row.updated_at || row.updatedAt || new Date().toISOString(),
    };
  }

  async getSettings(workspaceId) {
    if (!workspaceId) {
      throw Object.assign(new Error('Workspace ID is required.'), { statusCode: 400 });
    }

    if (this.memorySettings.has(workspaceId)) {
      return this._normalizeRow(workspaceId, this.memorySettings.get(workspaceId));
    }

    if (isLiveDbEnabled() && isUuid(workspaceId)) {
      const pool = getPool();
      if (pool) {
        try {
          const res = await pool.query(
            `SELECT workspace_id, ui_language, default_ai_language, default_translation_language,
                    auto_ocr_enabled, ocr_languages, flag_low_confidence_ocr,
                    ai_privacy_mode, reduced_motion, updated_at
             FROM workspace_settings
             WHERE workspace_id = $1;`,
            [workspaceId]
          );
          if (res.rows.length > 0) {
            const normalized = this._normalizeRow(workspaceId, res.rows[0]);
            this.memorySettings.set(workspaceId, normalized);
            return normalized;
          }
        } catch (dbErr) {
          console.warn('[SettingsService] DB getSettings fallback:', dbErr.message);
        }
      }
    }

    return this._normalizeRow(workspaceId, DEFAULT_SETTINGS);
  }

  async updateSettings(workspaceId, updates = {}) {
    if (!workspaceId) {
      throw Object.assign(new Error('Workspace ID is required.'), { statusCode: 400 });
    }

    const current = await this.getSettings(workspaceId);

    const privacyMode = updates.ai_privacy_mode ?? updates.aiPrivacyMode ?? current.ai_privacy_mode;
    if (privacyMode !== 'cloud_failover' && privacyMode !== 'local_only') {
      throw Object.assign(
        new Error("ai_privacy_mode must be 'cloud_failover' or 'local_only'."),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    }

    const rawLangs = updates.ocr_languages ?? updates.ocrLanguages ?? current.ocr_languages;
    const ocrLanguages = Array.isArray(rawLangs)
      ? rawLangs.map((l) => String(l).trim()).filter(Boolean).slice(0, 6)
      : current.ocr_languages;

    const merged = this._normalizeRow(workspaceId, {
      ui_language: String(updates.ui_language ?? updates.uiLanguage ?? current.ui_language).slice(0, 16),
      default_ai_language: String(
        updates.default_ai_language ?? updates.defaultAiLanguage ?? current.default_ai_language
      ).slice(0, 16),
      default_translation_language: String(
        updates.default_translation_language ??
          updates.defaultTranslationLanguage ??
          current.default_translation_language
      ).slice(0, 16),
      auto_ocr_enabled: Boolean(
        updates.auto_ocr_enabled ?? updates.autoOcrEnabled ?? current.auto_ocr_enabled
      ),
      ocr_languages: ocrLanguages.length > 0 ? ocrLanguages : ['eng', 'tam'],
      flag_low_confidence_ocr: Boolean(
        updates.flag_low_confidence_ocr ?? updates.flagLowConfidenceOcr ?? current.flag_low_confidence_ocr
      ),
      ai_privacy_mode: privacyMode,
      reduced_motion: Boolean(
        updates.reduced_motion ?? updates.reducedMotion ?? current.reduced_motion
      ),
      updated_at: new Date().toISOString(),
    });

    this.memorySettings.set(workspaceId, merged);

    if (isLiveDbEnabled() && isUuid(workspaceId)) {
      const pool = getPool();
      if (pool) {
        try {
          await pool.query(
            `INSERT INTO workspace_settings (
               workspace_id, ui_language, default_ai_language, default_translation_language,
               auto_ocr_enabled, ocr_languages, flag_low_confidence_ocr,
               ai_privacy_mode, reduced_motion, updated_at
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
             ON CONFLICT (workspace_id) DO UPDATE SET
               ui_language = EXCLUDED.ui_language,
               default_ai_language = EXCLUDED.default_ai_language,
               default_translation_language = EXCLUDED.default_translation_language,
               auto_ocr_enabled = EXCLUDED.auto_ocr_enabled,
               ocr_languages = EXCLUDED.ocr_languages,
               flag_low_confidence_ocr = EXCLUDED.flag_low_confidence_ocr,
               ai_privacy_mode = EXCLUDED.ai_privacy_mode,
               reduced_motion = EXCLUDED.reduced_motion,
               updated_at = NOW();`,
            [
              workspaceId,
              merged.ui_language,
              merged.default_ai_language,
              merged.default_translation_language,
              merged.auto_ocr_enabled,
              merged.ocr_languages,
              merged.flag_low_confidence_ocr,
              merged.ai_privacy_mode,
              merged.reduced_motion,
            ]
          );
        } catch (dbErr) {
          console.warn('[SettingsService] DB updateSettings fallback:', dbErr.message);
        }
      }
    }

    return merged;
  }

  /**
   * Exports all caller workspace metadata & derived run summaries as safe JSON.
   */
  async exportWorkspaceData(workspaceId) {
    const settings = await this.getSettings(workspaceId);
    const docs = await documentService.listDocuments(workspaceId, { limit: 100, offset: 0 });

    const payload = {
      exportedAt: new Date().toISOString(),
      workspaceId,
      settings,
      documents: docs.map((d) => ({
        id: d.id,
        title: d.title,
        fileType: d.fileType,
        currentVersionNumber: d.currentVersionNumber,
        createdAt: d.createdAt,
      })),
      runs: {
        comparisons: [],
        translations: [],
        summaries: [],
        spreadsheetAnalyses: [],
        conversions: [],
        evidenceReports: [],
        editorRevisions: [],
      },
    };

    if (isLiveDbEnabled() && isUuid(workspaceId)) {
      const pool = getPool();
      if (pool) {
        const queries = [
          ['comparisons', 'SELECT id, comparison_mode, status, similarity_score, created_at FROM comparison_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['translations', 'SELECT id, source_document_id, source_language, target_language, status, created_at FROM translation_jobs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['summaries', 'SELECT id, summary_mode, output_language, status, created_at FROM summary_runs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['spreadsheetAnalyses', 'SELECT id, document_id, status, row_count, created_at FROM spreadsheet_analyses WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['conversions', 'SELECT id, source_document_id, source_format, target_format, status, created_at FROM conversion_jobs WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['evidenceReports', 'SELECT id, title, report_type, status, created_at FROM evidence_reports WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
          ['editorRevisions', 'SELECT id, document_id, revision_number, title, ai_change_summary, created_at FROM editor_revisions WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 100'],
        ];

        for (const [key, sql] of queries) {
          try {
            const res = await pool.query(sql, [workspaceId]);
            payload.runs[key] = res.rows;
          } catch {
            // Keep partial data safe if table is empty
          }
        }
      }
    }

    return payload;
  }

  /**
   * Purges all caller-owned guest documents, chunks, runs, and storage objects cleanly.
   */
  async purgeGuestWorkspaceData(workspaceId) {
    if (!workspaceId) {
      throw Object.assign(new Error('Workspace ID is required.'), { statusCode: 400 });
    }

    const docs = await documentService.listDocuments(workspaceId, { limit: 100, offset: 0 });
    const docResults = await Promise.all(
      docs.map(async (doc) => {
        const ok = await documentService.deleteDocument(doc.id, workspaceId);
        await chunkingService.deleteChunksForDocument(doc.id).catch(() => {});
        return ok ? 1 : 0;
      })
    );
    const deletedDocuments = docResults.reduce((a, b) => a + b, 0);

    // Purge any remaining in-memory storage objects scoped to this workspace
    const memStorageDeletes = [];
    for (const fullKey of Array.from(storageService.storageObjects.keys())) {
      if (fullKey.includes(`/${workspaceId}/`) || fullKey.includes(`:${workspaceId}/`)) {
        const [bucket, ...rest] = fullKey.split(':');
        const pathPart = rest.join(':');
        memStorageDeletes.push(storageService.deleteObject(bucket, pathPart).catch(() => {}));
      }
    }
    await Promise.allSettled(memStorageDeletes);
    let deletedStorageObjects = memStorageDeletes.length;

    this.memorySettings.delete(workspaceId);

    if (isLiveDbEnabled() && isUuid(workspaceId)) {
      const pool = getPool();
      if (pool) {
        // Also resolve persisted DB storage keys before deleting DB rows (important across restarts)
        try {
          const [verRes, convRes] = await Promise.all([
            pool.query(
              `SELECT document_id, version_number, sha256, storage_path FROM document_versions WHERE workspace_id = $1;`,
              [workspaceId]
            ),
            pool.query(
              `SELECT output_storage_key FROM conversion_jobs WHERE workspace_id = $1 AND output_storage_key IS NOT NULL;`,
              [workspaceId]
            ),
          ]);

          const dbStorageDeletes = [];
          for (const row of verRes.rows) {
            if (row.storage_path) {
              dbStorageDeletes.push(storageService.deleteObject('documents-private', row.storage_path).catch(() => {}));
              dbStorageDeletes.push(storageService.deleteObject('quarantine-private', row.storage_path).catch(() => {}));
            }
            if (row.document_id && row.version_number && row.sha256) {
              const permPath = `documents/${workspaceId}/${row.document_id}/v${row.version_number}/${row.sha256}.bin`;
              dbStorageDeletes.push(storageService.deleteObject('documents-private', permPath).catch(() => {}));
            }
          }
          for (const row of convRes.rows) {
            dbStorageDeletes.push(storageService.deleteObject('artifacts-private', row.output_storage_key).catch(() => {}));
          }
          await Promise.allSettled(dbStorageDeletes);
          deletedStorageObjects += dbStorageDeletes.length;
        } catch (storageLookupErr) {
          console.warn('[SettingsService] Pre-delete storage lookup warning:', storageLookupErr.message);
        }

        const cleanupStatements = [
          'DELETE FROM editor_revisions WHERE workspace_id = $1;',
          'DELETE FROM evidence_reports WHERE workspace_id = $1;',
          'DELETE FROM conversion_jobs WHERE workspace_id = $1;',
          'DELETE FROM spreadsheet_analyses WHERE workspace_id = $1;',
          'DELETE FROM summary_runs WHERE workspace_id = $1;',
          'DELETE FROM translation_jobs WHERE workspace_id = $1;',
          'DELETE FROM comparison_runs WHERE workspace_id = $1;',
          'DELETE FROM chat_sessions WHERE workspace_id = $1;',
          'DELETE FROM processing_jobs WHERE workspace_id = $1;',
          'DELETE FROM document_chunks WHERE workspace_id = $1;',
        ];
        await Promise.allSettled(cleanupStatements.map((stmt) => pool.query(stmt, [workspaceId])));
        await pool.query('DELETE FROM documents WHERE workspace_id = $1;', [workspaceId]).catch(() => {});
        await pool.query('DELETE FROM workspace_settings WHERE workspace_id = $1;', [workspaceId]).catch(() => {});
      }
    }

    return {
      workspaceId,
      deletedDocuments,
      deletedStorageObjects,
      purgedAt: new Date().toISOString(),
    };
  }
}

const settingsService = new SettingsService();

module.exports = {
  SettingsService,
  settingsService,
  DEFAULT_SETTINGS,
};
