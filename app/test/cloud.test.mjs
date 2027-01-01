import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { CHUNK } from '../lib/cloud.mjs';
import { cloudAt, fakeSupabase } from './support/fake-db.mjs';
import { tempDir } from './support/tmp.mjs';

const fresh = () => tempDir('cloud-');
const write = (dir, path, bytes) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), bytes); };

test('whatever is on disk comes back byte for byte on an empty disk', async () => {
  const name = fc.stringMatching(/^[a-z0-9]{1,8}\.(json|jpg|mp4)$/);
  const file = fc.tuple(fc.constantFrom('', 'jobs/a1/', 'people/'), name, fc.uint8Array({ maxLength: 200 }));
  await fc.assert(fc.asyncProperty(fc.array(file, { maxLength: 6 }), async (files) => {
    const db = fakeSupabase(), from = fresh(), to = fresh();
    const wanted = new Map(files.map(([d, n, b]) => [d + n, Buffer.from(b)]));
    for (const [p, b] of wanted) write(from, p, b);
    await cloudAt(from, db).sync();
    const cloud = cloudAt(to, db);
    await cloud.restore();
    await cloud.need(...wanted.keys());
    for (const [p, b] of wanted) assert.deepEqual(readFileSync(join(to, p)), b);
  }), { numRuns: 25 });
});

test('a video bigger than one document is cut up and joined again', async () => {
  const db = fakeSupabase(), from = fresh(), to = fresh();
  const video = Buffer.alloc(CHUNK * 2 + 5, 7);
  write(from, 'jobs/a/video.mp4', video);
  await cloudAt(from, db).sync();
  assert.equal(db.docs.size, 3);
  const cloud = cloudAt(to, db);
  await cloud.restore();
  await cloud.need('jobs/a/video.mp4');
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
  assert.deepEqual(await cloudAt(to, db).restore(), { now: 0, later: 0 });
  assert.ok(!existsSync(join(to, '..', 'escape.txt')));
});

test('a start reads the records only, and a picture or film arrives when it is asked for, once', async () => {
  const db = fakeSupabase(), from = fresh(), to = fresh();
  write(from, 'jobs/a/job.json', '{"id":"a"}');
  write(from, 'jobs/a/sheet.jpg', Buffer.alloc(10, 1));
  write(from, 'jobs/a/video.mp4', Buffer.alloc(CHUNK + 1, 2));
  write(from, 'jobs/b/sheet.jpg', Buffer.alloc(10, 3));
  write(from, 'people/p.jpg', Buffer.alloc(10, 4));
  await cloudAt(from, db).sync();

  const cloud = cloudAt(to, db);
  assert.deepEqual(await cloud.restore(), { now: 2, later: 3 });
  assert.equal(db.state.reads, 2);
  assert.ok(existsSync(join(to, 'jobs/a/job.json')) && existsSync(join(to, 'people/p.jpg')));
  assert.ok(!existsSync(join(to, 'jobs/a/sheet.jpg')));

  await cloud.need('jobs/a/');
  assert.ok(existsSync(join(to, 'jobs/a/sheet.jpg')));
  assert.ok(!existsSync(join(to, 'jobs/a/video.mp4')) && !existsSync(join(to, 'jobs/b/sheet.jpg')), 'only the pictures of that video');
  await Promise.all([cloud.need('jobs/a/video.mp4'), cloud.need('jobs/a/video.mp4')]);
  await cloud.need('jobs/a/video.mp4', 'jobs/none.jpg');
  assert.equal(db.state.reads, 5);

  const writes = db.state.writes;
  await cloud.sync();
  assert.equal(db.state.writes, writes, 'what was only read back is not written again, and what was not read is left alone');
  assert.equal(db.docs.size, 6);
});
