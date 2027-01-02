// What makes the wait shorter: the product is read while the form is filled, each idea is shown as soon as it is known,
// and the fixed text every video is sent with stays short.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { createStudio, READS } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { ANGLES } from '../lib/charters.mjs';
import { filmPlan } from '../lib/filming.mjs';
import { tempDir } from './support/tmp.mjs';

const png = (n = 0) => `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, n]).toString('base64')}`;
const order = (o = {}) => ({ type: 'beauty_apply', seconds: 10, angles: true, description: 'A hair oil for the scalp.', product: { name: 'Hair oil', language: 'English' }, photos: { product: [png()] }, ...o });
function counted(agents = {}) {
  const reads = [];
  const studio = createStudio({ dir: tempDir('faster-'), media: demoMedia, pollMs: 1, maxPolls: 3, cap: 100, agents: { ...demoAgents, brief: async (x) => { reads.push(x.description); return demoAgents.brief(x); }, ...agents } });
  return { studio, reads };
}

test('a product read while the form is filled is not read again', async () => {
  const { studio, reads } = counted();
  assert.equal(studio.readAhead(order(), 'a'), true);
  assert.equal(studio.readAhead(order(), 'a'), true);
  await studio.run(studio.create(order(), 'a').id);
  assert.equal(reads.length, 1);
});

test('other words, another photo or another person is another reading', async () => {
  for (const [change, owner] of [[{ description: 'A face cream.' }, 'a'], [{ photos: { product: [png(1)] } }, 'a'], [{}, 'b']]) {
    const { studio, reads } = counted();
    studio.readAhead(order(), 'a');
    await studio.run(studio.create(order(change), owner).id);
    assert.equal(reads.length, 2, JSON.stringify([change, owner]).slice(0, 80));
  }
});

test('an early reading that fails is read again, and the video is made', async () => {
  let n = 0;
  const { studio } = counted({ brief: async (x) => { if (!n++) throw new Error('down'); return demoAgents.brief(x); } });
  studio.readAhead(order(), 'a');
  const job = studio.create(order(), 'a');
  await studio.run(job.id);
  assert.equal(n, 2);
  assert.ok(job.direct.concepts.length);
});

test('early readings need a photo and words, and have a limit for each person', () => {
  const { studio, reads } = counted();
  assert.equal(studio.readAhead(order({ photos: { product: [] } }), 'a'), false);
  assert.equal(studio.readAhead({ photos: { product: [png()] } }, 'a'), false);
  for (let i = 0; i < READS; i++) assert.equal(studio.readAhead(order({ description: `Oil ${i}` }), 'a'), true);
  assert.equal(studio.readAhead(order({ description: 'One more' }), 'a'), false);
  assert.equal(studio.readAhead(order({ description: 'One more' }), 'b'), true);
  assert.equal(reads.length, READS + 1);
});

test('the form asks for the early reading through its own address', async (t) => {
  const { studio, reads } = counted(), app = createApp({ studio, demo: 'all' });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const res = await fetch(`${base}/api/ahead`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(order()) });
  assert.deepEqual([res.status, await res.json(), reads.length], [202, { reading: true }, 1]);
});

test('each idea is shown before the slowest one is checked', async () => {
  let open;
  const gate = new Promise((r) => { open = r; });
  const line = 'You know that dry feeling at the roots, this one is made for the scalp, and a few drops is all you take.';
  const ideas = Object.keys(ANGLES).slice(0, 2).map((angle, i) => ({ angle, idea: `Idea ${i}`, line: i ? '' : line, tone: 'excited' }));
  const { studio } = counted({
    direct: async () => ({ photo_shows_product: true, options: ideas, unresolved: [] }),
    lines: async (x) => { await gate; return demoAgents.lines?.(x) ?? { options: [] }; },
  });
  const job = studio.create(order()), done = studio.run(job.id);
  for (let i = 0; i < 400 && !job.direct?.early?.some((c) => c.ready); i++) await new Promise((r) => setTimeout(r, 5));
  const early = job.direct.early;
  open();
  await done;
  assert.equal(job.direct.status === 'working', false);
  assert.deepEqual(early.map((c) => c.idea), ['Idea 0', 'Idea 1', 'Idea 0', 'Idea 1', 'Idea 0', 'Idea 1']);
  // The line with words is ready at the lengths it fits; every idea without words still waits for its writer.
  assert.ok(early.filter((c) => c.ready).length >= 1 && early.filter((c) => !c.ready).length >= 3, JSON.stringify(early));
});

test('the text every video is sent with stays short, and says it is phone footage of an ordinary moment', () => {
  for (const type of Object.keys(TYPES)) for (const [seconds, most] of [[6, 5300], [10, 5700], [20, 6500]]) {
    const job = { type, seconds, aspect: '9:16', filming: 'tripod', camera: 'tripod', direction: '', say: '', notes: {}, choices: {}, direct: { way: 0, tone: 'excited' },
      photos: { product: ['p.png'], character: [], environment: [] }, sheets: { character: { status: 'ready', file: 'c.png' }, environment: { status: 'ready', file: 'e.png' } }, product: { name: 'cup', description: 'A cup.', language: 'English' } };
    const prompt = core.assemblePrompt({ job, plan: { ...filmPlan(job), spoken_line: TYPES[type].spoken ? 'Look at this one right here.' : '' } });
    assert.ok(prompt.length <= most, `${type} ${seconds}s: ${prompt.length}`);
    assert.match(prompt, /Snapchat story shot on an iPhone/, type);
    assert.match(prompt, /ordinary moment in a lived-in place/, type);
  }
});
