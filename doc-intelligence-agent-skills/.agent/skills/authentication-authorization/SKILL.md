---
name: authentication-authorization
description: Design and harden application login, OTP/password authentication, sessions, MFA, workspace membership, roles and object-level authorization.
scope:
  - authentication, session and recovery lifecycle
  - workspace membership, roles, permissions and protected-resource access
  - login abuse controls, audit events and authorization-aware API behavior
trigger_rules:
  - Use before changing login, OTP, password, session, MFA, SSO, membership, roles or protected-resource access.
  - Use with secrets-configuration for credential/configuration handling.
  - Use with api-contracts, document-security and document-testing for contracts, threats and verification.
canonical_references:
  - AGENTS.md
  - doc-intelligence-agent-skills/docs/SECURITY.md
  - doc-intelligence-agent-skills/docs/TEST_PLAN.md
  - doc-intelligence-agent-skills/docs/WORKFLOWS.md
  - doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md
---

# Authentication & Authorization

This skill covers product authentication. GitHub login is only needed to access the connected repository and is never an application credential, secret or SKILL.md value.

## Mandatory workflow

1. Inspect the actual identity provider, login routes, session/token code, configuration, audit events and tests before choosing a migration.
2. Model account states, workspace membership and only the roles the product needs; deny by default.
3. Define login, verification, recovery, refresh, logout, revoke-all, role-change and safe 401/403/404 contracts.
4. Implement server-side actor establishment followed by workspace and object authorization in the same request path.
5. Use cryptographically random, short-lived, single-use, attempt-limited OTPs and approved password hashing; never log or return codes.
6. Rotate sessions after login, elevation and recovery; revoke on logout, suspension, membership removal and suspected compromise.
7. Record safe security events and test enumeration, brute force, replay, session theft, CSRF where applicable, role changes and cross-workspace access.

## Concrete checklist

- [ ] Login and recovery are rate-limited and minimize account enumeration.
- [ ] OTP/password verification has expiry, single-use behavior, attempt limits and replay protection.
- [ ] Sessions have bounded lifetime, rotation, revocation and secure cookie/token settings.
- [ ] Cookies are Secure, HttpOnly and appropriately SameSite; cookie changes have CSRF protection.
- [ ] Roles and membership are resolved server-side and role changes take effect immediately.
- [ ] Every document, version, job, comparison, annotation, export, download, search and cache access is object-authorized.
- [ ] Removed members cannot use stale permissions, old jobs, signed URLs or exports.
- [ ] Audit events contain actor, action, target, outcome and request/job ID without secrets or document text.

## Security constraints

- Never put real login credentials, GitHub credentials, API keys, OTPs, passwords, reset tokens or session tokens in source, fixtures, screenshots, logs, reports or skills.
- Never trust client guards, hidden controls, unsigned/expired claims or a signed URL without object authorization.
- Never use weak fallback JWT/session secrets or `Math.random` for security tokens.
- Do not send credentials or one-time codes to analytics, model providers or error tracking.
- Do not claim MFA, SSO or passwordless login until implementation and tests prove it.

## Definition of done

- [ ] Current authentication and authorization architecture is documented.
- [ ] Login/session/recovery and protected-resource contracts are explicit.
- [ ] Abuse limits, cryptographic storage, expiry, rotation, revocation and audit behavior are verified.
- [ ] Cross-tenant, object-level, role-change, logout and replay tests pass.
- [ ] Configuration is validated at startup without exposing values.
- [ ] Provider-dependent or manual checks are marked NOT TESTED or BLOCKED.

## References

- `AGENTS.md`
- `doc-intelligence-agent-skills/docs/SECURITY.md`
- `doc-intelligence-agent-skills/docs/TEST_PLAN.md`
- `doc-intelligence-agent-skills/docs/WORKFLOWS.md`
- `doc-intelligence-agent-skills/docs/REPOSITORY_AUDIT.md`
