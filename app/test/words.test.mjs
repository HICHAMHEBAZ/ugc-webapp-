// The words said, typed by the shop on the script screen: said word for word, checked like at the start, never paid with an old approval.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { createAccess, addKey } from '../lib/access.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { createApp } from '../server.mjs';
import { TYPES } from '../lib/types.mjs';
import * as core from '../lib/core.mjs';
import { tempDir } from './support/tmp.mjs';

const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const order = () => ({ type: 'talking_creator', angles: true, confirmed: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [png] } });
const WORDS = 'Look at this clay cup, it keeps your morning tea warm for you.';
const until = async (f) => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail('never happened'); };

async function made(t, { media = demoMedia, agents = {}, angles = [0] } = {}) {
  const dir = tempDir('words-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const open = () => createStudio({ dir, agents: { ...demoAgents, ...agents }, media, pollMs: 1, maxPolls: 3 });
  const studio = open();
  const job = studio.create(order());
  await studio.run(job.id);
  const out = studio.pick(job.id, { angles, seconds: 6 });
  await out.done;
  await until(() => [job, ...out.pack].every((j) => j.script.status === 'ready'));
  return { dir, open, studio, job, pack: out.pack };
}

test('the typed words are the only ones said, the old approval cannot pay, and they survive a restart', async (t) => {
  const { studio, job, open } = await made(t);
  const key = job.script.key, writes = job.writes;
  await studio.useWords(job.id, { text: `  ${WORDS}  ` }).done;
  assert.equal(core.spokenIn(job.script.prompt), WORDS);
  assert.equal(job.say, WORDS);
  assert.equal(job.lines, undefined);
  assert.deepEqual(job.script.violations, []);
  assert.equal(job.writes, writes + 1);
  assert.notEqual(job.script.key, key);
  assert.throws(() => studio.generate(job.id, key), { status: 409 });
  assert.equal(core.spokenIn(open().get(job.id).script.prompt), WORDS);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.said, WORDS);
});

test('one video of a pack is changed alone', async (t) => {
  const { studio, pack } = await made(t, { angles: [0, 1] });
  const first = pack[0].script.prompt;
  await studio.useWords(pack[1].id, { text: WORDS }).done;
  assert.equal(core.spokenIn(pack[1].script.prompt), WORDS);
  assert.equal(pack[0].script.prompt, first);
  assert.equal(pack[0].say, '');
});

test('words that create() would refuse are refused, and nothing changes', async (t) => {
  const { studio, job } = await made(t);
  const before = structuredClone(job);
  const long = Array.from({ length: core.spokenLimit(6) + 1 }, () => 'tea').join(' ');
  for (const text of [long, 'Warm tea,. every day', '', '  -  ', { toString: null }]) assert.throws(() => studio.useWords(job.id, { text }), { status: 400 }, String(typeof text === 'string' ? text : 'object'));
  assert.deepEqual(job, before);
});

test('a kind of video without speech takes no words', async (t) => {
  const { studio, job } = await made(t);
  TYPES.talking_creator.spoken = false;
  t.after(() => { TYPES.talking_creator.spoken = true; });
  assert.throws(() => studio.useWords(job.id, { text: WORDS }), { status: 400 });
});

test('no words are changed while a video is filmed or a script written', async (t) => {
  let go;
  const filmed = new Promise((r) => { go = r; });
  const { studio, job } = await made(t, { media: { ...demoMedia, submit: async (x) => { await filmed; return demoMedia.submit(x); } } });
  const sent = studio.generate(job.id, job.script.key);
  assert.throws(() => studio.useWords(job.id, { text: WORDS }), { status: 409 });
  go();
  await sent.done;
  const first = studio.useWords(job.id, { text: WORDS });
  assert.throws(() => studio.useWords(job.id, { text: 'Other words for the same cup.' }), { status: 409 });
  assert.equal(job.say, WORDS);
  await first.done;
});

test('when the new script cannot be written, the old script and its words stay', async (t) => {
  let fail = false;
  const { studio, job } = await made(t, { agents: { write: async (x) => { if (fail) throw new Error('down'); return demoAgents.write(x); } } });
  const { prompt, key } = job.script, say = job.say, lines = structuredClone(job.lines);
  fail = true;
  await studio.useWords(job.id, { text: WORDS }).done;
  assert.deepEqual([job.script.prompt, job.script.key, job.say, job.lines], [prompt, key, say, lines]);
  assert.equal(job.script.error, 'down');
});

test('over the web: saying is a write, for the owner only', async (t) => {
  const { studio, job: unowned, dir } = await made(t);
  const file = join(dir, 'keys.json');
  const one = addKey(file, 'One', 3), two = addKey(file, 'Two', 3);
  const app = createApp({ studio, demo: 'all', access: createAccess({ file }) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (url, body, cookie = '') => fetch(base + url, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const sign = async (key) => (await post('/api/enter', { key })).headers.get('set-cookie').split(';')[0];
  const a = await sign(one), b = await sign(two);
  unowned.owner = 'One';
  assert.equal((await post(`/api/jobs/${unowned.id}/say`, { text: WORDS }, b)).status, 404);
  assert.equal((await post(`/api/jobs/${unowned.id}/say`, { text: WORDS })).status, 401);
  assert.equal((await post(`/api/jobs/${unowned.id}/say`, { text: WORDS }, a)).status, 202);
  await until(() => unowned.script.status === 'ready');
  assert.equal(core.spokenIn(unowned.script.prompt), WORDS);
  unowned.writes = 999;
  assert.equal((await post(`/api/jobs/${unowned.id}/say`, { text: 'Fresh tea, warm cup, good morning to you.' }, a)).status, 403);
});

test('a video that may be paid for and did not arrive says what to do, in plain words', async (t) => {
  const lost = () => Object.assign(new Error('No answer from the AI service (timeout).'), { maybeBilled: true });
  const { studio, job } = await made(t, { media: { ...demoMedia, submit: async () => { throw lost(); } } });
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'unknown');
  assert.match(job.video.error, /may have been paid for even though it did not arrive\. Ask the person who runs the studio/);
  assert.doesNotMatch(job.video.error, /OpenRouter|Check again/);
});

test('another angle says its own line again, and words given at the start come back', async (t) => {
  const { studio, job } = await made(t);
  await studio.useWords(job.id, { text: WORDS }).done;
  const out = studio.pick(job.id, { angles: [1, 2], seconds: 6 });
  await out.done;
  await until(() => out.pack.every((j) => j.script.status === 'ready'));
  for (const j of out.pack) { assert.equal(j.say, ''); assert.notEqual(core.spokenIn(j.script.prompt), WORDS); }
  const START = 'My tea stays warm in this clay cup.';
  const own = studio.create({ ...order(), say: START });
  await studio.run(own.id);
  await studio.pick(own.id, { angles: [0], seconds: 6 }).done;
  await until(() => own.script.status === 'ready');
  await studio.useWords(own.id, { text: WORDS }).done;
  await studio.pick(own.id, { angles: [1], seconds: 6 }).done;
  await until(() => own.script.status === 'ready');
  assert.equal(core.spokenIn(own.script.prompt), START);
});
