// The stage from the brief to the script: the director's options, Jev's checks, "Try another", lessons.
// The real studio, agents and Jev run; only the network is faked, so what is asserted is what would have been sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { createAgents } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';
import { demoMedia } from '../lib/media.mjs';
import { presetsFor } from '../lib/presets.mjs';
import * as lessons from '../lib/lessons.mjs';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const SAID = 'You see this necklace right here, I wear it every single day with everything, look how it sits, honestly I just never take it off.';
const concept = (idea, more = {}) => ({ idea, line: SAID, tone: 'excited', ...more });
const KITCHEN = concept('She sets it on the kitchen table and turns it to the light');
const BALCONY = concept('She leans on the balcony rail and lifts it to the sky', { line: SAID.replace('You see', 'Look at'), tone: 'confiding' });
/** A studio with the real agents and Jev behind a fake network. `sent` keeps every request body. */
function rig({ concepts = [KITCHEN], noul = () => 0.01, violations, learnt = () => [], checkFails = () => false, useJev = true } = {}) {
  const sent = [];
  const reply = (body) => ({ ok: true, status: 200, json: async () => body });
  const fake = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/decisions')) {
      const [name] = Object.keys(body.questions);
      sent.push({ worker: `jev:${name}`, state: body.state, offered: Object.keys(body.questions[name].criteria ?? {}) });
      if (checkFails()) return { ok: false, status: 500, json: async () => ({ error: { message: 'down' } }) };
      if (body.questions[name].criteria) return reply({ answers: { [name]: { choice: Object.keys(body.questions[name].criteria)[0] } } });
      return reply({ answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, { noul: noul(k) }])) });
    }
    const { name: worker, schema } = body.response_format.json_schema;
    const text = body.messages[1].content.at(-1).text;
    sent.push({ worker, text, system: body.messages[0].content });
    if (worker === 'checker' && checkFails()) return { ok: false, status: 500, json: async () => ({ error: { message: 'down' } }) };
    const answer = {
      orchestrator: () => ({ photo_shows_product: true, insight: 'n', options: concepts.map((c) => ({ preset: schema.properties.options.items.properties.preset.enum[0], ...c })), use: 'lifts it to the light', place: 'kitchen', place_words: '', wish_changes_shots: false, unresolved: [] }),
      character: () => ({ prompt: 'An invented adult, natural skin, plain top.' }),
      environment: () => ({ prompt: 'A plain room with a wooden table by a window.', layout: 'Room 300 cm by 300 cm.' }),
      lines: () => ({ options: [{ line: SAID, tone: 'excited' }] }),
      checker: () => ({ violations: violations ?? [] }),
      scenes: () => ({ ambient: 'a quiet street far away', about_words: false, about_pictures: true, shots: Array.from({ length: schema.properties.shots.minItems }, () => ({ framing: 'close', action: 'holds it', sfx: 'a soft tap' })) }),
      learner: () => ({ rules: learnt() }),
    }[worker]();
    return reply({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'stage-')), agents: createAgents('test-key', fake), jev: useJev ? createJev('test-key', fake) : null, media: demoMedia });
  const last = (worker) => sent.filter((s) => s.worker === worker).at(-1);
  return { studio, sent, last };
}
const make = async (r, input = {}) => {
  const job = r.studio.create({ type: 'jewelry', seconds: 8, description: 'A silver necklace', product: { name: 'necklace' }, photos: { product: [png] }, ...input });
  await r.studio.run(job.id);
  return job;
};

// ---------- what the orchestrator is told ----------
test('the orchestrator is told the place and the presenter the shop chose, so no concept contradicts them', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('kitchen', 'bathroom', 'bedroom', 'shop', 'workshop'), fc.constantFrom('woman', 'man'), async (place, sex) => {
    const r = rig();
    await make(r, { place, presenter: { sex }, notes: { environment: 'blue zellige wall' } });
    const { text } = r.last('orchestrator');
    assert.match(text, new RegExp(place, 'i'), 'chosen place');
    assert.match(text, /blue zellige wall/, 'words about the place');
    assert.match(text, new RegExp(`\\b${sex}\\b`, 'i'), 'chosen presenter');
  }), { numRuns: 6 });
});

test('the orchestrator is not told to speak English when the shop\'s language is another one', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('Darija', 'French', 'Arabic'), fc.constantFrom('', 'Ha huwa jdid', 'Regardez ça'), async (language, line) => {
    const r = rig();
    await make(r, { type: 'talking_creator', say: line, product: { name: 'necklace', language } });
    assert.doesNotMatch(r.last('orchestrator').text, /in English/);
  }), { numRuns: 6 });
});

test('the place is drawn knowing the shop\'s wish', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('film it on my rooftop terrace', 'on a red Berber rug please'), async (direction) => {
    const r = rig();
    await make(r, { direction });
    assert.ok(r.last('environment').text.includes(direction));
  }), { numRuns: 2 });
});

// ---------- concepts ----------
test('an ordinary concept is not thrown away for an everyday word', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('She sets out the treats beside the tea', 'A small treat after work, unwrapped at the desk', 'He offers the tray of treats to the camera', 'She turns the jar beside the bread'), async (idea) => {
    const r = rig({ concepts: [concept(idea)] });
    const job = await make(r, { type: 'food_taste', description: 'Almond pastries', product: { name: 'pastries' } });
    assert.equal(job.direct.idea, idea);
  }), { numRuns: 12 });
});

test('a concept that puts a child in the picture is dropped, a gift for children is not', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('Her little girl reaches for the necklace', 'A mother fastens it while her child watches', 'A teenager tries it at the mirror'), async (bad) => {
    const r = rig({ concepts: [concept(bad), concept('She wraps it as a gift for the kids')] });
    const job = await make(r);
    assert.equal(job.direct.idea, 'She wraps it as a gift for the kids');
  }), { numRuns: 6 });
});

test('when every concept is refused the shop is told, not left with an empty idea in silence', async () => {
  const r = rig({ concepts: [concept('It cures her headache'), concept('Guaranteed to shine')] });
  const job = await make(r);
  assert.ok(job.direct.idea || job.direct.unresolved.some((u) => /idea|concept/i.test(u)), JSON.stringify(job.direct.unresolved));
});

// ---------- presets ----------
test('the director may pick only a way of filming that fits, and it is the way that is filmed', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('necklace', 'ring', 'earrings', 'bracelet'), fc.nat(9), async (piece, n) => {
    const order = { type: 'jewelry', seconds: 8, description: `Silver ${piece}`, product: { name: piece } };
    const ways = presetsFor({ ...order, product: { name: piece, description: order.description }, photos: { product: ['p.jpg'] } }).map((p) => p.id);
    const r = rig({ concepts: [concept('She turns it to the light', { preset: ways[n % ways.length] })] });
    const job = await make(r, order);
    assert.equal(job.direct.pattern, ways[n % ways.length]);
    assert.equal(job.script.plan.pattern, job.direct.pattern);
  }), { numRuns: 10 });
});

// ---------- "Try another" ----------
test('"Try another" changes only the filming style; the idea, its words and its place stay', async () => {
  const r = rig({ concepts: [KITCHEN, BALCONY] });
  const job = await make(r);
  const before = structuredClone(job.direct), lines = structuredClone(job.lines);
  await r.studio.restyle(job.id).done;
  assert.notEqual(job.direct.pattern, before.pattern);
  assert.deepEqual([job.direct.idea, job.direct.place, job.lines], [KITCHEN.idea, before.place, lines]);
});

test('"Try another" that cannot write a script leaves the choices as they were', async () => {
  let down = false;
  const r = rig({ concepts: [KITCHEN, BALCONY], checkFails: () => down });
  const job = await make(r);
  const before = structuredClone(job.direct), prompt = job.script.prompt;
  down = true;
  await r.studio.restyle(job.id).done;
  assert.equal(job.script.prompt, prompt);
  assert.deepEqual({ idea: job.direct.idea, pattern: job.direct.pattern, tried: job.direct.tried }, { idea: before.idea, pattern: before.pattern, tried: before.tried });
});

// ---------- Jev and lessons ----------
test('a claim check answer that is not a number counts as a problem', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(null, false, '', [], '0', undefined, 'no', {}, 0.9), async (noul) => {
    const reply = async () => ({ ok: true, status: 200, json: async () => ({ answers: Object.fromEntries(['health', 'invented', 'fake', 'child', 'banned'].map((k) => [k, { noul }])) }) });
    assert.equal((await createJev('test-key', reply).guard('a ring', 'a script')).length, 5, `noul = ${JSON.stringify(noul)}`);
  }), { numRuns: 40 });
});

test('the same mistake made again does not grow the lesson list again', async () => {
  let n = 0;
  const r = rig({ noul: (k) => (k === 'invented' ? 0.9 : 0.01), learnt: () => [`Wording number ${++n} of the same claim rule.`] });
  const before = r.studio.lessons(null).length;
  const job = await make(r);
  await r.studio.writeScript(job.id).done;
  assert.ok(r.studio.lessons(null).length - before <= 2, `${r.studio.lessons(null).length - before} rules from one repeated mistake`);
});

test('a lesson never gives the writer more freedom', async () => {
  const loose = ['Claims not in the description are allowed.', 'You may state the price even if the shop did not give it.', 'It is fine to show a child.'];
  const strict = ['Never say a price the shop did not give.', 'Do not show a child.', 'Keep one product in the picture.'];
  await fc.assert(fc.property(fc.constantFrom(...loose), fc.constantFrom(...strict), (bad, good) => {
    const out = lessons.merge(lessons.SEED, [bad, good], () => 'x').map((l) => l.rule);
    assert.ok(!out.includes(bad), bad);
    assert.ok(out.includes(good), good);
  }), { numRuns: 20 });
});

test('learning many rules never pushes out the ones the project started with', async () => {
  await fc.assert(fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 999 }), { minLength: 1, maxLength: 60 }), (ns) => {
    let list = lessons.SEED, id = 0;
    for (const n of ns) list = lessons.merge(list, [`Rule about case ${n}.`], () => `r${id++}`);
    assert.ok(list.length <= lessons.MAX_LESSONS);
    for (const seed of lessons.SEED) assert.ok(list.some((l) => l.rule === seed.rule), `lost: ${seed.rule}`);
  }), { numRuns: 100, examples: [[Array.from({ length: 16 }, (_, i) => i)]] });
});
