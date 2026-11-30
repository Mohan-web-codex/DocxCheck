require('dotenv').config();
const crypto = require('crypto');
const { getPool, closePool } = require('../src/db/pool');

async function main() {
  const pool = getPool();
  if (!pool) {
    throw new Error('PostgreSQL pool could not be initialized from DATABASE_URL.');
  }

  const client = await pool.connect();
  try {
    const userId = crypto.randomUUID();
    const q = 'INSERT INTO auth.users (id, role, aud, is_anonymous, created_at, updated_at, raw_user_meta_data) VALUES ($1, $2, $3, $4, NOW(), NOW(), $5) RETURNING id;';
    const r = await client.query(q, [userId, 'authenticated', 'authenticated', true, JSON.stringify({ is_guest: true })]);
    console.log('Successfully inserted into auth.users:', r.rows[0].id);

    const wsId = crypto.randomUUID();
    const wsQ = "INSERT INTO workspaces (id, name, owner_user_id, is_guest_workspace, expires_at) VALUES ($1, $2, $3, true, NOW() + interval '24 hours') RETURNING id;";
    const wsR = await client.query(wsQ, [wsId, 'Guest Workspace', userId]);
    console.log('Successfully inserted into workspaces:', wsR.rows[0].id);

    const wmQ = 'INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3) RETURNING id;';
    const wmR = await client.query(wmQ, [wsId, userId, 'owner']);
    console.log('Successfully inserted into workspace_members:', wmR.rows[0].id);

    const quotaQ = 'SELECT check_and_increment_quota($1, $2, $3, $4) as result;';
    const quotaR = await client.query(quotaQ, [userId, 'uploads', 1, 3]);
    console.log('Quota function result:', quotaR.rows[0].result);

    await client.query('DELETE FROM workspaces WHERE id = $1;', [wsId]);
    await client.query('DELETE FROM auth.users WHERE id = $1;', [userId]);
    console.log('Cleanup completed successfully!');
  } catch (err) {
    console.error('Error during test:', err.message);
  } finally {
    client.release();
    await closePool();
  }
}

main();
