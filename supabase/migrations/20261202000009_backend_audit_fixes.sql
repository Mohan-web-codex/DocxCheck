-- ============================================================================
-- Migration: 009_backend_audit_fixes.sql
-- Description: Pre-UI backend audit forward migration:
--   1. Widen evidence_reports.report_type CHECK constraint to support full
--      application dossiers ('full_dossier', 'comparison_audit',
--      'financial_spreadsheet', 'executive_brief').
--   2. Add page-level OCR review & warning metadata columns on document_pages.
-- Database: Supabase PostgreSQL 16+
-- ============================================================================

DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT con.conname INTO constraint_name
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'evidence_reports'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%report_type%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.evidence_reports DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE public.evidence_reports
    ADD CONSTRAINT evidence_reports_report_type_check CHECK (report_type IN (
        'comparison',
        'similarity',
        'multi_doc_summary',
        'translation',
        'citation_extraction',
        'excel_analysis',
        'version_diff',
        'document_extraction',
        'full_dossier',
        'comparison_audit',
        'financial_spreadsheet',
        'executive_brief'
    ));

ALTER TABLE public.document_pages
    ADD COLUMN IF NOT EXISTS needs_ocr_review BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS ocr_warning TEXT;
