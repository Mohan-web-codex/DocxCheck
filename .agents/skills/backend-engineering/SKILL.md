---
name: backend-engineering
description: Design, implement, review and operate the DocxCheck backend without assuming a greenfield system.
scope:
  - HTTP controllers, application services, persistence and provider adapters
  - durable document-processing jobs, workers, queues and operational telemetry
  - root Express and frontend server-route ownership boundaries
trigger_rules:
  - Use before changing backend behavior, data ownership, job execution or runtime configuration.
  - Use with api-contracts for endpoint changes and authentication-authorization for identity or access changes.
  - Use with document-security and document-testing for sensitive document or worker changes.
canonical: doc-intelligence-agent-skills/.agent/skills/backend-engineering/SKILL.md
---

# Backend Engineering

Read the canonical skill, root `AGENTS.md`, and the relevant implementation before acting. Follow the canonical mandatory workflow, checklists, security constraints and definition of done.


