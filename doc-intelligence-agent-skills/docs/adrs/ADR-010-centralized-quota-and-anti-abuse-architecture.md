# ADR-010: Centralized Quota & Multi-Layer Anti-Abuse Architecture

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Backend Architect, Application Security Engineer, Tech Lead  

---

## 1. Context & Problem Statement
Guest access without mandatory login makes DocxCheck vulnerable to quota circumvention and denial-of-wallet attacks:
- Users clearing browser storage or cookies to reset quotas.
- Scripted bots flooding document uploads and expensive AI endpoints.
- Parallel burst requests attempting to race check-and-increment operations.
- IP changes via VPNs attempting to bypass IP-based throttles.

We require a multi-layered anti-abuse engine that cannot be reset by ordinary browser refresh or storage deletion.

---

## 2. Multi-Layer Defense Architecture

### Layer 1: Cryptographic User Identity & Durable Accounting
- Anonymous Supabase `auth.uid()` stored in secure `httpOnly` cookies.
- Server-side usage accounting in `usage_counters` table with atomic transactional increment:
  `UPDATE usage_counters SET count = count + 1 WHERE id = ... AND count < limit RETURNING ...`
- Concurrency-safe: Parallel requests cannot exceed the quota boundary.

### Layer 2: Browser Installation Signal
- Client generates a high-entropy random installation ID (`uuidv4`).
- Transmitted to the server and stored exclusively as a salted SHA-256 hash in `device_installation_signals`.
- Evaluated as a risk heuristic (flagging rapid new session generation from the same client context).

### Layer 3: Network & IP Protection
- Verified client IP extracted from trusted infrastructure headers (`x-vercel-ip`, `cf-connecting-ip`), rejecting untrusted spoofed `x-forwarded-for`.
- Privacy-preserving storage: IPs are stored only as HMAC-SHA256 hashes (`network_abuse_signals`).
- Network prefix grouping (`/24` for IPv4, `/48` for IPv6) prevents subnet rotation abuse.
- Graduated restriction model:
  1. *Normal:* Full guest quota.
  2. *Throttled:* Enforce artificial delay (2–5 seconds) on rapid bursts.
  3. *Bot Challenge:* Require Cloudflare Turnstile verification.
  4. *Account Requirement:* Require verified email login before further operations.

### Layer 4: Cloudflare Turnstile Bot Defense
- Seamless, privacy-friendly bot challenge required on suspicious patterns (rapid guest identity creation, repeated quota-hit requests).
- Backend validates Turnstile tokens directly with Cloudflare API before granting access.

### Layer 5: Ephemeral Guest Retention
- Guest documents, extracted pages, chunks, and embeddings automatically expire 24 hours after last activity.
- Background retention sweeper deletes expired records and purges private storage objects.

---

## 3. Decision
Adopt the 5-layer anti-abuse model implemented via PostgreSQL atomic transactions, HMAC IP hashing, and Cloudflare Turnstile verification.
