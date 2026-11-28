# ADR-005: Document Object Storage & Immutable Evidence Lifecycle

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Software Architect, Staff Backend Engineer, Tech Lead  

---

## 1. Context & Problem Statement
Currently, document uploads are processed through Multer `memoryStorage` in `server.js` or directly uploaded from the browser to Firebase Storage (`frontend/src/utils/firebaseStorage.ts`).
This architecture exposes the system to:
- Server heap exhaustion (OOM crashes) during multi-file uploads.
- Untrusted files bypassing antivirus, magic byte verification, and tenancy boundaries.
- Mutable storage where files could be overwritten or deleted, destroying evidence chains in forensic comparison workflows.

---

## 2. Alternatives Considered

### Option A: Local Filesystem Storage on Server Container
- *Pros:* Zero external cloud storage dependencies during local testing.
- *Cons:* Containers have ephemeral filesystems; storage is lost upon container restart; impossible to scale across multiple server instances; dangerous risk of path traversal exploits (`../../etc/passwd`).

### Option B: Direct-to-Client Firebase Storage
- *Pros:* Offloads upload bandwidth from the API server.
- *Cons:* Client owns storage credentials; impossible to enforce server-side magic byte validation or malware quarantine before persistence; inconsistent with multi-cloud or on-premises enterprise deployments.

### Option C: S3-Compatible Private Object Storage with Dual-Bucket Quarantine (Chosen)
- *Pros:*
  - Industry-standard protocol supported by AWS S3, Google Cloud Storage, Cloudflare R2, and local MinIO.
  - Dual-bucket segregation: Untrusted files enter an isolated, write-once Quarantine Bucket via short-lived pre-signed PUT URLs. Validated files and versioned artifacts move to an encrypted Artifacts Bucket.
  - Immutability guarantees: Object versioning and cryptographic SHA-256 verification ensure original documents cannot be altered.
- *Cons:* Requires generating pre-signed upload URLs and handling completion callbacks.

---

## 3. Decision
Adopt **S3-Compatible Object Storage with a Strict Dual-Bucket Quarantine Architecture**.

### Ingestion Lifecycle:
1. **Initiate Upload:** Client calls `POST /api/v1/workspaces/{id}/uploads`. The API verifies workspace membership, generates an upload session ID, and issues a 15-minute pre-signed PUT URL targeting the Quarantine Bucket (`docxcheck-quarantine-private`).
2. **Direct Upload:** Client uploads the binary payload directly to the Quarantine URL.
3. **Complete & Validate:** Client calls `POST /api/v1/workspaces/{id}/uploads/{sessionId}/complete` with the client-calculated SHA-256 checksum and byte size.
4. **Quarantine Inspection:** An ingestion worker streams the quarantined file, calculates the server SHA-256 hash, verifies magic byte signatures (PDF: `%PDF-`, DOCX/XLSX: `PK\x03\x04`), scans for archive bombs/decompression ratios, and accepts or rejects the file.
5. **Sealed Artifact:** Validated files are copied to the Artifacts Bucket (`docxcheck-artifacts-private`) under an immutable key:
   `artifacts/{workspace_id}/{document_id}/v{version_number}/original/{sha256}.bin`
6. **Download Authorization:** All file downloads are brokered through `GET /api/v1/documents/{id}/content`, which generates a 5-minute pre-signed GET URL only after verifying tenant authorization.

---

## 4. Security Impact
- Eliminates file payload transmission through API application memory (prevents OOM DoS).
- Completely isolates untrusted file binaries from server filesystems and production databases.
- Protects against path traversal, archive bombs, and MIME-spoofing attacks.

---

## 5. Cost & Operational Impact
- Object storage is significantly cheaper than database storage ($0.015/GB/month vs $0.10+/GB/month).
- Local development utilizes MinIO container matching production S3 APIs 1:1.

---

## 6. Rollback Strategy
Storage adapters implement an abstract `BlobStorage` interface. If cloud storage providers are switched (e.g. AWS S3 to Google Cloud Storage or Cloudflare R2), only the adapter configuration changes.

---

## 7. Validation Plan
- Automated test validating that uploading a file with `.pdf` extension containing executable ELF/EXE magic bytes is rejected with `415 Unsupported Media Type`.
- Automated test confirming that attempting to read a document without valid workspace bearer tokens returns `401/403`.
