# ADR-012: PostgreSQL Row-Level Security (RLS) for Guest & Account Isolation

**Status:** APPROVED  
**Date:** 2026-11-28  
**Deciders:** Principal Backend Architect, Database Engineer, Application Security Engineer  

---

## 1. Context & Problem Statement
DocxCheck serves both anonymous guest users and registered accounts within the same multi-tenant PostgreSQL database.
Without rigorous, defense-in-depth isolation at the database level:
- Application bugs or missing WHERE clauses could expose sensitive legal/medical documents across tenants.
- An attacker guessing or manipulating UUIDs (IDOR/BOLA) could read other users' documents, comparisons, or chats.

---

## 2. Decision
Enable and enforce **PostgreSQL Row-Level Security (RLS) across every user-data table**:
1. **Universal RLS Activation:**
   `ALTER TABLE <table_name> ENABLE ROW LEVEL SECURITY;` on all tables (`workspaces`, `documents`, `document_versions`, `document_chunks`, `comparisons`, `matching_passages`, `chat_sessions`, `chat_messages`, `exports`, `usage_counters`, etc.).
2. **Tenant Scoping via `auth.uid()`:**
   Policies verify that the current executing JWT subject (`auth.uid()`) is either:
   - The direct owner of the workspace (`owner_user_id = auth.uid()`), OR
   - An active member in `workspace_members` with sufficient role permissions.
3. **Anonymous vs Registered Role Distinction:**
   Supabase Anonymous Auth issues tokens under the `authenticated` role with JWT claim `(auth.jwt() ->> 'is_anonymous')::boolean = true`.
   RLS policies distinguish guest capabilities:
   - Guests are restricted to reading and writing their own ephemeral workspace (`auth.uid() = owner_user_id`).
   - Guest accounts cannot access multi-user workspace sharing or organizational collaboration features until converted to registered accounts.
4. **Service Role Bypass for Background Workers:**
   Background workers execute with the internal `service_role` or dedicated worker role to manage asynchronous jobs, run cross-chunk alignments, and execute scheduled guest retention cleanup.

---

## 3. Security Impact
- Comprehensive defense-in-depth against IDOR, BOLA, and data leakage.
- Even if an API route handler omits an explicit tenant filter, PostgreSQL blocks unauthorized reads or writes automatically.
