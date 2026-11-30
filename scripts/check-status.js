require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    statement_timeout: 15000,
  });

  const funcsRes = await pool.query(
    "SELECT proname FROM pg_proc WHERE proname IN ('check_and_increment_quota', 'claim_next_job', 'heartbeat_job', 'complete_job', 'purge_expired_guest_workspaces');"
  );
  console.log('Migration 3 functions present:', funcsRes.rows.map(r => r.proname));

  if (funcsRes.rows.length < 5) {
    console.log('Applying Migration 3 (20261129000003_quota_and_queue_functions.sql)...');
    const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261129000003_quota_and_queue_functions.sql'), 'utf8');
    await pool.query(sql);
    console.log('Migration 3 applied successfully!');
  } else {
    console.log('Migration 3 already fully applied.');
  }

  // Re-verify functions
  const verifyRes = await pool.query(
    "SELECT proname FROM pg_proc WHERE proname IN ('check_and_increment_quota', 'claim_next_job', 'heartbeat_job', 'complete_job', 'purge_expired_guest_workspaces');"
  );
  console.log('Verified functions in DB:', verifyRes.rows.map(r => r.proname));

  await pool.end();
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
