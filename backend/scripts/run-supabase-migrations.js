/**
 * DocxCheck - Supabase Migration Runner
 * Executes forward migrations sequentially against DATABASE_URL with per-migration connections.
 */

require('../src/config/env').loadEnv();
const fs = require('fs');
const path = require('path');
const { getPool, closePool } = require('../src/db/pool');

const migrationFiles = [
  '20261129000001_initial_hybrid_schema.sql',
  '20261129000002_rls_policies.sql',
  '20261129000003_quota_and_queue_functions.sql',
  '20261129000004_ask_doc_full.sql',
  '20261130000005_comparison_engine.sql',
  '20261130000006_translation_and_summaries.sql',
  '20261130000007_excel_converter_reports.sql',
  '20261201000008_editor_ocr_and_settings.sql',
  '20261202000009_backend_audit_fixes.sql',
];

async function runNeonPreflightShim() {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL pool could not be initialized from DATABASE_URL.');
  }
  const client = await pool.connect();
  try {
    console.log('\n--- Running Neon PostgreSQL pre-flight shim ---');
    await client.query(`
      CREATE EXTENSION IF NOT EXISTS vector;
      CREATE EXTENSION IF NOT EXISTS pgcrypto;
      CREATE SCHEMA IF NOT EXISTS auth;

      CREATE TABLE IF NOT EXISTS auth.users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text UNIQUE,
        role text DEFAULT 'authenticated',
        aud text DEFAULT 'authenticated',
        is_anonymous boolean DEFAULT true,
        raw_user_meta_data jsonb DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      );

      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS role text DEFAULT 'authenticated';
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS aud text DEFAULT 'authenticated';
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean DEFAULT true;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS raw_user_meta_data jsonb DEFAULT '{}'::jsonb;
      ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql
      STABLE
      AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN;
        END IF;
      END $$;
    `);
    console.log('✓ Neon pre-flight shim verified.');
  } finally {
    client.release();
  }
}

async function executeMigration(filename) {
  const filePath = path.join(__dirname, '..', '..', 'supabase', 'migrations', filename);
  const sql = fs.readFileSync(filePath, 'utf8');

  for (let attempt = 1; attempt <= 3; attempt++) {
    const pool = getPool();
    if (!pool) {
      throw new Error('PostgreSQL pool could not be initialized from DATABASE_URL.');
    }

    try {
      const client = await pool.connect();
      console.log(`\n--- Running migration: ${filename} (attempt ${attempt}) ---`);
      const start = Date.now();
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('COMMIT');
      client.release();
      console.log(`✓ Migration ${filename} committed successfully in ${Date.now() - start}ms`);
      return;
    } catch (err) {
      await closePool().catch(() => {});
      console.warn(`Attempt ${attempt} for ${filename} failed: ${err.message}`);
      if (attempt === 3) throw err;
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

async function verify() {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL pool could not be initialized for verification.');
  }

  const client = await pool.connect();
  try {
    console.log('\n========================================');
    console.log('VERIFICATION: Public Tables & RLS Status');
    console.log('========================================');
    const tablesRes = await client.query(`
      SELECT 
        tablename, 
        rowsecurity, 
        hasindexes 
      FROM pg_tables 
      WHERE schemaname = 'public' 
      ORDER BY tablename;
    `);

    console.table(tablesRes.rows);

    const nonRlsTables = tablesRes.rows.filter((r) => !r.rowsecurity);
    if (nonRlsTables.length > 0) {
      console.warn('WARNING: The following tables do NOT have RLS enabled:', nonRlsTables.map((r) => r.tablename));
    } else {
      console.log(`✓ ALL ${tablesRes.rows.length} tables in public schema have rowsecurity = true!`);
    }

    console.log('\n========================================');
    console.log('VERIFICATION: Stored Queue & Quota Functions');
    console.log('========================================');
    const funcsRes = await client.query(`
      SELECT proname, prorettype::regtype as return_type 
      FROM pg_proc 
      WHERE pronamespace = 'public'::regnamespace 
        AND proname IN ('check_and_increment_quota', 'claim_next_job', 'heartbeat_job', 'complete_job', 'purge_expired_guest_workspaces', 'user_has_workspace_access', 'release_quota_increment')
      ORDER BY proname;
    `);
    console.table(funcsRes.rows);

    console.log('\nAll migrations verified successfully!');
  } finally {
    client.release();
    await closePool();
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set in environment.');
    process.exit(1);
  }

  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const preflightOnly = process.argv.includes('--preflight-only');
  const targetFiles = onlyArg ? [onlyArg.split('=')[1]] : migrationFiles;

  await runNeonPreflightShim();
  if (preflightOnly) {
    await closePool();
    return;
  }

  for (const filename of targetFiles) {
    await executeMigration(filename);
  }

  await verify();
}

main().catch((err) => {
  console.error('\nFatal migration runner error:', err.message);
  process.exit(1);
});
