---
name: authentication-authorization
description: Use for app login, OTP/password flows, sessions, MFA, workspace membership, roles and object-level authorization.
scope:
  - authentication and session lifecycle
  - workspace membership, roles, permissions and protected-resource access
trigger_rules:
  - Read before changing login, OTP, password, session, MFA, SSO, membership, roles or authorization.
  - Use with secrets-configuration, api-contracts, document-security and document-testing.
canonical: doc-intelligence-agent-skills/.agent/skills/authentication-authorization/SKILL.md
---

# Authentication & Authorization

Read the canonical skill, root `AGENTS.md`, and the relevant implementation before acting. This covers product login and access control; GitHub access credentials are never stored here.

## Mandatory workflow

1. Inspect the actual provider and session/token implementation.
2. Define login, recovery, logout, expiry, revocation, roles, workspace scope and safe 401/403/404 behavior.
3. Enforce server-side object authorization and abuse controls.
4. Test replay, brute force, enumeration, session theft, role changes and cross-workspace access.
5. Verify logs contain no credentials, OTPs, tokens or document content.
