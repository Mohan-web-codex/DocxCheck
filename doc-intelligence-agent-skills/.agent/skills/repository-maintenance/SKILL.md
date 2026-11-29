---
name: repository-maintenance
description: Maintain DocxCheck structure, branches, commits, dependencies, CI, documentation and release hygiene.
scope:
  - Git history, branch and pull-request workflow
  - package manifests, lockfiles, CI, docs, generated files and repository structure
trigger_rules:
  - Use before changing repository structure, dependencies, CI, documentation or branch state.
  - Preserve unrelated work and the existing open draft PR; never merge without explicit approval.
canonical_references:
  - AGENTS.md
  - doc-intelligence-agent-skills/README.md
  - doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md
---

# Repository Maintenance Skill — DocxCheck

## Repository stewardship
- Preserve existing history and conventions. Do not flatten, recreate or force-push branches without explicit owner approval.
- Work on a feature/chore branch, never directly on `main` for normal development.
- Use descriptive branch names: `feat/<scope>`, `fix/<scope>`, `chore/<scope>`, `docs/<scope>`.
- Before branching, fetch and inspect the base branch and confirm it is the intended starting point.
- Keep commits focused and conventional: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, `security:`.
- Do not amend/rewrite shared commits unless explicitly requested.
- Do not commit API keys, `.env`, dependency folders, build outputs, local uploads, logs, OS/editor files, or generated binaries.

## Structure
- Do not create folders for hypothetical future modules. Create a folder when a real module or documented contract needs it.
- Keep frontend, API/backend, worker, shared contracts, infrastructure, docs and tests boundaries explicit.
- Avoid duplicate documentation. Prefer one canonical specification and link to it.
- Keep skill files under `doc-intelligence-agent-skills/.agent/skills/<skill-name>/SKILL.md`; update the skills README when adding/removing a skill.
- Keep existing `frontend/AGENTS.md` Next.js-specific instruction intact.
- Do not remove or move legacy files until usage and migration have been verified.

## Dependency discipline
- Inspect existing versions and lockfiles first.
- Avoid duplicate dependencies across root and frontend unless each package genuinely requires its own runtime.
- Pin compatible ranges; commit lockfile changes with manifest changes.
- Explain why every new dependency is needed, check license/maintenance/security status and use a maintained API.
- Do not run broad upgrades while implementing unrelated features.

## Branch and pull request workflow
1. Fetch base branch.
2. Check `git status`; preserve the user's uncommitted changes.
3. Create a focused branch.
4. Make a bounded change.
5. Run tests and inspect diff.
6. Commit with a precise message.
7. Push branch.
8. Open a PR with context, testing evidence, risks, migration and rollback.
9. Do not merge unless explicitly authorized.

## CI baseline
- Install using the package manager and lockfile.
- Run format check, lint, type-check, unit/integration tests and production build.
- Add secret scanning and dependency audit.
- Use least-privilege workflow permissions and pin third-party CI actions by immutable SHA where feasible.
- Do not expose secrets to untrusted pull-request jobs.
- Cache dependencies, not credentials or private document artifacts.

## Reporting
Always report:
- base branch and feature branch;
- files created/changed/deleted;
- commit SHA and PR URL if actually created;
- commands run and observed results;
- checks not run and why;
- outstanding risks and next action.

Do not say “pushed,” “committed,” “fetched,” or “tested” unless the corresponding operation actually succeeded.

## Mandatory workflow

1. Inspect repository, branch, base, open PRs, status, instructions, manifests and lockfiles.
2. State current state, bounded change, files, compatibility risk, rollback and verification plan.
3. Preserve unrelated changes and use focused conventional commits; never rewrite shared history without approval.
4. Keep canonical skills and concise wrappers in their documented paths and update the index.
5. Run relevant checks, inspect the diff for secrets/generated files/unrelated formatting and report exact results.

## Concrete checklist

- [ ] Correct branch and intended base are confirmed.
- [ ] Existing open PR and draft state are preserved.
- [ ] Each changed file has a clear reason and is listed exactly.
- [ ] Dependencies and lockfiles are synchronized if dependencies change.
- [ ] Docs and indexes point to real paths.
- [ ] Secrets, generated artifacts, local data and machine files are excluded.

## Security constraints

- Do not commit credentials, `.env`, private keys, dependency folders, build output, local databases, uploads, logs or generated binaries.
- Do not force-push, amend, reset, merge or close a PR without explicit authorization.
- Do not expose private repository credentials in skill files or reports.

## Definition of done

- [ ] The branch differs only by requested focused work.
- [ ] The diff is reviewable and docs are internally consistent.
- [ ] Verification is evidence-based and limitations are explicit.
- [ ] The open draft PR remains open and unmerged.

## References

- `AGENTS.md`
- `doc-intelligence-agent-skills/README.md`
- `doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md`
