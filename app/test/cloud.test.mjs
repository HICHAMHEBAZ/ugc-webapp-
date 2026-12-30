import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createCloud, CHUNK } from '../lib/cloud.mjs';

const fresh = () => mkdtempSync(join(tmpdir(), 'cloud-'));
/** A stand-in for the two Google addresses, with pages of two documents so paging is used. */
function fakeGoogle() {
  const docs = new Map();
  const state = { writes: 0, failAfter: Infinity };
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host === 'identitytoolkit.googleapis.com') return json({ idToken: 't', expiresIn: '3600' });
    assert.equal(init.headers.authorization, 'Bearer t');
    if (init.method === 'PATCH') {
      if (state.writes++ >= state.failAfter) return json({ error: 'down' }, 503);
      docs.set(u.pathname.split('/').pop(), JSON.parse(init.body));
      return json({});
    }
    const all = [...docs.values()], at = Number(u.searchParams.get('pageToken') ?? 0);
    return json({ documents: all.slice(at, at + 2), ...(at + 2 < all.length ? { nextPageToken: String(at + 2) } : {}) });
  };
  return { docs, state, fetchFn };
}
const cloudAt = (dir, google) => createCloud({ apiKey: 'k', projectId: 'p', email: 'e', password: 'x', dir, fetchFn: google.fetchFn });
const write = (dir, path, bytes) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), bytes); };

test('whatever is on disk comes back byte for byte on an empty disk', async () => {
  const name = fc.stringMatching(/^[a-z0-9]{1,8}\.(json|jpg|mp4)$/);
  const file = fc.tuple(fc.constantFrom('', 'jobs/a1/', 'people/'), name, fc.uint8Array({ maxLength: 200 }));
  await fc.assert(fc.asyncProperty(fc.array(file, { maxLength: 6 }), async (files) => {
    const google = fakeGoogle(), from = fresh(), to = fresh();
    const wanted = new Map(files.map(([d, n, b]) => [d + n, Buffer.from(b)]));
    for (const [p, b] of wanted) write(from, p, b);
    await cloudAt(from, google).sync();
    assert.equal(await cloudAt(to, google).restore(), wanted.size);
    for (const [p, b] of wanted) assert.deepEqual(readFileSync(join(to, p)), b);
  }), { numRuns: 25 });
});

test('a video bigger than one document is cut up and joined again', async () => {
  const google = fakeGoogle(), from = fresh(), to = fresh();
  const video = Buffer.alloc(CHUNK * 2 + 5, 7);
  write(from, 'jobs/a/video.mp4', video);
  await cloudAt(from, google).sync();
  assert.equal(google.docs.size, 3);
  await cloudAt(to, google).restore();
  assert.ok(readFileSync(join(to, 'jobs/a/video.mp4')).equals(video));
});

test('only what changed is written, and a half-written update is never restored', async () => {
  const google = fakeGoogle(), from = fresh();
  write(from, 'spend.json', '[]');
  write(from, 'big.bin', Buffer.alloc(CHUNK + 1, 1));
  write(from, 'x.tmp', 'partial');
  const cloud = cloudAt(from, google);
  await cloud.sync();
  const first = google.state.writes;
  await cloud.sync();
  assert.equal(google.state.writes, first);

  write(from, 'big.bin', Buffer.alloc(CHUNK + 1, 2));
  google.state.failAfter = first + 1;
  await assert.rejects(cloud.sync(), /503/);
  const to = fresh();
  await cloudAt(to, google).restore();
  assert.ok(!existsSync(join(to, 'big.bin')), 'a mix of old and new pieces is left out');
  assert.equal(readFileSync(join(to, 'spend.json'), 'utf8'), '[]');

  google.state.failAfter = Infinity;
  await cloud.sync();
  await cloudAt(to, google).restore();
  assert.ok(readFileSync(join(to, 'big.bin')).equals(Buffer.alloc(CHUNK + 1, 2)));
});

test('a stored path can never write outside the data folder', async () => {
  const google = fakeGoogle(), to = fresh();
  google.docs.set('z.0', { fields: { path: { stringValue: '../escape.txt' }, i: { integerValue: '0' }, n: { integerValue: '1' }, v: { stringValue: 'x' }, data: { bytesValue: '' } } });
  assert.equal(await cloudAt(to, google).restore(), 0);
  assert.ok(!existsSync(join(to, '..', 'escape.txt')));
});
