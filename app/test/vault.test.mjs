import test from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seal, open } from '../lib/vault.mjs';
import { addKey, createAccess } from '../lib/access.mjs';
import { createApp } from '../server.mjs';

const secrets = { OPENROUTER_API_KEY: 'sk-or-test-value', DB_SECRET: 'db-test-value' };

test('only the key that locked the secrets opens them, and no secret is readable in the file', () => {
  fc.assert(fc.property(fc.string({ minLength: 8 }), fc.string({ minLength: 8 }), (key, other) => {
    fc.pre(key.trim() !== other.trim());
    const locked = seal(secrets, key);
    assert.deepEqual(open(locked, key), secrets);
    assert.equal(open(locked, other), null);
    // The fingerprint published in hosted-keys.json must not open it either.
    assert.equal(open(locked, createHash('sha256').update(key).digest('hex')), null);
    for (const value of Object.values(secrets)) assert.ok(!locked.includes(value));
  }), { numRuns: 10 });
  assert.equal(open('not json', 'x'), null);
  const bent = JSON.parse(seal(secrets, 'k'));
  bent.tag = Buffer.from(bent.tag, 'base64').subarray(0, 4).toString('base64');
  assert.equal(open(JSON.stringify(bent), 'k'), null, 'a shortened tag is refused');
});

test('sign-in opens the locked studio once, and hands out no cookie when that fails', async (t) => {
  const file = join(mkdtempSync(join(tmpdir(), 'vault-')), 'keys.json');
  const admin = addKey(file, 'Admin'), code = addKey(file, 'Code', 1);
  const tried = [];
  const unlock = async (key) => {
    tried.push(key);
    if (key !== admin) throw Object.assign(new Error('Sign in with the admin key first.'), { status: 503 });
  };
  const app = createApp({ studio: {}, demo: 'none', access: createAccess({ file }), unlock });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const origin = `http://127.0.0.1:${app.address().port}`;
  const enter = (key) => fetch(`${origin}/api/enter`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ key }) });
  assert.equal((await enter('wrong')).status, 401);
  assert.deepEqual(tried, [], 'a wrong key never reaches the lock');
  const early = await enter(code);
  assert.equal(early.status, 503);
  assert.equal(early.headers.get('set-cookie'), null);
  assert.ok((await enter(admin)).headers.get('set-cookie'));
});

test('a committed locked file is locked with a key on the list', { skip: !existsSync(new URL('../secrets.locked.json', import.meta.url)) || !existsSync(new URL('../data/my-keys.txt', import.meta.url)) }, () => {
  const locked = readFileSync(new URL('../secrets.locked.json', import.meta.url), 'utf8');
  const admins = JSON.parse(readFileSync(new URL('../hosted-keys.json', import.meta.url), 'utf8')).filter((k) => k.videos == null).map((k) => k.hash);
  const keys = readFileSync(new URL('../data/my-keys.txt', import.meta.url), 'utf8').match(/ugc-[\w-]{16}/g) ?? [];
  assert.ok(keys.some((k) => admins.includes(createHash('sha256').update(k).digest('hex')) && open(locked, k)), 'run npm run lock-secrets');
});
