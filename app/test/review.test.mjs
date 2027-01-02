// The Quick tab: the product is read beside the ideas, and the words are held to the main idea the orchestrator set.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudio } from '../lib/studio.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';
import { demoMedia } from '../lib/media.mjs';
import { tempDir } from './support/tmp.mjs';

const photo = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const LINE = 'This clay cup keeps your fingers cool while the tea stays warm, so pour it hot and sit down with me for a minute now';
const BETTER = 'Why does this clay cup never burn your fingers? The wall is thick, so pour the tea hot and come sit here with me now';
const option = { angle: 'moment', idea: 'Hot tea, cool fingers', goal: 'Pick it up tomorrow', shows: 'lifts the cup', line: LINE, tone: 'excited' };
function make({ agents = {}, jev = {}, order = {} } = {}) {
  const jevs = { pickKind: async () => ({ type: 'talking_creator', care: false }), pickType: async () => null, pickLine: async () => null, guard: async () => [], ...jev };
  const studio = createStudio({ dir: tempDir('ugc-review-'), jev: jevs, media: demoMedia, pollMs: 1, maxPolls: 3, cap: 100,
    agents: { ...demoAgents, direct: async () => ({ photo_shows_product: true, insight: 'x', options: [option], unresolved: [] }), ...agents } });
  const job = studio.create({ description: 'A clay cup. The thick wall keeps fingers cool.', seconds: 10, angles: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [photo] }, ...order });
  return { studio, job };
}

test('words that leave the main idea go back once with the reason, and the angle keeps its goal', async () => {
  const told = [], read = [];
  const { studio, job } = make({
    jev: { review: async (state) => { read.push(state); if (!/The work to review/.test(state)) return []; return ['The words would fit any other product.']; } },
    agents: { lines: async (x) => { told.push(x); return { options: [{ line: BETTER, tone: 'excited' }] }; } },
  });
  await studio.run(job.id);
  // The angle screen costs no review: the line the shop picks is read then.
  assert.equal(told.filter((x) => x.job.seconds === 10).length + read.filter((r) => r.endsWith(LINE)).length, 0);
  await studio.pick(job.id, { angles: [1] }).done;
  const mine = told.filter((x) => x.job.seconds === 10);
  assert.equal(mine.length, 1);
  assert.match(mine[0].problems.join(' '), /would fit any other product/);
  const goal = job.direct.concepts[1].goal;
  assert.equal(mine[0].job.direct.goal, goal);
  assert.match(read[0], /USAGE CARD/);
  assert.ok(read.some((r) => r.includes(`Idea: Hot tea, cool fingers\nThe viewer should: ${goal}`)));
  const c = job.direct.concepts[1];
  assert.deepEqual([c.shows, c.problems, job.direct.shows], [option.shows, [], option.shows]);
});

test('a reviewer never holds a line back: when the second try fails, or it does not answer, the checked line stays', async () => {
  const fails = make({ jev: { review: async () => ['Off.'] }, agents: { lines: async () => { throw new Error('down'); } } });
  const asked = [];
  const silent = make({ jev: { review: async () => { throw new Error('down'); } }, agents: { lines: async (x) => { asked.push(x.job.seconds); throw new Error('down'); } } });
  for (const { studio, job } of [fails, silent]) {
    await studio.run(job.id);
    assert.deepEqual([job.direct.concepts[1].line, job.direct.concepts[1].problems], [LINE, []]);
  }
  assert.ok(!asked.includes(10));
});

test('the product is read before the first idea, so no idea is built on a guess of how it is used', async () => {
  const order = [];
  const { studio, job } = make({ agents: {
    brief: async () => { await new Promise((r) => setTimeout(r, 5)); order.push('read'); return { parts: 'one cup', care: true, fact: 'cool fingers', photo_problem: 'A hand covers it', usage: { area: 'mouth', how: 'Sip tea from it.', act: 'lifts it for one sip', never: '', items: [], stated: false } }; },
    direct: async (x) => { order.push(`ideas ${x.job.product.usage.area}`); return { photo_shows_product: true, options: [option] }; },
  } });
  await studio.run(job.id);
  assert.deepEqual(order, ['read', 'ideas mouth', 'ideas mouth', 'ideas mouth']);
  assert.deepEqual([job.product.parts, job.product.fact], ['one cup', 'cool fingers']);
  assert.equal(job.product.care, false);
  assert.ok(job.direct.unresolved.includes('Product photo: A hand covers it'));
});

test('without a language on the card, or without the quick answer, the product is read first', async () => {
  for (const setup of [{ order: { product: { name: 'clay cup' } } }, { jev: { pickKind: async () => { throw new Error('down'); } } }]) {
    const order = [];
    const { studio, job } = make({ ...setup, agents: {
      brief: async () => { order.push('read'); return { language: 'French', type: 'talking_creator', parts: '', care: false }; },
      direct: async (x) => { order.push(`ideas in ${x.job.product.language}`); return { photo_shows_product: true, options: [option] }; },
    } });
    await studio.run(job.id);
    assert.equal(order[0], 'read');
    assert.equal(order.length, 4);
  }
});

test('a Pro brief waits for the reading, so its words are in the language of the description', async () => {
  const seen = [];
  const { studio, job } = make({ order: { angles: false, pro: true, product: {} }, agents: {
    brief: async () => { await new Promise((r) => setTimeout(r, 10)); return { name: 'tasse', language: 'French', parts: '', facts: [] }; },
    pro: async (x) => { seen.push([x.step, x.job.product.language]); return demoAgents.pro(x); },
  } });
  await studio.run(job.id);
  await studio.replan(job.id, { angle: 0 }).done;
  assert.equal(seen[0][0], 'angles');
  assert.ok(seen.length >= 4 && seen.every(([, l]) => l === 'French'), JSON.stringify(seen));
});

test('a reading that fails without a language stops the brief and can be tried again', async () => {
  let down = true;
  const { studio, job } = make({ order: { angles: false, pro: true, product: {} }, agents: { brief: async () => { if (down) throw new Error('busy'); return { name: 'cup', language: 'English', parts: '' }; } } });
  await studio.run(job.id);
  assert.equal(job.brief.status, 'failed');
  down = false;
  await studio.run(job.id);
  assert.equal(job.brief.status, 'ready');
  assert.equal(job.product.language, 'English');
});

test('the reviewer asks one yes or no question for each fault and counts only a clear yes', async () => {
  let body;
  const jev = createJev('k', async (url, init) => { body = JSON.parse(init.body); return { ok: true, json: async () => ({ answers: { a: { noul: 0.9 }, b: { noul: 0.5 } } }) }; });
  assert.deepEqual(await jev.review('state', { a: 'One.', b: 'Two.', c: 'Three.' }), ['One.']);
  assert.deepEqual(Object.keys(body.questions), ['a', 'b', 'c']);
  assert.equal(createAgents('k').wantsDetail, true);
});
