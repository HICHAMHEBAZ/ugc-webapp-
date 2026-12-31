import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createAccess, addKey } from '../lib/access.mjs';
import { createApp } from '../server.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { tempDir } from './support/tmp.mjs';

async function start(t) {
  const dir = tempDir('static-');
  const file = join(dir, 'keys.json');
  const key = addKey(file, 'One');
  const studio = createStudio({ dir, agents: demoAgents, media: demoMedia });
  const app = createApp({ studio, demo: 'all', access: createAccess({ file }) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const get = (url, headers = {}) => fetch(base + url, { redirect: 'manual', headers });
  return { base, get, key, studio };
}

test('text files are revalidated with an ETag and answer 304 when unchanged', async (t) => {
  const { get } = await start(t);
  for (const url of ['/', '/landing.css', '/landing.js', '/tokens.css']) {
    const first = await get(url);
    assert.equal(first.headers.get('cache-control'), 'no-cache', url);
    const etag = first.headers.get('etag');
    const again = await get(url, { 'If-None-Match': etag });
    assert.equal(again.status, 304, url);
    assert.equal((await again.arrayBuffer()).byteLength, 0, url);
    assert.equal((await get(url, { 'If-None-Match': '"old"' })).status, 200, url);
  }
});

test('text is gzipped only for a client that accepts it', async (t) => {
  const { get } = await start(t);
  const packed = await get('/landing.css', { 'Accept-Encoding': 'gzip' });
  assert.equal(packed.headers.get('content-encoding'), 'gzip');
  assert.equal(packed.headers.get('vary'), 'Accept-Encoding');
  const plain = await get('/landing.css', { 'Accept-Encoding': 'identity' });
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.equal(await packed.text(), await plain.text());
  assert.notEqual(packed.headers.get('etag'), plain.headers.get('etag'));
});

test('unversioned media is revalidated and still answers ranges', async (t) => {
  const { get } = await start(t);
  const part = await get('/ex/vitc-sound.mp4', { Range: 'bytes=10-19', 'Accept-Encoding': 'gzip' });
  assert.equal(part.status, 206);
  assert.match(part.headers.get('content-range'), /^bytes 10-19\/\d+$/);
  assert.equal(part.headers.get('content-encoding'), null);
  assert.equal(part.headers.get('cache-control'), 'public, no-cache');
  assert.equal((await part.arrayBuffer()).byteLength, 10);
  assert.equal((await get('/ex/vitc-sound.mp4', { 'If-None-Match': part.headers.get('etag') })).status, 304);
});

test('every file the landing page names is public', async (t) => {
  const { get } = await start(t);
  const read = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
  const named = (read('landing.html') + read('landing.css') + read('tokens.css')).match(/\/(?:ex|img|fonts)\/[\w-]+\.\w+/g);
  for (const url of new Set(named)) assert.equal((await get(url)).status, 200, url);
});

test('nothing behind the access key is cached publicly', async (t) => {
  const { base, get, key, studio } = await start(t);
  const entered = await fetch(`${base}/api/enter`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) });
  const Cookie = entered.headers.get('set-cookie').split(';')[0];
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64');
  const job = studio.create({ description: 'A blue mug', photos: { product: [`data:image/png;base64,${png}`] } }, 'One');
  for (const url of ['/studio', `/media/${job.id}/${job.photos.product[0]}`, '/api/config', `/api/jobs/${job.id}`, '/api/session']) {
    const res = await get(url, { Cookie });
    assert.equal(res.status, 200, url);
    assert.match(res.headers.get('cache-control'), /private|no-store/, url);
    assert.doesNotMatch(res.headers.get('cache-control'), /public/, url);
  }
});

test('an unknown page is readable for a browser and JSON for an API path', async (t) => {
  const { get } = await start(t);
  const page = await get('/no-such-page', { Accept: 'text/html,application/xhtml+xml' });
  assert.equal(page.status, 404);
  assert.match(page.headers.get('content-type'), /text\/html/);
  assert.match(await page.text(), /<a href="\/">/);
  const data = await get('/no-such-page', { Accept: '*/*' });
  assert.equal(data.status, 404);
  assert.deepEqual(await data.json(), { error: 'Not found.' });
  const session = await get('/api/session', { Accept: 'text/html' });
  assert.match(session.headers.get('content-type'), /json/);
});
