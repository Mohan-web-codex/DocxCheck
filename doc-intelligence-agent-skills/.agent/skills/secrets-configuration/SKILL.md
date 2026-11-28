---
name: secrets-configuration
description: Audit, configure and protect secrets, environment variables, credentials and deployment configuration in DocxCheck.
scope:
  - local, test, staging and production configuration
  - secret storage, startup validation, logging, CI and browser exposure
trigger_rules:
  - Use before adding, renaming, reading, logging or deploying configuration.
  - Use with authentication-authorization for session, JWT, OTP or provider credential changes.
canonical_references:
  - AGENTS.md
  - doc-intelligence-agent-skills/docs/SECURITY.md
  - doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md
---

# Secrets & Configuration Skill — DocxCheck

## Hard rules
- Never commit real credentials, local `.env` files, private keys, certificates, cloud service-account JSON, database dumps, or token caches.
- Never use `NEXT_PUBLIC_*` for server secrets. In Next.js, every `NEXT_PUBLIC_*` value is eligible for client exposure.
- Use `.env.example` only for variable names and safe non-secret examples. Never copy a live value into it.
- Parse and validate environment variables at process startup. Fail fast for missing required production configuration; never silently fall back to weak secrets.
- Separate development, test, staging and production credentials.
- Use least-privilege credentials and rotate on exposure or suspected exposure.

## Required audit
1. Inspect `git ls-files` and `git log --all -- .env` for tracked environment files and history.
2. Search tracked source, documentation, fixtures and workflow files for credential-like strings; distinguish placeholders/public identifiers from actual secrets.
3. Inspect client bundles and code paths for accidental server-secret exposure.
4. Inspect error/log paths for configuration values and authorization headers.
5. Confirm `.gitignore` ignores `.env`, `.env.*`, with explicit negation for safe `.env.example`.
6. Do not print secret values in reports. Redact them and report file/path, type, commit and remediation.

## If a secret is found
- Stop further distribution and notify the owner.
- Revoke/rotate the credential at its provider first; deleting a file does not invalidate a credential.
- Remove the secret from current files and repository history only with owner-approved history rewrite; coordinate collaborators and force-push implications.
- Add prevention: ignore rules, secret scanning, CI checks and secret manager.
- Verify old credential is no longer valid without disclosing it.
- Do not claim “rotated” unless the provider confirms it.

## Configuration hygiene
- Centralize environment parsing and expose typed, validated configuration to server modules.
- Never read secrets in client components or return them through API responses.
- Restrict CORS to explicitly configured origins.
- Use strong randomly generated session/JWT secrets; no fallback such as `fallback_secret_key`.
- Cookie sessions should use Secure, HttpOnly and appropriate SameSite settings; apply CSRF protection for state-changing requests.
- Avoid logging `process.env`, request headers, auth tokens or provider SDK configuration.
- Document each variable: purpose, required environments, secret/public classification, owner and rotation instructions.

## Ignore baseline
Use rules appropriate to the repository:
```gitignore
.env
.env.*
!.env.example
!.env.*.example
!.env.template
*.pem
*.key
*.p12
*.pfx
secrets/
credentials/
service-account*.json
```
Review exceptions carefully; do not broadly ignore legitimate source templates.

## Completion checklist
- [ ] Tracked env files are reviewed and removed from current tree if inappropriate.
- [ ] Historical secrets are assessed without exposing values.
- [ ] Any real credential is rotated by its owner/provider.
- [ ] Ignore rules are correct and verified with git.
- [ ] Safe example file documents all required variables.
- [ ] Startup configuration validation exists.
- [ ] No server secret enters browser code or public env vars.
- [ ] CI secret scanning is configured.
- [ ] Findings distinguish confirmed secret, placeholder, public identifier and uncertain value.

## Mandatory workflow

1. Inspect tracked files and environment history without printing values.
2. Classify variables by sensitivity, purpose, owner, environment and rotation path.
3. Centralize typed startup parsing and fail closed for required production values.
4. Verify ignore rules, safe examples, client bundles, logs, errors, analytics and CI output.
5. Run scanning and report only redacted path/type/commit evidence; provider rotation is owner-confirmed.

## Concrete checklist

- [ ] `.env` and credential files are ignored while safe examples remain trackable.
- [ ] No real secret appears in source, docs, fixtures, screenshots, bundles or CI output.
- [ ] Required production values fail fast and formats are validated.
- [ ] Environments use separate least-privilege credentials.
- [ ] No server secret reaches `NEXT_PUBLIC_*`, browser storage, URLs, errors, logs or analytics.

## Security constraints

- Never print, paste, echo, return or commit secret values.
- Never log `process.env`, authorization headers, OTPs, tokens, private keys, signed URLs or provider configuration.
- Deleting a leaked value does not rotate it; provider rotation must be confirmed.
- Do not claim a complete history result without scanning complete reachable history.

## Definition of done

- [ ] Current-tree and history risk are distinguished.
- [ ] Ignore rules, safe examples and startup validation are verified.
- [ ] Exposure paths and required rotations are recorded without values.
- [ ] No credential value is present in the change.

## References

- `AGENTS.md`
- `doc-intelligence-agent-skills/docs/SECURITY.md`
- `doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md`
