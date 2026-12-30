// The stage from the brief to the writer's request: orchestrator concepts, Jev's choices, "Try another", lessons.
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
import { candidatesFor, BANK } from '../lib/bank.mjs';
import * as lessons from '../lib/lessons.mjs';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const rules = (more = {}) => ({ do: [], dont: [], ...more });
const concept = (idea, more = {}) => ({ idea, hook: 'The product arrives', setting: 'a kitchen table', tone: 'calm', ...more });
const KITCHEN = concept('She sets it on the kitchen table and turns it to the light', { hook: 'A hand sets it down', setting: 'a kitchen table with a tea glass' });
const BALCONY = concept('She leans on the balcony rail and lifts it to the sky', { hook: 'Wind in the hair', setting: 'a narrow balcony with plants' });
const plan = (beats) => ({
  scene: 'A plain room', layout: 'A table 120 cm long', camera: 'Phone on a tripod',
  left_hand: '', right_hand: '', behaviour: 'Calm', expression: 'Lips closed', movement: 'It moves 2 cm',
  beats: Array.from({ length: beats }, (_, i) => `The person moves ${i + 1} cm`), spoken_line: 'Look here', sound: 'cloth', not_in_video: [],
});

/** A studio with the real agents and Jev behind a fake network. `sent` keeps every request body. */
function rig({ concepts = [KITCHEN], writerRules = rules(), pattern, noul = () => 0.01, violations, learnt = () => [], writerFails = () => false, useJev = true } = {}) {
  const sent = [];
  const reply = (body) => ({ ok: true, status: 200, json: async () => body });
  const fake = async (url, init) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/decisions')) {
      const [name] = Object.keys(body.questions);
      sent.push({ worker: `jev:${name}`, state: body.state, offered: Object.keys(body.questions[name].criteria ?? {}) });
      if (name === 'pattern') {
        const offered = Object.keys(body.questions.pattern.criteria);
        return reply({ answers: { pattern: { choice: offered.includes(pattern) ? pattern : offered[0] } } });
      }
      if (name === 'concept') return reply({ answers: { concept: { choice: 'c1' } } });
      return reply({ answers: Object.fromEntries(Object.keys(body.questions).map((k) => [k, { noul: noul(k) }])) });
    }
    const worker = body.response_format.json_schema.name;
    const text = body.messages[1].content.at(-1).text;
    sent.push({ worker, text, system: body.messages[0].content });
    if (worker === 'writer' && writerFails()) return { ok: false, status: 500, json: async () => ({ error: { message: 'down' } }) };
    const answer = {
      orchestrator: () => ({ photo_shows_product: true, purpose: { who: 'w', action: 'a', proof_shot: 'p' }, insight: 'n', concepts: structuredClone(concepts), character: rules(), environment: rules(), writer: writerRules, unresolved: [] }),
      character: () => ({ prompt: 'An invented adult, natural skin, plain top.' }),
      environment: () => ({ prompt: 'A plain room with a wooden table by a window.', layout: 'Room 300 cm by 300 cm.' }),
      writer: () => plan(body.response_format.json_schema.schema.properties.beats.maxItems >= 3 && /exactly 3 beats/.test(body.messages[0].content) ? 3 : 2),
      checker: () => ({ violations: violations ?? [] }),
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

// ---------- patterns against frame, length and shots ----------
const WRONG_FOR = {
  necklace: ['gem-wrist-rotate', 'gem-folded-ring', 'gem-hair-tuck', 'gem-profile-look'],
  ring: ['gem-hand-to-collar', 'gem-hair-tuck', 'gem-profile-look'],
  earrings: ['gem-wrist-rotate', 'gem-folded-ring', 'gem-hand-to-collar'],
  bracelet: ['gem-folded-ring', 'gem-hair-tuck', 'gem-profile-look', 'gem-hand-to-collar'],
};
test('no filming style for another part of the body is offered for a piece of jewellery', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(...Object.keys(WRONG_FOR)), async (piece) => {
    const r = rig();
    await make(r, { description: `Silver ${piece}`, product: { name: piece } });
    const { offered } = r.last('jev:pattern');
    assert.deepEqual(offered.filter((id) => WRONG_FOR[piece].includes(id)), []);
    assert.ok(offered.length >= 2, 'there is still a choice');
  }), { numRuns: 8 });
});

test('with cuts, the writer is never told by the chosen style not to cut', async () => {
  const all = BANK.flatMap((e) => e.types.map((type) => [type, e.id]));
  await fc.assert(fc.asyncProperty(fc.constantFrom(...all), fc.constantFrom(9, 10), async ([type, id], seconds) => {
    const r = rig({ pattern: id });
    await make(r, { type, seconds });
    assert.doesNotMatch(r.last('writer').text, /^DO NOT: .*\bcut to\b/im, id);
  }), { numRuns: 60, examples: [[['unboxing', 'box-slow-lid-push'], 10]] });
});

test('with cuts, a product rule from the orchestrator cannot forbid them', async () => {
  const forbid = ['No zooming, cutting or changing camera angle.', 'Do not cut or change the camera angle.', 'No cuts.'];
  const fine = 'Keep the cut of the pendant as in the photo.';
  await fc.assert(fc.asyncProperty(fc.constantFrom(...forbid), fc.constantFrom(9, 10), async (bad, seconds) => {
    const r = rig({ writerRules: rules({ dont: [bad, fine] }) });
    await make(r, { seconds });
    const { system } = r.last('writer');
    assert.ok(!system.includes(bad), bad);
    assert.ok(system.includes(fine), 'the harmless rule stays');
  }), { numRuns: 6 });
});

// ---------- "Try another" ----------
test('"Try another" still tells Jev the shop\'s wish and the length', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('keep my hands out of the picture', 'near a window', 'no mirror'), fc.constantFrom(5, 8, 10), async (direction, seconds) => {
    const r = rig();
    const job = await make(r, { direction, seconds });
    await r.studio.restyle(job.id).done;
    const { state } = r.last('jev:pattern');
    assert.ok(state.includes(direction), 'wish');
    assert.ok(state.includes(`${seconds} seconds`), 'length');
  }), { numRuns: 6 });
});

test('"Try another" changes only the filming style; the idea, its words and its place stay', async () => {
  const r = rig({ concepts: [KITCHEN, BALCONY] });
  const job = await make(r);
  const before = structuredClone(job.direct), lines = structuredClone(job.lines);
  await r.studio.restyle(job.id).done;
  assert.notEqual(job.direct.pattern, before.pattern);
  assert.deepEqual([job.direct.idea, job.direct.hook, job.direct.setting, job.lines], [KITCHEN.idea, KITCHEN.hook, KITCHEN.setting, lines]);
});

test('after another idea is chosen, redrawing the place does not pair it with the old setting', async () => {
  const r = rig({ concepts: [KITCHEN, BALCONY] });
  const job = await make(r);
  await r.studio.useIdea(job.id, 1).done;
  assert.equal(job.direct.idea, BALCONY.idea);
  assert.equal(job.direct.ideaBy, 'you');
  assert.equal(job.sheets.environment.setting, KITCHEN.setting, 'the page can say that the picture is for another idea');
  await r.studio.makeSheet(job.id, 'environment').done;
  const { text } = r.last('environment');
  assert.ok(!(text.includes(BALCONY.idea) && text.includes(KITCHEN.setting)), text);
});

test('"Try another" that cannot write a script leaves the choices as they were', async () => {
  let down = false;
  const r = rig({ concepts: [KITCHEN, BALCONY], writerFails: () => down });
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
