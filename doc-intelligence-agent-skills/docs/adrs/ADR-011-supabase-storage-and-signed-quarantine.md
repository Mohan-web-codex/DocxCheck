# ADR-011: Private Supabase Storage & Signed Quarantine Workflow

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Backend Architect, Application Security Engineer, Tech Lead  

---

## 1. Context & Problem Statement
Document ingestion requires handling large PDF, DOCX, and XLSX files without:
1. Buffering large file binaries in Next.js Serverless function memory (which has 4.5 MB payload limits on Vercel).
2. Exposing unauthenticated, unrestricted public cloud storage buckets.
3. Allowing malicious or corrupt files to bypass magic byte validation.

---

## 2. Decision
Adopt **Private Supabase Storage with Dual-Bucket Signed Quarantine Ingestion**:
1. **Quarantine Bucket (`quarantine-private`):**
   - Private bucket, zero public access.
   - Client requests upload intent from `/api/v1/documents/upload`.
   - Next.js Route Handler creates an `upload_sessions` record and generates a 15-minute signed upload URL targeting `quarantine-private/{workspace_id}/{session_id}/{filename}`.
   - Client uploads binary directly to Supabase Storage, bypassing Vercel serverless function memory completely.
2. **Quarantine Inspection & Move:**
   - Client calls `/api/v1/documents/complete`.
   - Worker streams file header from quarantine, verifies magic signatures (e.g. `%PDF-`), checks compression ratios, and verifies checksum.
   - Upon acceptance, the worker moves the file to the immutable **Documents Bucket (`documents-private`)** under `documents/{workspace_id}/{document_id}/v{version_number}/{sha256}.bin`.
3. **Authorized Download:**
   - Files are downloaded exclusively via short-lived (5-minute) signed download URLs issued after verifying workspace permissions via RLS and API guards.

---

## 3. Security Impact
- Eliminates file payload transmission through serverless application memory.
- Completely prevents unauthorized reads of raw customer documents.
- Guarantees that unvalidated files remain isolated in quarantine.
