import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccess, addKey } from '../lib/access.mjs';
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

test('wrong keys are slowed down', () => {
  const access = createAccess({ file: null, extra: [{ name: 'x', key: 'right' }] });
  for (let i = 0; i < 10; i++) assert.throws(() => access.enter('no'), { status: 401 });
  assert.throws(() => access.enter('right'), { status: 429 });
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
