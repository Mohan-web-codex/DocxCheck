---
name: api-contracts
description: Define stable, secure, versioned HTTP and event contracts for DocxCheck before UI integration.
---

# API Contracts Skill — DocxCheck

## Contract-first rule
For each new capability, define endpoint, method, auth requirement, role requirement, request schema, response schema, errors, idempotency, pagination, rate limits and example before implementation. Keep OpenAPI (or the repository's chosen source of truth) synchronized with runtime validation and frontend types.

## Conventions
- Use a single documented API prefix. Prefer `/api/v1` for new work until the existing route topology is audited and standardized.
- JSON uses camelCase; timestamps are ISO-8601 UTC.
- Use opaque stable IDs; do not expose database internals or object-storage keys.
- Standard success envelope: `{ "data": ..., "meta": { "requestId": "..." } }`.
- Standard error envelope: `{ "error": { "code": "VALIDATION_ERROR", "message": "A safe explanation", "details": [], "requestId": "..." } }`.
- Never return stack traces, raw provider errors, secrets, signed storage URLs except through an explicitly authorized short-lived download flow.
- Bound pagination; use cursor pagination for large collections.
- Validate all IDs and verify workspace membership server-side.
- Use an idempotency key for upload completion, comparison, translation, summary, analysis and export job creation.

## Initial resource contracts

### Workspaces
- `POST /api/v1/workspaces`
- `GET /api/v1/workspaces`
- `GET /api/v1/workspaces/{workspaceId}`
- `PATCH /api/v1/workspaces/{workspaceId}`
- `GET /api/v1/workspaces/{workspaceId}/members`
- `POST /api/v1/workspaces/{workspaceId}/members`
- `PATCH /api/v1/workspaces/{workspaceId}/members/{memberId}`
- `DELETE /api/v1/workspaces/{workspaceId}/members/{memberId}`

### Documents
- `POST /api/v1/workspaces/{workspaceId}/uploads` — create authorized upload session.
- `POST /api/v1/workspaces/{workspaceId}/uploads/{uploadId}/complete` — validate checksum and finalize.
- `GET /api/v1/workspaces/{workspaceId}/documents` — cursor-paginated list.
- `GET /api/v1/documents/{documentId}`
- `GET /api/v1/documents/{documentId}/versions`
- `POST /api/v1/documents/{documentId}/versions` — new immutable version.
- `DELETE /api/v1/documents/{documentId}` — retention-aware deletion workflow.

### Jobs and analyses
- `POST /api/v1/comparisons`
- `GET /api/v1/comparisons/{comparisonId}`
- `GET /api/v1/comparisons/{comparisonId}/matches`
- `POST /api/v1/summaries`
- `POST /api/v1/translations`
- `POST /api/v1/spreadsheet-analyses`
- `POST /api/v1/exports`
- `GET /api/v1/jobs/{jobId}`
- `POST /api/v1/jobs/{jobId}/cancel`
- `POST /api/v1/jobs/{jobId}/retry` — only when retry policy permits.
- `GET /api/v1/jobs/{jobId}/events` — SSE or polling, workspace-authorized.

### Chat and editing
- `POST /api/v1/chat/sessions`
- `GET /api/v1/chat/sessions/{sessionId}/messages`
- `POST /api/v1/chat/sessions/{sessionId}/messages` — stream response and citations.
- `POST /api/v1/documents/{documentId}/edit-suggestions`
- `POST /api/v1/documents/{documentId}/revisions` — apply only user-approved changes.
- `GET /api/v1/documents/{documentId}/revisions`

## Job response
Return a durable job resource immediately:
```json
{
  "data": {
    "jobId": "job_opaque",
    "status": "queued",
    "stage": "queued",
    "completedUnits": 0,
    "totalUnits": null,
    "createdAt": "2026-01-01T00:00:00Z"
  },
  "meta": { "requestId": "req_opaque" }
}
```
Do not invent percentages when total work is unknown.

## Comparison request principles
- Explicitly declare mode: one-to-many, many-to-one or many-to-many.
- Resolve and authorize all selected document versions before queueing.
- Enforce an initial limit of 100 documents per project and a configurable pair/candidate budget.
- Many-to-many must use candidate retrieval and bounded pair execution; do not automatically perform expensive all-pairs LLM calls.
- Persist method/version, corpus scope, candidate policy, exact/semantic evidence and offsets.
- Return no single “plagiarism verdict.” Use explainable categories and evidence.

## Error cases to test
400 malformed request; 401 no valid session; 403 insufficient role; 404 absent/inaccessible resource; 409 duplicate or invalid state; 413 upload too large; 415 unsupported file type; 422 invalid combinations or language pair; 429 quota/rate limit; 500 sanitized internal failure; 502/503 provider or dependency unavailable where relevant.

## Contract acceptance
- OpenAPI/schema validates.
- Runtime validation matches documented schema.
- Authorization and tenancy tests cover each endpoint.
- Error envelope is consistent.
- Idempotency and replay behavior are tested.
- Pagination and upload limits are enforced.
- API examples contain no secrets or real customer content.
