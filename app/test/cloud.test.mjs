import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { CHUNK } from '../lib/cloud.mjs';
import { cloudAt, fakeSupabase } from './support/fake-db.mjs';

const fresh = () => mkdtempSync(join(tmpdir(), 'cloud-'));
const write = (dir, path, bytes) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), bytes); };

test('whatever is on disk comes back byte for byte on an empty disk', async () => {
  const name = fc.stringMatching(/^[a-z0-9]{1,8}\.(json|jpg|mp4)$/);
  const file = fc.tuple(fc.constantFrom('', 'jobs/a1/', 'people/'), name, fc.uint8Array({ maxLength: 200 }));
  await fc.assert(fc.asyncProperty(fc.array(file, { maxLength: 6 }), async (files) => {
    const db = fakeSupabase(), from = fresh(), to = fresh();
    const wanted = new Map(files.map(([d, n, b]) => [d + n, Buffer.from(b)]));
    for (const [p, b] of wanted) write(from, p, b);
    await cloudAt(from, db).sync();
    assert.equal(await cloudAt(to, db).restore(), wanted.size);
    for (const [p, b] of wanted) assert.deepEqual(readFileSync(join(to, p)), b);
  }), { numRuns: 25 });
});

test('a video bigger than one document is cut up and joined again', async () => {
  const db = fakeSupabase(), from = fresh(), to = fresh();
  const video = Buffer.alloc(CHUNK * 2 + 5, 7);
  write(from, 'jobs/a/video.mp4', video);
  await cloudAt(from, db).sync();
  assert.equal(db.docs.size, 3);
  await cloudAt(to, db).restore();
  assert.ok(readFileSync(join(to, 'jobs/a/video.mp4')).equals(video));
});

test('only what changed is written, and a half-written update is never restored', async () => {
  const db = fakeSupabase(), from = fresh();
  write(from, 'spend.json', '[]');
  write(from, 'big.bin', Buffer.alloc(CHUNK + 1, 1));
  write(from, 'x.tmp', 'partial');
  const cloud = cloudAt(from, db);
  await cloud.sync();
  const first = db.state.writes;
  await cloud.sync();
  assert.equal(db.state.writes, first);

  write(from, 'big.bin', Buffer.alloc(CHUNK + 1, 2));
  db.state.failAfter = first + 1;
  await assert.rejects(cloud.sync(), /503/);
  const to = fresh();
  await cloudAt(to, db).restore();
  assert.ok(!existsSync(join(to, 'big.bin')), 'a mix of old and new pieces is left out');
  assert.equal(readFileSync(join(to, 'spend.json'), 'utf8'), '[]');

  db.state.failAfter = Infinity;
  await cloud.sync();
  await cloudAt(to, db).restore();
  assert.ok(readFileSync(join(to, 'big.bin')).equals(Buffer.alloc(CHUNK + 1, 2)));
});

test('a stored path can never write outside the data folder', async () => {
  const db = fakeSupabase(), to = fresh();
  db.docs.set('z', { path: '../escape.txt', i: 0, n: 1, v: 'x', data: '' });
  assert.equal(await cloudAt(to, db).restore(), 0);
  assert.ok(!existsSync(join(to, '..', 'escape.txt')));
});
