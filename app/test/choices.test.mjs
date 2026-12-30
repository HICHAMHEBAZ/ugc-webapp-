import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newPerson, CHOICES, cleanChoices, refuseNote } from '../lib/persona.mjs';
import { riskyWords, lintSheet, assemblePrompt } from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const any = (k) => fc.option(fc.constantFrom(...Object.keys(CHOICES[k])), { nil: undefined });
const choices = fc.record({ sex: any('sex'), age: any('age'), skin: any('skin'), head: any('head'), outfit: any('outfit'), nails: any('nails') });
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const studioIn = (extra = {}) => createStudio({ dir: mkdtempSync(join(tmpdir(), 'pick-')), agents: demoAgents, media: demoMedia, persona: newPerson, ...extra });
const mug = { type: 'talking_creator', description: 'A blue mug', product: { name: 'mug' }, photos: { product: [png] } };

test('whatever is chosen is what is drawn, and the prompt passes the sheet rules', async () => {
  await fc.assert(fc.property(choices, fc.constantFrom('person', 'hands'), (c, who) => {
    const p = newPerson({ who, choices: c });
    const years = Number(/aged (\d+)/.exec(p.description)[1]);
    assert.ok(years >= 20 && years <= 65);
    if (c.age) assert.ok(years >= parseInt(c.age, 10) && (c.age === '50s' || years < parseInt(c.age, 10) + 10));
    if (c.sex) assert.match(p.description, new RegExp(`adult ${c.sex} `));
    if (c.skin) assert.ok(p.description.includes(CHOICES.skin[c.skin]));
    if (who === 'person' && c.sex === 'woman' && c.head) assert.equal(/hijab/.test(p.description), c.head === 'hijab');
    assert.deepEqual(lintSheet(p.prompt, [], 3000), []);
  }), { numRuns: 300 });
});

test('unknown choices are dropped, never passed on', async () => {
  await fc.assert(fc.property(fc.dictionary(fc.constantFrom(...Object.keys(CHOICES), '__proto__', 'x'), fc.anything()), (input) => {
    for (const [k, v] of Object.entries(cleanChoices(input))) assert.ok(Object.hasOwn(CHOICES[k], v));
  }));
});

test('a try-on presenter wears plain basics and the garment comes from the photo', async () => {
  await fc.assert(fc.property(choices, (c) => {
    assert.match(newPerson({ type: 'clothing_tryon', choices: c }).description, /Wears a plain fitted white T-shirt/);
  }));
  const job = { type: 'clothing_tryon', seconds: 4, aspect: '9:16', product: { name: 'kaftan' }, photos: { product: ['a.jpg'] }, sheets: { character: { file: 'c.jpg' } } };
  const prompt = assemblePrompt({ job, plan: { beats: ['walks', 'turns'], scene: 'room', sound: 'steps' } });
  assert.match(prompt, /Wears the garment in @Image1/);
  assert.doesNotMatch(prompt, /hair, hands, clothes/);
});

test('nothing covers an ear or neck product unless the shop chose it', () => {
  for (const product of ['silver earrings', 'gold necklace', 'boucles d\'oreilles']) {
    for (let i = 0; i < 100; i++) assert.doesNotMatch(newPerson({ product }).description, /hijab/);
  }
  assert.match(newPerson({ product: 'silver earrings', choices: { sex: 'woman', head: 'hijab' } }).description, /hijab/);
});

test('100% is a claim unless the shop\'s own words carry it', async () => {
  await fc.assert(fc.property(fc.constantFrom('natural', 'safe', 'pure', 'طبيعي'), fc.constantFrom('100%', '100 %', '100٪'), (w, n) => {
    assert.notEqual(riskyWords(`It is ${n} ${w}.`), null);
    assert.notEqual(riskyWords(`It is ${n} ${w}.`, 'A blue mug'), null);
  }));
  assert.equal(riskyWords('Try 100% Creatine today', 'BioTechUSA 100% Creatine Monohydrate'), null);
  assert.equal(riskyWords('100% natural', '100% Creatine'), '100% natural');
  assert.equal(riskyWords('This is 100%!', '100% cotton'), '100%');
  assert.equal(riskyWords('100% cotton, guaranteed', '100% cotton'), 'guaranteed');
  assert.equal(riskyWords('a 1100% or 3.100% figure'), null);
});

test('the shop\'s words settle a detail instead of being contradicted', () => {
  for (let i = 0; i < 30; i++) {
    const p = newPerson({ note: 'a woman aged 60, blonde hair' }).description;
    assert.match(p, /adult woman aged 60:/);
    assert.doesNotMatch(p.split('The shop asks')[0], /black hair|brown hair|hijab|bob/);
    assert.match(newPerson({ note: 'a man in his fifties' }).description, /aged (5\d|6[0-5])/);
  }
});

test('only adults: a child in the wish is refused before anything is made', () => {
  for (const note of ['a child', 'a 16 year old girl', 'aged 12', 'طفل', 'une ado']) {
    assert.ok(refuseNote(note), note);
    assert.throws(() => studioIn().create({ ...mug, notes: { character: note } }), { status: 400 }, note);
  }
  for (const note of ['a woman in her 20s', '25 years old', 'kind eyes, a barista', '']) assert.equal(refuseNote(note), '', note);
});

test('a saved person comes back free, and only for the key that saved them', async () => {
  let drawn = 0;
  const studio = studioIn({ media: { ...demoMedia, async sheet(i) { drawn++; return demoMedia.sheet(i); } } });
  const first = studio.create(mug, 'Shop A');
  await studio.makeSheet(first.id, 'character').done;
  studio.keep(first.id);
  assert.deepEqual(studio.kept('Shop A'), { person: true, hands: false });
  assert.deepEqual(studio.kept('Shop B'), { person: false, hands: false });

  drawn = 0;
  const again = studio.create({ ...mug, reuse: true }, 'Shop A');
  assert.equal(again.sheets.character.status, 'ready');
  assert.equal(again.sheets.character.prompt, first.sheets.character.prompt);
  await studio.run(again.id);
  assert.equal(drawn, 1, 'only the place is drawn');
  assert.equal(studio.create({ ...mug, reuse: true }, 'Shop B').sheets.character.status, 'none');

  await studio.makeSheet(again.id, 'character').done;
  assert.notEqual(again.sheets.character.prompt, first.sheets.character.prompt, 'redraw still draws a new person');
});

test('what one shop rejects teaches only that shop', async () => {
  const studio = studioIn();
  const before = studio.lessons('Shop B').map((l) => l.rule);
  const job = studio.create(mug, 'Shop A');
  await studio.run(job.id);
  await studio.generate(job.id, job.script.key).done;
  studio.feedback(job.id, 'bad', 'the mug turned green');
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(studio.lessons('Shop A').some((l) => /green/.test(l.rule)));
  assert.deepEqual(studio.lessons('Shop B').map((l) => l.rule), before);
  studio.forget('seed0', 'Shop A');
  assert.equal(studio.lessons('Shop B').length, before.length);
});
