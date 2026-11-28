const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { QuotaEngine } = require('../src/services/quotaEngine');

describe('Centralized Quota Engine', () => {
  let engine;

  beforeEach(() => {
    engine = new QuotaEngine();
  });

  test('permits guest uploads within policy limits (3 per day)', async () => {
    const userId = 'guest_user_1';
    
    // Upload 1, 2, 3 should succeed
    const res1 = await engine.enforceQuota(userId, 'guest', 'uploads', 1);
    assert.equal(res1.allowed, true);
    assert.equal(res1.currentCount, 1);
    assert.equal(res1.remaining, 2);

    const res2 = await engine.enforceQuota(userId, 'guest', 'uploads', 1);
    assert.equal(res2.currentCount, 2);

    const res3 = await engine.enforceQuota(userId, 'guest', 'uploads', 1);
    assert.equal(res3.currentCount, 3);
    assert.equal(res3.remaining, 0);

    // Upload 4 must fail with 429 GUEST_QUOTA_EXCEEDED
    await assert.rejects(async () => {
      await engine.enforceQuota(userId, 'guest', 'uploads', 1);
    }, (err) => {
      assert.equal(err.code, 'GUEST_QUOTA_EXCEEDED');
      assert.equal(err.statusCode, 429);
      assert.equal(err.upgradeRequired, true);
      assert.ok(err.resetAt);
      return true;
    });
  });

  test('enforces guest file size ceiling (10 MB)', async () => {
    const userId = 'guest_user_2';

    // 9 MB file is allowed
    const valid = await engine.enforceQuota(userId, 'guest', 'fileSize', 1, {
      fileSizeBytes: 9 * 1024 * 1024,
    });
    assert.equal(valid.allowed, true);

    // 15 MB file must be rejected with 413
    await assert.rejects(async () => {
      await engine.enforceQuota(userId, 'guest', 'fileSize', 1, {
        fileSizeBytes: 15 * 1024 * 1024,
      });
    }, (err) => {
      assert.equal(err.code, 'FILE_SIZE_LIMIT_EXCEEDED');
      assert.equal(err.statusCode, 413);
      assert.equal(err.upgradeRequired, true);
      return true;
    });
  });

  test('enforces guest page ceiling per document (40 pages)', async () => {
    const userId = 'guest_user_3';

    // 40 pages allowed
    const valid = await engine.enforceQuota(userId, 'guest', 'pagesPerDoc', 1, {
      pageCount: 40,
    });
    assert.equal(valid.allowed, true);

    // 50 pages rejected with 422
    await assert.rejects(async () => {
      await engine.enforceQuota(userId, 'guest', 'pagesPerDoc', 1, {
        pageCount: 50,
      });
    }, (err) => {
      assert.equal(err.code, 'PAGE_LIMIT_EXCEEDED');
      assert.equal(err.statusCode, 422);
      assert.equal(err.upgradeRequired, true);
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
