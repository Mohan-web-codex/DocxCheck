# DocxCheck — Agent Skills & Engineering Playbook

This directory contains project-specific engineering skills, product/architecture documentation and design guidance for DocxCheck.

## Agent skills

- `.agent/skills/design-taste/SKILL.md` — visual quality and design restraint.
- `.agent/skills/ui-ux-pro/SKILL.md` — UX and frontend implementation. Defer visual implementation until approved Figma designs are supplied.
- `.agent/skills/document-architecture/SKILL.md` — system boundaries, data model and async processing.
- `.agent/skills/document-security/SKILL.md` — security threat model and sensitive document handling.
- `.agent/skills/document-intelligence/SKILL.md` — extraction, OCR, similarity, summarization and translation.
- `.agent/skills/document-testing/SKILL.md` — test strategy and release gates.
- `.agent/skills/backend-engineering/SKILL.md` — backend services, persistence, jobs, adapters and operations.
- `.agent/skills/api-contracts/SKILL.md` — versioned API and event contracts.
- `.agent/skills/secrets-configuration/SKILL.md` — environment and credential hygiene.
- `.agent/skills/repository-maintenance/SKILL.md` — branches, commits, dependencies, CI and repository structure.

## Canonical project documents

- `docs/PRODUCT_SPEC.md` — product scope and phased delivery.
- `docs/ARCHITECTURE.md` — proposed architecture and data model.
- `docs/SECURITY.md` — security baseline.
- `docs/TEST_PLAN.md` — verification matrix and release gates.
- `docs/WORKFLOWS.md` — product and processing workflows.
- `design-system/MASTER.md` — initial design system; approved Figma work supersedes speculative UI work.

## Using with Antigravity

Open the repository root in Antigravity. Start by reading root `AGENTS.md` and this file. Then read the skill relevant to the bounded task. Audit the existing implementation before writing code. Keep work incremental and verify it with actual commands.

For the current backend-first phase, prioritize backend-engineering, api-contracts, document-architecture, document-security, secrets-configuration, document-intelligence, repository-maintenance and document-testing. Defer UI/UX implementation until approved Figma designs are supplied.

## Product guardrails

- Similarity is evidence, not a plagiarism verdict.
- Show passage-level evidence, source locations, methodology and uncertainty.
- OCR confidence and unsupported handwriting scripts must be visible.
- Originals are immutable; corrections and generated outputs are versioned.
- AI summaries/translations are drafts unless a separate qualified review/certification process exists.
- Customer content is not used for training by default.
- No unlicensed internet-wide or academic-corpus plagiarism claims.
