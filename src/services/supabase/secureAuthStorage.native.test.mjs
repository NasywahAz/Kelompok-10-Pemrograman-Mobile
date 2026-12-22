import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  SecureAuthStorageError,
  createSecureAuthStorage,
} from './secureAuthStorage.native.ts';

const VALID_KEY_PATTERN = /^[A-Za-z0-9._-]+$/;
const utf8Encoder = new TextEncoder();

function utf8ByteLength(value) {
  return utf8Encoder.encode(value).byteLength;
}

function createInMemoryLegacyStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  const removedKeys = [];

  return {
    data,
    removedKeys,
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    removeItem(key) {
      removedKeys.push(key);
      data.delete(key);
    },
  };
}

function createInMemorySecureStorage(initial = {}, hooks = {}) {
  const data = new Map(Object.entries(initial));
  const operations = [];

  return {
    data,
    operations,
    async getItemAsync(key) {
      operations.push({ op: 'get', key });
      if (hooks.onGet) {
        const override = await hooks.onGet(key, data);
        if (override !== undefined) {
          return override;
        }
      }
      return data.has(key) ? data.get(key) : null;
    },
    async setItemAsync(key, value) {
      assert.match(key, VALID_KEY_PATTERN, `Invalid SecureStore key: ${key}`);
      operations.push({ op: 'set', key, byteLength: utf8ByteLength(value) });
      if (hooks.onSet) {
        const handled = await hooks.onSet(key, value, data);
        if (handled === true) {
          return;
        }
      }
      data.set(key, value);
    },
    async deleteItemAsync(key) {
      operations.push({ op: 'delete', key });
      if (hooks.onDelete) {
        const handled = await hooks.onDelete(key, data);
        if (handled === true) {
          return;
        }
      }
      data.delete(key);
    },
  };
}

function makeLargeSession(prefix = 'session') {
  return JSON.stringify({
    access_token: `${prefix}-access-${'a'.repeat(1900)}`,
    refresh_token: `${prefix}-refresh-${'b'.repeat(900)}`,
    token_type: 'bearer',
    expires_in: 3600,
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      user_metadata: {
        name: 'Pengguna Preloved \u{1F6CD}\uFE0F Jakarta \u65E5\u672C\u8A9E',
        note: 'kucing-lucu-\u00E9-\u{1F600}-'.repeat(80),
      },
    },
  });
}

test('stores and reads back small and empty values', async () => {
  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure);
  const key = 'sb-demo-auth-token';

  assert.equal(await storage.getItem(key), null);

  await storage.setItem(key, '{"ok":true}');
  assert.equal(await storage.getItem(key), '{"ok":true}');

  const metaKey = [...secure.data.keys()].find((entry) => entry.endsWith('.meta'));
  assert.ok(metaKey);
  const meta = JSON.parse(secure.data.get(metaKey));
  assert.equal(meta.v, 1);
  assert.equal(meta.count, 1);
  assert.equal(
    meta.sha256,
    createHash('sha256').update('{"ok":true}', 'utf8').digest('hex'),
  );

  await storage.setItem(key, '');
  assert.equal(await storage.getItem(key), '');
  assert.equal(
    JSON.parse(secure.data.get(metaKey)).sha256,
    createHash('sha256').update('', 'utf8').digest('hex'),
  );
  assert.equal(secure.data.size, 1);
});

test('chunks large multi-byte UTF-8 values safely below 2048 bytes and matches SHA-256', async () => {
  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure);
  const key = 'sb-demo-auth-token';
  const payload = makeLargeSession('large');

  assert.ok(utf8ByteLength(payload) > 4096);

  await storage.setItem(key, payload);
  const readBack = await storage.getItem(key);
  assert.equal(readBack, payload);

  const metaEntry = [...secure.data.entries()].find(([k]) => k.endsWith('.meta'));
  assert.ok(metaEntry);
  const meta = JSON.parse(metaEntry[1]);
  assert.ok(meta.count >= 3);
  assert.equal(
    meta.sha256,
    createHash('sha256').update(payload, 'utf8').digest('hex'),
  );

  for (const [storedKey, storedValue] of secure.data.entries()) {
    assert.match(storedKey, VALID_KEY_PATTERN);
    assert.ok(
      utf8ByteLength(storedValue) <= 1800,
      `Chunk exceeded safe byte limit: ${storedKey}`,
    );
    assert.equal(
      storedValue.isWellFormed(),
      true,
      `Chunk split a UTF-16 surrogate pair: ${storedKey}`,
    );
  }
});

test('replaces a large session with a smaller session and removes obsolete chunks', async () => {
  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure);
  const key = 'sb-demo-auth-token';

  await storage.setItem(key, makeLargeSession('old'));
  const previousKeys = [...secure.data.keys()];
  assert.ok(previousKeys.length >= 4);

  const smallValue = JSON.stringify({ access_token: 'small-token' });
  await storage.setItem(key, smallValue);

  assert.equal(await storage.getItem(key), smallValue);
  assert.equal(secure.data.size, 2); // 1 metadata + 1 chunk

  const metaKey = [...secure.data.keys()].find((entry) => entry.endsWith('.meta'));
  const oldChunkKeys = previousKeys.filter((entry) => entry !== metaKey);
  for (const oldKey of oldChunkKeys) {
    assert.equal(secure.data.has(oldKey), false);
  }
});

test('removeItem deletes metadata, all chunks, raw SecureStore key, and legacy storage key', async () => {
  const key = 'sb-demo-auth-token';
  const legacy = createInMemoryLegacyStorage({ [key]: 'legacy-copy' });
  const secure = createInMemorySecureStorage({ [key]: 'raw-copy' });
  const storage = createSecureAuthStorage(legacy, secure);

  await storage.setItem(key, makeLargeSession('remove'));
  assert.ok(secure.data.size >= 4);
  assert.equal(legacy.data.has(key), false);

  // Re-insert legacy and raw keys to prove removeItem cleans every location.
  legacy.data.set(key, 'legacy-stale');
  secure.data.set(key, 'raw-stale');

  await storage.removeItem(key);

  assert.equal(secure.data.size, 0);
  assert.equal(legacy.data.size, 0);
  assert.equal(await storage.getItem(key), null);
});

test('preserves previous session and rolls back uncommitted chunks on mid-write chunk failure', async () => {
  const key = 'sb-demo-auth-token';
  const initialSession = makeLargeSession('initial');
  const nextSession = makeLargeSession('next-secret-value');
  let failOnChunkSet = false;
  let chunkSetsDuringFailure = 0;

  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage(
    {},
    {
      onSet(storedKey) {
        if (failOnChunkSet && storedKey.includes('.c.')) {
          chunkSetsDuringFailure += 1;
          if (chunkSetsDuringFailure === 2) {
            throw new Error('simulated keystore write error');
          }
        }
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await storage.setItem(key, initialSession);
  const snapshotBeforeFailure = new Map(secure.data);

  failOnChunkSet = true;
  let caught;
  try {
    await storage.setItem(key, nextSession);
  } catch (error) {
    caught = error;
  }

  assert.ok(caught instanceof SecureAuthStorageError);
  assert.doesNotMatch(caught.message, /next-secret-value/);
  assert.deepEqual(secure.data, snapshotBeforeFailure);
  assert.equal(await storage.getItem(key), initialSession);
});

test('preserves previous session and rolls back uncommitted chunks on metadata verification failure', async () => {
  const key = 'sb-demo-auth-token';
  const initialSession = JSON.stringify({ access_token: 'initial-valid' });
  const nextSession = makeLargeSession('bad-meta-verify');
  let simulateBadMetaWrite = false;
  let corruptNextMetaRead = false;

  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage(
    {},
    {
      onGet(storedKey, data) {
        if (corruptNextMetaRead && storedKey.endsWith('.meta')) {
          corruptNextMetaRead = false;
          return JSON.stringify({ mismatched: true });
        }
        return data.has(storedKey) ? data.get(storedKey) : null;
      },
      onSet(storedKey, value, data) {
        if (simulateBadMetaWrite && storedKey.endsWith('.meta')) {
          // Simulate a failed/ignored metadata write while read-back differs.
          simulateBadMetaWrite = false;
          corruptNextMetaRead = true;
          return true;
        }
        data.set(storedKey, value);
        return true;
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await storage.setItem(key, initialSession);
  const snapshotBeforeFailure = new Map(secure.data);

  simulateBadMetaWrite = true;
  await assert.rejects(
    () => storage.setItem(key, nextSession),
    (error) =>
      error instanceof SecureAuthStorageError &&
      !error.message.includes('bad-meta-verify'),
  );

  assert.deepEqual(secure.data, snapshotBeforeFailure);
  assert.equal(await storage.getItem(key), initialSession);
});

test('rolls back uncommitted chunks on chunk read-back mismatch', async () => {
  const key = 'sb-demo-auth-token';
  const initialSession = JSON.stringify({ access_token: 'stable-session' });
  const nextSession = makeLargeSession('bad-chunk-verify');
  let corruptChunkReadOnce = false;

  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage(
    {},
    {
      onGet(storedKey, data) {
        if (corruptChunkReadOnce && storedKey.includes('.c.')) {
          corruptChunkReadOnce = false;
          return 'corrupted-read-back';
        }
        return data.has(storedKey) ? data.get(storedKey) : null;
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await storage.setItem(key, initialSession);
  const snapshotBeforeFailure = new Map(secure.data);

  corruptChunkReadOnce = true;
  await assert.rejects(
    () => storage.setItem(key, nextSession),
    (error) =>
      error instanceof SecureAuthStorageError &&
      !error.message.includes('bad-chunk-verify'),
  );

  assert.deepEqual(secure.data, snapshotBeforeFailure);
  assert.equal(await storage.getItem(key), initialSession);
});

test('keeps new generation chunks when metadata write actually committed before throwing', async () => {
  const key = 'sb-demo-auth-token';
  const nextSession = makeLargeSession('committed-then-threw');
  let throwAfterMetaCommit = true;

  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage(
    {},
    {
      onSet(storedKey, value, data) {
        data.set(storedKey, value);
        if (throwAfterMetaCommit && storedKey.endsWith('.meta')) {
          throwAfterMetaCommit = false;
          throw new Error('post-commit IPC error');
        }
        return true;
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await assert.rejects(
    () => storage.setItem(key, nextSession),
    SecureAuthStorageError,
  );

  // Because metadata actually committed, chunks were not rolled back.
  assert.equal(await storage.getItem(key), nextSession);
});

test('removeItem cleans corrupt metadata and surfaces delete errors', async () => {
  const key = 'sb-demo-auth-token';
  const legacy = createInMemoryLegacyStorage({ [key]: 'legacy-copy' });
  const secure = createInMemorySecureStorage({ [key]: 'raw-copy' });
  const storage = createSecureAuthStorage(legacy, secure);

  await storage.setItem(key, '{"ok":true}');
  const metaKey = [...secure.data.keys()].find((entry) => entry.endsWith('.meta'));
  secure.data.set(metaKey, '{corrupt');
  secure.data.set(key, 'raw-copy');
  legacy.data.set(key, 'legacy-copy');

  await storage.removeItem(key);
  assert.equal(secure.data.has(metaKey), false);
  assert.equal(secure.data.has(key), false);
  assert.equal(legacy.data.has(key), false);

  let failDelete = true;
  const failingSecure = createInMemorySecureStorage(
    {},
    {
      onDelete(storedKey) {
        if (failDelete && storedKey.endsWith('.meta')) {
          throw new Error('delete denied');
        }
      },
    },
  );
  const failingStorage = createSecureAuthStorage(legacy, failingSecure);
  await assert.rejects(() => failingStorage.removeItem(key), SecureAuthStorageError);
  failDelete = false;
});

test('migrates raw unchunked SecureStore value and deletes legacy copies only after verification', async () => {
  const key = 'sb-demo-auth-token';
  const rawSession = makeLargeSession('raw-unchunked');
  let failMigrationWrite = true;

  const legacy = createInMemoryLegacyStorage({ [key]: '{"access_token":"older-sqlite"}' });
  const secure = createInMemorySecureStorage(
    { [key]: rawSession },
    {
      onSet(storedKey) {
        if (failMigrationWrite && storedKey.includes('.c.')) {
          throw new Error('migration write interrupted');
        }
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);

  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      !error.message.includes('raw-unchunked'),
  );
  // Raw unchunked SecureStore and SQLite legacy copies remain intact on failure.
  assert.equal(secure.data.get(key), rawSession);
  assert.equal(legacy.data.has(key), true);

  failMigrationWrite = false;
  const migrated = await storage.getItem(key);
  assert.equal(migrated, rawSession);
  assert.equal(secure.data.has(key), false);
  assert.equal(legacy.data.has(key), false);
  assert.ok([...secure.data.keys()].some((k) => k.endsWith('.meta')));
});

test('migrates legacy SQLite localStorage value and keeps it intact if migration fails', async () => {
  const key = 'sb-demo-auth-token';
  const legacySession = makeLargeSession('sqlite-legacy');
  let failMigrationMeta = true;

  const legacy = createInMemoryLegacyStorage({ [key]: legacySession });
  const secure = createInMemorySecureStorage(
    {},
    {
      onSet(storedKey) {
        if (failMigrationMeta && storedKey.endsWith('.meta')) {
          throw new Error('meta write failed');
        }
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);

  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      !error.message.includes('sqlite-legacy'),
  );
  assert.equal(legacy.data.get(key), legacySession);
  assert.equal(secure.data.size, 0);

  failMigrationMeta = false;
  const migrated = await storage.getItem(key);
  assert.equal(migrated, legacySession);
  assert.equal(legacy.data.has(key), false);
  assert.ok([...secure.data.keys()].some((k) => k.endsWith('.meta')));
});

test('never returns a partial session when metadata or chunks are corrupted or missing', async () => {
  const key = 'sb-demo-auth-token';
  const session = makeLargeSession('integrity');
  const legacy = createInMemoryLegacyStorage({ [key]: 'stale-legacy-do-not-delete' });
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure);

  await storage.setItem(key, session);
  // Restore legacy entry to confirm corruption paths never delete legacy data.
  legacy.data.set(key, 'stale-legacy-do-not-delete');

  const metaKey = [...secure.data.keys()].find((entry) => entry.endsWith('.meta'));
  const chunkKeys = [...secure.data.keys()].filter((entry) => entry.includes('.c.'));
  assert.ok(metaKey);
  assert.ok(chunkKeys.length >= 2);

  // Missing chunk
  const removedChunkKey = chunkKeys[1];
  const removedChunkValue = secure.data.get(removedChunkKey);
  secure.data.delete(removedChunkKey);
  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      /incomplete/i.test(error.message),
  );
  assert.equal(legacy.data.get(key), 'stale-legacy-do-not-delete');

  // Corrupted chunk content (same length, altered byte)
  secure.data.set(
    removedChunkKey,
    (removedChunkValue[0] === 'x' ? 'y' : 'x') + removedChunkValue.slice(1),
  );
  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      /integrity/i.test(error.message),
  );
  assert.equal(legacy.data.get(key), 'stale-legacy-do-not-delete');

  // Corrupted metadata JSON
  secure.data.set(metaKey, '{invalid-json');
  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      /metadata/i.test(error.message),
  );
  assert.equal(legacy.data.get(key), 'stale-legacy-do-not-delete');
});

test('isolates different logical keys without collisions or overwrites', async () => {
  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure, { maxChunkBytes: 16 });

  const entries = [
    ['sb-proj-auth-token', 'token-payload-alpha-1234567890'],
    ['sb-proj-auth-token-code-verifier', 'verifier-payload-beta-0987654321'],
    ['foo-bar', 'dash-key-value'],
    ['foo_bar', 'underscore-key-value'],
    ['key:with/special chars', 'special-key-value'],
  ];

  for (const [k, v] of entries) {
    await storage.setItem(k, v);
  }

  for (const [k, v] of entries) {
    assert.equal(await storage.getItem(k), v);
  }

  await storage.removeItem('foo-bar');
  assert.equal(await storage.getItem('foo-bar'), null);
  assert.equal(await storage.getItem('foo_bar'), 'underscore-key-value');
  assert.equal(
    await storage.getItem('sb-proj-auth-token'),
    'token-payload-alpha-1234567890',
  );
  assert.equal(
    await storage.getItem('sb-proj-auth-token-code-verifier'),
    'verifier-payload-beta-0987654321',
  );
  assert.equal(
    await storage.getItem('key:with/special chars'),
    'special-key-value',
  );
});

test('serializes concurrent operations on the same key and matches Node SHA-256 on edge inputs', async () => {
  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure, { maxChunkBytes: 12 });
  const key = 'sb-concurrent-auth-token';

  await Promise.all([
    storage.setItem(key, 'first-value-longer-than-12-bytes'),
    storage.setItem(key, 'second-value-longer-than-12-bytes'),
  ]);

  assert.equal(await storage.getItem(key), 'second-value-longer-than-12-bytes');

  const edgeValue = 'a\u00E9\u4E2D\u{1F680}b';
  await storage.setItem(key, edgeValue);
  assert.equal(await storage.getItem(key), edgeValue);

  const metaEntry = [...secure.data.entries()].find(([k]) => k.endsWith('.meta'));
  const expectedPrefix = `sbauth.v1.${createHash('sha256').update(key, 'utf8').digest('hex')}.meta`;
  assert.equal(metaEntry[0], expectedPrefix);
  assert.equal(
    JSON.parse(metaEntry[1]).sha256,
    createHash('sha256').update(edgeValue, 'utf8').digest('hex'),
  );
});

test('returns valid chunked session even when legacy cleanup fails and retries cleanup later', async () => {
  const key = 'sb-demo-auth-token';
  const session = makeLargeSession('valid-chunked');
  let failLegacyRemove = false;
  let failRawSecureDelete = false;

  const legacyData = new Map();
  const legacy = {
    getItem(k) {
      return legacyData.has(k) ? legacyData.get(k) : null;
    },
    removeItem(k) {
      if (failLegacyRemove) {
        throw new Error('sqlite busy');
      }
      legacyData.delete(k);
    },
  };

  const secure = createInMemorySecureStorage(
    {},
    {
      onDelete(storedKey) {
        if (failRawSecureDelete && storedKey === key) {
          throw new Error('keystore delete failed');
        }
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await storage.setItem(key, session);

  // Re-insert both legacy copies and enable deletion failures to simulate
  // leftovers from an earlier incomplete cleanup.
  legacyData.set(key, 'legacy-sqlite-copy');
  secure.data.set(key, 'legacy-raw-copy');
  failLegacyRemove = true;
  failRawSecureDelete = true;

  // Both legacy deletions fail, yet the valid chunked session is still returned
  // and both legacy entries remain available for future cleanup.
  assert.equal(await storage.getItem(key), session);
  assert.equal(legacyData.get(key), 'legacy-sqlite-copy');
  assert.equal(secure.data.get(key), 'legacy-raw-copy');

  // When only raw SecureStore delete fails, SQLite legacy cleanup still runs independently.
  failLegacyRemove = false;
  assert.equal(await storage.getItem(key), session);
  assert.equal(legacyData.has(key), false);
  assert.equal(secure.data.get(key), 'legacy-raw-copy');

  // Once raw SecureStore deletion recovers, the remaining legacy copy is cleaned up.
  failRawSecureDelete = false;
  assert.equal(await storage.getItem(key), session);
  assert.equal(secure.data.has(key), false);
});

test('keeps migrated chunked session readable if legacy deletion fails after verification', async () => {
  const key = 'sb-demo-auth-token';
  const legacySession = makeLargeSession('migrated-sqlite');
  let failLegacyRemove = true;

  const legacyData = new Map([[key, legacySession]]);
  const legacy = {
    getItem(k) {
      return legacyData.has(k) ? legacyData.get(k) : null;
    },
    removeItem(k) {
      if (failLegacyRemove) {
        throw new Error('sqlite remove failed');
      }
      legacyData.delete(k);
    },
  };

  const secure = createInMemorySecureStorage();
  const storage = createSecureAuthStorage(legacy, secure);

  assert.equal(await storage.getItem(key), legacySession);
  assert.equal(legacyData.get(key), legacySession);
  assert.ok([...secure.data.keys()].some((entry) => entry.endsWith('.meta')));

  failLegacyRemove = false;
  assert.equal(await storage.getItem(key), legacySession);
  assert.equal(legacyData.has(key), false);
});

test('still rejects chunk read errors, corrupt metadata, and mismatched hashes', async () => {
  const key = 'sb-demo-auth-token';
  const session = makeLargeSession('strict-errors');
  let failChunkRead = false;

  const legacy = createInMemoryLegacyStorage();
  const secure = createInMemorySecureStorage(
    {},
    {
      onGet(storedKey, data) {
        if (failChunkRead && storedKey.includes('.c.')) {
          throw new Error('keystore read failed');
        }
        return data.has(storedKey) ? data.get(storedKey) : null;
      },
    },
  );

  const storage = createSecureAuthStorage(legacy, secure);
  await storage.setItem(key, session);
  legacy.data.set(key, 'legacy-preserved-on-error');

  // Chunk read error propagates and does not delete legacy data.
  failChunkRead = true;
  await assert.rejects(() => storage.getItem(key), /keystore read failed/);
  assert.equal(legacy.data.get(key), 'legacy-preserved-on-error');
  failChunkRead = false;

  // Hash mismatch in metadata is rejected and does not delete legacy data.
  const metaKey = [...secure.data.keys()].find((entry) => entry.endsWith('.meta'));
  const originalMeta = JSON.parse(secure.data.get(metaKey));
  secure.data.set(
    metaKey,
    JSON.stringify({ ...originalMeta, sha256: '0'.repeat(64) }),
  );
  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      /integrity/i.test(error.message),
  );
  assert.equal(legacy.data.get(key), 'legacy-preserved-on-error');

  // Corrupt metadata JSON is rejected and does not delete legacy data.
  secure.data.set(metaKey, '{broken');
  await assert.rejects(
    () => storage.getItem(key),
    (error) =>
      error instanceof SecureAuthStorageError &&
      /metadata/i.test(error.message),
  );
  assert.equal(legacy.data.get(key), 'legacy-preserved-on-error');
});
