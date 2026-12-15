const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { QuotaEngine } = require('../src/services/quotaEngine');

describe('Centralized Quota Engine', () => {
  let engine;

  beforeEach(() => {
    engine = new QuotaEngine();
  });

  test('permits unrestricted guest uploads without daily cap blocks', async () => {
    const userId = 'guest_user_1';

    for (let i = 1; i <= 10; i++) {
      const res = await engine.enforceQuota(userId, 'guest', 'uploads', 1);
      assert.equal(res.allowed, true);
      assert.equal(res.currentCount, i);
    }
  });

  test('enforces 50 MB safety file size ceiling without upgrade wall', async () => {
    const userId = 'guest_user_2';

    // 15 MB file is allowed for guests
    const valid = await engine.enforceQuota(userId, 'guest', 'fileSize', 1, {
      fileSizeBytes: 15 * 1024 * 1024,
    });
    assert.equal(valid.allowed, true);

    // 60 MB file must be rejected with 413 safety ceiling
    await assert.rejects(async () => {
      await engine.enforceQuota(userId, 'guest', 'fileSize', 1, {
        fileSizeBytes: 60 * 1024 * 1024,
      });
    }, (err) => {
      assert.equal(err.code, 'FILE_SIZE_LIMIT_EXCEEDED');
      assert.equal(err.statusCode, 413);
      assert.equal(err.upgradeRequired, false);
      return true;
    });
  });

  test('enforces 1000-page safety ceiling per document without upgrade wall', async () => {
    const userId = 'guest_user_3';

    // 100 pages allowed for guests
    const valid = await engine.enforceQuota(userId, 'guest', 'pagesPerDoc', 1, {
      pageCount: 100,
    });
    assert.equal(valid.allowed, true);

    // 1200 pages rejected with 422 safety ceiling
    await assert.rejects(async () => {
      await engine.enforceQuota(userId, 'guest', 'pagesPerDoc', 1, {
        pageCount: 1200,
      });
    }, (err) => {
      assert.equal(err.code, 'PAGE_LIMIT_EXCEEDED');
      assert.equal(err.statusCode, 422);
      assert.equal(err.upgradeRequired, false);
      return true;
    });
  });

  test('registered accounts receive higher quotas', async () => {
    const registeredUser = 'reg_user_1';

    // Registered user can upload 15 documents (guest limit is 3)
    for (let i = 0; i < 15; i++) {
      const res = await engine.enforceQuota(registeredUser, 'registered_free', 'uploads', 1);
      assert.equal(res.allowed, true);
    }

    // 30 MB file allowed for registered (max is 50 MB)
    const validSize = await engine.enforceQuota(registeredUser, 'registered_free', 'fileSize', 1, {
      fileSizeBytes: 30 * 1024 * 1024,
    });
    assert.equal(validSize.allowed, true);
  });
});
