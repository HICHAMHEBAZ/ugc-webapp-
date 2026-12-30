import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccess, addKey, parseKeys } from '../lib/access.mjs';
import { request } from 'node:http';
import { createApp } from '../server.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { videoPrice, sheetPrice } from '../lib/core.mjs';

test('nothing of the studio is served without a key, and one key cannot read another key\'s job', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  const file = join(dir, 'keys.json');
  const one = addKey(file, 'One'), two = addKey(file, 'Two');
  assert.ok(!readFileSync(file, 'utf8').includes(one), 'only hashes are stored');

  const studio = createStudio({ dir, agents: demoAgents, media: demoMedia });
  const app = createApp({ studio, demo: 'all', access: createAccess({ file }) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (url, body, cookie = '') => fetch(base + url, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const get = (url, cookie = '') => fetch(base + url, { redirect: 'manual', headers: { Cookie: cookie } });

  assert.equal((await get('/studio')).status, 302);
  for (const url of ['/api/jobs', '/api/config', '/api/lessons']) assert.equal((await get(url)).status, 401, url);
  assert.equal((await post('/api/jobs', {})).status, 401);
  assert.equal((await post('/api/enter', { key: 'wrong' })).status, 401);
  assert.equal((await get('/keys.json')).status, 404);

  const sign = async (key) => (await post('/api/enter', { key })).headers.get('set-cookie').split(';')[0];
  const a = await sign(one), b = await sign(two);
  assert.equal((await get('/studio', a)).status, 200);

  const job = studio.create({ description: 'A blue mug', photos: { product: [`data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`] } }, 'One');
  assert.equal((await get(`/api/jobs/${job.id}`, a)).status, 200);
  assert.equal((await get(`/api/jobs/${job.id}`, b)).status, 404);
  assert.equal((await get(`/media/${job.id}/${job.photos.product[0]}`, b)).status, 404);
  assert.equal((await post(`/api/jobs/${job.id}/video`, { key: 'x' }, b)).status, 404);
  assert.equal((await (await get('/api/jobs', b)).json()).jobs.length, 0);

  writeFileSync(file, '[]');
  assert.equal((await get('/api/jobs', a)).status, 401, 'a removed key stops working at once');
});

test('wrong keys are slowed down', async () => {
  const access = createAccess({ file: null, extra: [{ name: 'x', key: 'right' }] });
  for (let i = 0; i < 10; i++) assert.throws(() => access.enter('no'), { status: 401 });
  assert.throws(() => access.enter('no'), { status: 429 });
  // The owner is never locked out by someone else's guessing.
  assert.equal(access.enter('right').name, 'x');
});

test('the landing page and its files are public, and its prices are the real ones', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  const studio = createStudio({ dir, agents: demoAgents, media: demoMedia });
  const app = createApp({ studio, demo: 'all', access: createAccess({ file: join(dir, 'keys.json') }) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  for (const url of ['/', '/landing.css', '/landing.js', '/tokens.css', '/fonts/Montserrat-400.woff2', '/img/cutout.webp', '/ex/skin.mp4', '/api/session']) {
    assert.equal((await fetch(base + url)).status, 200, url);
  }
  const html = await (await fetch(base)).text();
  for (const price of [videoPrice(4), videoPrice(10), sheetPrice(0)]) assert.ok(html.includes(`$${price.toFixed(2)}`), `price ${price}`);
});

test('a one-video code is used up once, stays used after a restart, and the admin key never runs out', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'gate-')), 'keys.json');
  addKey(file, 'Admin');
  addKey(file, 'Code 1', 1);
  const access = createAccess({ file });
  for (let i = 0; i < 20; i++) access.take('Admin');
  const giveBack = access.take('Code 1');
  assert.throws(() => createAccess({ file }).take('Code 1'), { status: 403 });
  giveBack();
  access.take('Code 1');
  assert.throws(() => access.take('Code 1'), { status: 403 });
});

test('hosted: the secret holds the keys, another host name works, the cookie survives a frame, other sites stay out', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-'));
  const file = join(dir, 'keys.json');
  const admin = addKey(file, 'Admin'), code = addKey(file, 'Code 1', 1);
  const listed = parseKeys(readFileSync(file, 'utf8'));
  assert.throws(() => parseKeys(admin), /ACCESS_KEYS/);
  const usedFile = join(dir, 'code-use.json');
  const access = createAccess({ file: join(dir, 'none.json'), listed, usedFile, hosted: true });
  access.take('Code 1');
  assert.throws(() => createAccess({ file: null, listed, usedFile }).take('Code 1'), { status: 403 });

  const studio = createStudio({ dir, agents: demoAgents, media: demoMedia });
  const app = createApp({ studio, demo: 'all', access, hosted: true });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const enter = (key, origin) => new Promise((resolve) => {
    const req = request({ port: app.address().port, host: '127.0.0.1', method: 'POST', path: '/api/enter', headers: { Host: 'studio.example.run.app', Origin: origin, 'Content-Type': 'application/json' } }, (res) => { res.resume(); resolve(res); });
    req.end(JSON.stringify({ key }));
  });
  const ok = await enter(code, 'https://studio.example.run.app');
  assert.equal(ok.statusCode, 200);
  assert.match(ok.headers['set-cookie'][0], /Secure; SameSite=None; Partitioned/);
  assert.equal((await enter(code, 'https://evil.example')).statusCode, 403);
});

// Last time the deployed copy rejected every key: it had no copy of the key list.
test('the key list that goes to GitHub matches the local one', (t) => {
  const local = new URL('../keys.json', import.meta.url), shared = new URL('../hosted-keys.json', import.meta.url);
  if (!existsSync(local)) return t.skip('no local keys here');
  const ids = (url) => JSON.parse(readFileSync(url, 'utf8')).map((k) => `${k.name}|${k.hash}|${k.videos ?? ''}`);
  assert.deepEqual(ids(shared), ids(local), 'run: npm run share-keys');
});
