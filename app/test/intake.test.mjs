// Whatever the shop drops becomes one draft card.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { createStudio, READS } from '../lib/studio.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { createApp } from '../server.mjs';
import { tempDir } from './support/tmp.mjs';

const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const wav = `data:audio/wav;base64,${Buffer.from('RIFF....WAVEfmt ').toString('base64')}`;
const mp4 = `data:video/mp4;base64,${Buffer.from('\0\0\0\x18ftypmp42\0\0\0\0').toString('base64')}`;
const page = '<title>t</title><meta property="og:title" content="Page cup"><meta property="og:description" content="A cup from the page"><meta property="product:price:amount" content="90"><meta property="product:price:currency" content="MAD">';
const web = { lookup: async () => [{ address: '93.184.216.34' }], doFetch: async () => new Response(page, { headers: { 'content-type': 'text/html' } }) };
function studioWith(t, agents = {}) {
  const dir = tempDir('read-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return createStudio({ dir, agents: { ...demoAgents, ...agents }, media: demoMedia, web });
}
const answer = (o = {}) => ({ name: 'clay cup', fact: '', size: '', price: '', language: '', description: 'A brown cup.', images: [{ kind: 'product', box: { x: 0, y: 0, w: 0, h: 0 } }], voices: [], reference: '', direction: '', ...o });

test('a photo alone gives a draft that asks for the price and the fact, in Darija, and never takes a price from it', async (t) => {
  const studio = studioWith(t, { intake: async () => answer({ price: '300 DH', fact: 'Keeps heat' }) });
  const d = await studio.read({ images: [png] });
  assert.deepEqual([d.name, d.price, d.fact, d.language, d.source], ['clay cup', '', '', 'Moroccan Darija', 'photo']);
  assert.deepEqual(d.missing, ['price', 'fact']);
  assert.deepEqual(d.photos, [png]);
  assert.ok(d.notes.some((n) => /No price/.test(n)));
});

test('the shop\'s words win over the page, and the page over a screenshot', async (t) => {
  let got;
  const studio = studioWith(t, { intake: async (x) => { got = x; return answer({ price: '70 DH', name: 'screen cup', images: [{ kind: 'screenshot', box: { x: 0, y: 0, w: 1, h: 1 } }] }); } });
  const link = await studio.read({ url: 'a.ma/p', images: [png] });
  assert.equal(link.price, '90 DH');
  assert.match(got.page, /Page cup/);
  assert.equal(link.source, 'mixed');
  assert.equal((await studio.read({ url: 'a.ma/p', images: [png], text: 'now 70 dirhams: 70' })).price, '70 DH');
});

test('only a link or only words: no picture model, the brief fills the card', async (t) => {
  const studio = studioWith(t, { intake: async () => assert.fail('not needed'), brief: async ({ description }) => ({ name: 'cup', fact: 'holds tea', size: '', price: /40/.test(description) ? '40 DH' : '', language: 'French' }) });
  const a = await studio.read({ url: 'https://a.ma/p' });
  assert.deepEqual([a.name, a.fact, a.price, a.language, a.source, a.description], ['cup', 'holds tea', '90 DH', 'French', 'link', 'A cup from the page']);
  const b = await studio.read({ text: 'Tea cup, 40 DH' });
  assert.deepEqual([b.price, b.source, b.description, b.missing], ['40 DH', 'text', 'Tea cup, 40 DH', ['photo']]);
});

test('boxes are held inside the picture, tiny ones dropped, and buyers\' words lose names, links and numbers', async (t) => {
  const box = (x, y, w, h) => ({ kind: 'screenshot', box: { x, y, w, h } });
  const studio = studioWith(t, { intake: async () => answer({ images: [box(-1, 0.5, 3, 3), box(0.95, 0, 0.5, 0.5), box(0, 0, 0.5, 0.05)], voices: ['Sara: my tea goes cold', '@amine love it https://x.ma', 'used it 3 weeks', 'it cures my acne', '12345', 'a', 'bb b', 'cc c', 'dd d'], reference: 'x', direction: 'y' }) });
  const d = await studio.read({ images: [png, png, png], reviews: 'good' });
  assert.deepEqual(d.crops, [{ image: 0, box: { x: 0, y: 0.5, w: 1, h: 0.5 } }]);
  assert.deepEqual(d.voices, ['my tea goes cold', 'love it', 'used it weeks', 'bb b', 'cc c']);
  assert.deepEqual([d.reference, d.direction], ['', ''], 'no video and no voice note');
});

test('voice and video reach the model as audio and video, and the answer is checked against the schema', async (t) => {
  let sent;
  const agents = createAgents('k', async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer({ reference: 'Three shots.', direction: 'show the handle' })) } }] })); });
  const studio = studioWith(t, { intake: agents.intake });
  const d = await studio.read({ voice: wav, reference: mp4, images: [png] });
  assert.equal(sent.model, 'google/gemini-3.8-flash');
  const parts = sent.messages[1].content;
  assert.deepEqual(parts.map((p) => p.type), ['text', 'image_url', 'input_audio', 'video_url', 'text']);
  assert.equal(parts[2].input_audio.format, 'wav');
  assert.equal(parts[3].video_url.url, mp4);
  assert.deepEqual([d.reference, d.direction], ['Three shots.', 'show the handle']);
});

test('what cannot be read is refused in words a shop can act on, and a failed link does not lose the rest', async (t) => {
  const studio = studioWith(t);
  for (const bad of [{}, { images: ['data:image/png;base64,aGk='] }, { images: Array(7).fill(png) }, { voice: png }, { reference: png }, { url: 'http://127.0.0.1' }]) await assert.rejects(studio.read(bad), { status: 400 });
  const d = await studio.read({ url: 'https://instagram.com/p/1', text: 'A cup' });
  assert.ok(d.notes.some((n) => /Instagram does not let us/.test(n)));
});

test('the demo reads anything, and the fortieth read in an hour is the last', async (t) => {
  const studio = studioWith(t);
  const d = await studio.read({ images: [png, png], reviews: 'One\nTwo', voice: wav, reference: mp4 });
  assert.deepEqual([d.name, d.photos.length, d.voices], ['Demo product', 2, ['One', 'Two']]);
  assert.ok(d.reference && d.direction);
  const app = createApp({ studio, demo: 'all' });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = () => fetch(`${base}/api/read`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'A cup' }) });
  const first = await post();
  assert.equal(first.status, 200);
  assert.equal((await first.json()).draft.source, 'text');
  for (let i = 2; i < READS; i++) await studio.read({ text: 'cup' }); // one was used before the server
  const over = await post();
  assert.equal(over.status, 429);
  assert.equal((await over.json()).error, 'Too many reads in a row. Wait a little and try again.');
});
