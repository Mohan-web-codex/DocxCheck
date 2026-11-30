require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { getPool, closePool } = require('../src/db/pool');

async function main() {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL pool could not be initialized from DATABASE_URL.');
  }

  try {
    const funcsRes = await pool.query(
      "SELECT proname FROM pg_proc WHERE proname IN ('check_and_increment_quota', 'claim_next_job', 'heartbeat_job', 'complete_job', 'purge_expired_guest_workspaces');"
    );
    console.log('Migration 3 functions present:', funcsRes.rows.map((r) => r.proname));

    if (funcsRes.rows.length < 5) {
      console.log('Applying Migration 3 (20261129000003_quota_and_queue_functions.sql)...');
      const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', '20261129000003_quota_and_queue_functions.sql'), 'utf8');
      await pool.query(sql);
      console.log('Migration 3 applied successfully!');
    } else {
      console.log('Migration 3 already fully applied.');
    }

    const verifyRes = await pool.query(
      "SELECT proname FROM pg_proc WHERE proname IN ('check_and_increment_quota', 'claim_next_job', 'heartbeat_job', 'complete_job', 'purge_expired_guest_workspaces');"
    );
    console.log('Verified functions in DB:', verifyRes.rows.map((r) => r.proname));
  } finally {
    await closePool();
  }
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
