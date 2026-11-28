---
name: deployment-operations
description: Prepare and verify DocxCheck deployment, workers, secrets, health checks, backups, recovery, and production readiness.
---

# Deployment Operations

- Separate web/API runtime from long-running document workers. Never depend on a serverless request or ephemeral filesystem for durable processing or original files.
- Document development, staging, and production topology, including provider plan limitations and suspension behavior.
- Keep secrets in deployment secret stores and local ignored environment files. Maintain a safe `.env.example`; never print secret values.
- Define liveness and dependency-aware readiness checks; report database, storage, and queue health independently.
- Use durable jobs, idempotency, retry limits, dead-letter handling, cancellation, and worker shutdown recovery.
- Document database and object-storage backup/restore separately. A backup is not verified until a restore drill succeeds.
- Track quota consumption, queue depth/age, provider latency/cost, failure rates, storage, and deletion completion without content logging.
- State every release gate as PASS, FAIL, NOT TESTED, or BLOCKED and attach the actual command/evidence. Never claim provider configuration or deployment works without access and verification.
- Do not deploy production, modify external provider projects, or merge branches unless explicitly authorized.
