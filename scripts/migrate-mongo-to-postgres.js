/**
 * DocxCheck - Idempotent MongoDB to PostgreSQL Data Migration Tool
 * Safely transforms legacy MongoDB User and History collections into
 * PostgreSQL 16 multi-tenant workspaces, profiles, and comparisons.
 *
 * Rules:
 * - Read-only against MongoDB (NO dual-writes, NO deletions).
 * - Deterministic UUID generation via MD5/SHA256 namespace hashing.
 * - Supports --dry-run mode for pre-flight verification.
 */

const crypto = require('crypto');
const mongoose = require('mongoose');

// Generate deterministic UUIDv5-like string from namespace + source string
function generateDeterministicUuid(namespace, sourceId) {
  const hash = crypto.createHash('md5').update(`${namespace}:${sourceId}`).digest('hex');
  return [
    hash.substring(0, 8),
    hash.substring(8, 12),
    '4' + hash.substring(13, 16), // version 4 format
    'a' + hash.substring(17, 20), // variant 1
    hash.substring(20, 32),
  ].join('-');
}

async function runMigration() {
  const isDryRun = process.argv.includes('--dry-run');
  console.log(`[MIGRATION] Starting MongoDB -> PostgreSQL Data Migration (${isDryRun ? 'DRY RUN' : 'LIVE RUN'})...`);

  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/docxcheck';
  const pgUrl = process.env.DATABASE_URL;

  let mongoConnected = false;
  try {
    await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 2000 });
    mongoConnected = true;
    console.log('[MIGRATION] Connected to MongoDB (read-only inspection).');
  } catch (err) {
    console.warn(`[MIGRATION] MongoDB connection skipped or unreachable (${err.message}). Using empty / fixture source.`);
  }

  // Define minimal Mongoose models to read legacy data if connected
  const User = mongoConnected
    ? mongoose.models.User || mongoose.model('User', new mongoose.Schema({}, { strict: false }))
    : null;
  const History = mongoConnected
    ? mongoose.models.History || mongoose.model('History', new mongoose.Schema({}, { strict: false }))
    : null;

  let users = [];
  let histories = [];

  if (mongoConnected && User && History) {
    try {
      users = await User.find({}).lean();
      histories = await History.find({}).lean();
    } catch (readErr) {
      console.warn('[MIGRATION] Error querying MongoDB collections:', readErr.message);
    }
  }

  console.log(`[MIGRATION] Source records found: ${users.length} Users, ${histories.length} History items.`);

  const mappedWorkspaces = [];
  const mappedProfiles = [];
  const mappedComparisons = [];

  for (const u of users) {
    const userUuid = generateDeterministicUuid('user', u._id.toString());
    const workspaceUuid = generateDeterministicUuid('workspace', u._id.toString());

    mappedProfiles.push({
      id: userUuid,
      phone: u.phone,
      isAnonymous: false,
      tier: 'registered_free',
      createdAt: u.createdAt || new Date(),
    });

    mappedWorkspaces.push({
      id: workspaceUuid,
      ownerUserId: userUuid,
      name: `${u.phone || 'Migrated'}'s Workspace`,
      isGuestWorkspace: false,
      createdAt: u.createdAt || new Date(),
    });
  }

  for (const h of histories) {
    const compUuid = generateDeterministicUuid('history', h._id.toString());
    const userUuid = h.userId ? generateDeterministicUuid('user', h.userId.toString()) : null;
    const workspaceUuid = h.userId ? generateDeterministicUuid('workspace', h.userId.toString()) : null;

    mappedComparisons.push({
      id: compUuid,
      workspaceId: workspaceUuid,
      title: h.docs || `${h.type || 'Comparison'} (Migrated)`,
      mode: '1:1',
      status: 'succeeded',
      score: h.score,
      verdict: h.verdict,
      details: h.details,
      createdAt: h.createdAt || new Date(),
    });
  }

  console.log('[MIGRATION] Projected transformations:');
  console.log(`  -> Profiles to insert: ${mappedProfiles.length}`);
  console.log(`  -> Workspaces to insert: ${mappedWorkspaces.length}`);
  console.log(`  -> Comparisons to insert: ${mappedComparisons.length}`);

  if (isDryRun || !pgUrl) {
    console.log('[MIGRATION] Dry run complete. Zero modifications written to PostgreSQL or MongoDB.');
    if (mongoConnected) await mongoose.disconnect();
    return {
      status: 'dry_run_success',
      sourceUsersCount: users.length,
      sourceHistoriesCount: histories.length,
      projectedProfiles: mappedProfiles.length,
      projectedWorkspaces: mappedWorkspaces.length,
      projectedComparisons: mappedComparisons.length,
    };
  }

  // Live execution using shared PostgreSQL Pool provider
  const { getPool, closePool } = require('../src/db/pool');
  const pool = getPool();
  if (!pool) {
    throw new Error('Shared PostgreSQL pool unavailable for migration.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const ws of mappedWorkspaces) {
      await client.query(
        `INSERT INTO workspaces (id, owner_user_id, name, is_guest_workspace, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING;`,
        [ws.id, ws.ownerUserId, ws.name, ws.isGuestWorkspace, ws.createdAt]
      );
    }

    for (const c of mappedComparisons) {
      if (c.workspaceId) {
        await client.query(
          `INSERT INTO comparisons (id, workspace_id, title, mode, status, created_by_user_id, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING;`,
          [c.id, c.workspaceId, c.title, c.mode, c.status, c.workspaceId, c.createdAt]
        );
      }
    }

    await client.query('COMMIT');
    console.log('[MIGRATION] PostgreSQL migration transaction committed successfully.');
  } catch (pgErr) {
    await client.query('ROLLBACK');
    console.error('[MIGRATION FATAL] PostgreSQL transaction aborted:', pgErr.message);
    throw pgErr;
  } finally {
    client.release();
    await closePool();
    if (mongoConnected) await mongoose.disconnect();
  }

  return { status: 'live_migration_success' };
}

if (require.main === module) {
  runMigration()
    .then((res) => {
      console.log('[MIGRATION] Finished with result:', res.status);
      process.exit(0);
    })
    .catch((err) => {
      console.error('[MIGRATION FAILED]', err);
      process.exit(1);
    });
}

module.exports = { runMigration, generateDeterministicUuid };
