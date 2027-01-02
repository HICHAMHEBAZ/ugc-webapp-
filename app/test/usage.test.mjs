// Where and how a product is used: read once, told to every worker, and checked before anything is paid for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { cleanUsage, usageCard, wrongPlace, thing, AREAS, WRONG } from '../lib/usage.mjs';
import { skeleton, faceless, plain, shotNotes, agree } from '../lib/skeleton.mjs';
import { cleanBrief, briefProblems, applyBrief } from '../lib/pro.mjs';
import { filmPlan } from '../lib/filming.mjs';
import { tempDir } from './support/tmp.mjs';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const jobOf = (name, usage, over = {}) => ({
  type: 'beauty_apply', seconds: 10, aspect: '9:16', filming: 'tripod', camera: 'tripod', direction: '', say: '', notes: {}, choices: {},
  photos: { product: ['p.png'], character: [], environment: [] }, sheets: { character: { status: 'ready', file: 'c.png' }, environment: { status: 'ready', file: 'e.png' } },
  product: { name, description: name, language: 'English', ...(usage ? { usage: cleanUsage(usage, { product: { name } }) } : {}) }, ...over,
});

test('a product that was not read still goes where its name says', () => {
  for (const [name, area] of [['Argan shampoo 250 ml', 'hair'], ['Rosemary hair oil', 'hair'], ['Vitamin C serum', 'face'], ['Hair serum', 'hair'], ['Matte lipstick', 'lips'], ['Eau de parfum', 'scent'], ['زيت الشعر', 'hair']]) {
    assert.equal(cleanUsage(null, jobOf(name)).area, area, name);
  }
  assert.equal(cleanUsage({ area: 'constructor' }, { type: 'bags_shoes', product: { name: 'Leather tote' } }).area, 'worn');
});

test('a product put where it does not go is seen, and one only shown beside the face is not', () => {
  for (const [area, words] of [
    ['hair', 'The right hand spreads the oil on the back of the left hand'], ['hair', 'One fingertip dabs a drop onto the cheek'], ['hair', 'She rubs it into her face.'],
    ['lips', 'The finger applies the lipstick to the cheek'], ['face', 'The hand massages the serum into the scalp'], ['scent', 'She sprays it onto her face'],
  ]) assert.ok(wrongPlace(area, words), `${area}: ${words}`);
  for (const [area, words] of [
    ['hair', 'The right hand holds the bottle beside the cheek, the thumb on its front'], ['hair', 'The fingertips massage the oil into the scalp'], ['hair', 'She drips one drop on her palm, then works it into the lengths of her hair'],
    ['face', 'One fingertip dabs the serum on the cheek'], ['lips', 'She applies the lipstick to the lower lip'], ['scent', 'She sprays it once on the neck'], ['home', 'The hand spreads the cream on the bread'], ['none', 'He rubs it on his face'],
  ]) assert.equal(wrongPlace(area, words), '', `${area}: ${words}`);
});

test('an action in the wrong place never reaches the card, and a card is cut at whole words', () => {
  assert.equal(cleanUsage({ area: 'hair', act: 'rubs a drop on the back of the hand' }).act, '');
  const long = cleanUsage({ area: 'hair', how: `${'massage '.repeat(60)}` }).how;
  assert.ok(long.length <= 240 && long.endsWith('massage'));
  assert.deepEqual(cleanUsage({ area: 'hair', items: ['one bottle'] }).items, []);
});

test('each item of a pack is named, and a shot holds one of them', () => {
  const job = jobOf('Hair growth set', { area: 'hair', act: 'presses the dropper at the roots', items: ['amber dropper bottle, 30 ml: oil for the roots', 'white tube: shampoo', 'pink jar: mask'] });
  assert.match(usageCard(job), /3 separate items/);
  assert.equal(thing(job), 'the amber dropper bottle in @Image1');
  const shots = filmPlan(job).shots.map((s) => s.action).join(' ');
  assert.match(shots, /the amber dropper bottle in @Image1/);
  assert.match(shots, /presses the dropper at the roots/);
  assert.doesNotMatch(shots, /back of the|cheek/);
});

test('for every area the plain shots never put the product in the wrong place', () => {
  for (const area of Object.keys(AREAS)) for (const type of ['beauty_apply', 'talking_creator', 'hands_only']) for (const n of [1, 2, 3, 5]) for (const way of [0, 1, 2]) {
    for (const [action] of plain(jobOf('thing', { area }, { type }), n, way)) assert.equal(wrongPlace(area, action), '', `${type} ${area}: ${action}`);
  }
});

test('the skeleton gives the jobs of the shots and the card, and no finished shot', () => {
  const text = skeleton(jobOf('Hair oil', { area: 'hair', how: 'A few drops on the scalp.' }), 3, ['a', 'b', 'c']);
  assert.match(text, /On the hair or scalp/);
  assert.doesNotMatch(text, /cheek|back of the (left )?hand/i);
});

test('the look of a pack item may be named in a shot, and an invented material is refused before the pictures', () => {
  const job = jobOf('Hair pack', { area: 'hair', items: ['black bottle with gold cap: shampoo', 'white stamp: scalp tool'] }, { pro: {} });
  const problems = (action) => briefProblems(job, cleanBrief({ idea: 'x', beats: beats(action) }, job)).filter((p) => /not in your description/.test(p));
  assert.deepEqual(problems('The right hand lifts the black bottle with gold cap in @Image1'), []);
  assert.equal(problems('The right hand lifts the diamond bottle').length, 1);
});

const beats = (action, more = {}) => Array.from({ length: 3 }, (_, i) => ({ says: 'Look at this little bottle right here now', framing: ['Selfie, head and chest', 'Only the product and the fingers, 20 cm', 'Head and shoulders at 60 cm'][i], action: i === 1 ? action : 'The right hand lifts the product in @Image1', sfx: 'a tap', ...(i === 1 ? more : {}) }));
const WRONG_SHOT = 'The right hand spreads a drop of oil on the back of the left hand';

test('a brief is held back for a wrong place, and for words on the screen in any field', () => {
  const job = jobOf('Hair oil', { area: 'hair' }, { pro: {} });
  const problems = (b) => briefProblems(job, cleanBrief({ idea: 'Oil at the roots', beats: b }, job));
  assert.ok(problems(beats(WRONG_SHOT)).some((p) => p.startsWith(WRONG) && /shot 2/.test(p)));
  assert.ok(!problems(beats('The fingertips massage a drop into the scalp')).some((p) => p.startsWith(WRONG)));
  for (const k of ['sfx', 'silent', 'face']) assert.ok(problems(beats('The fingertips massage a drop into the scalp', { [k]: 'a caption appears' })).some((p) => /captions or text on screen/.test(p)), k);
});

test('a close shot of the product is given no face, and no field ends in the middle of a word', () => {
  const job = jobOf('Hair oil', { area: 'hair' }, { pro: {} });
  const brief = cleanBrief({ idea: 'x', beats: beats(`The fingertips ${'massage '.repeat(80)}`, { face: 'a warm smile' }) }, job);
  assert.ok(faceless(brief.beats[1].framing) && brief.beats[1].action.endsWith('massage'));
  brief.beats[0].face = 'a warm smile';
  applyBrief(job, brief, (_, line) => line);
  assert.match(job.pro.cues[0], /Face: a warm smile/);
  assert.doesNotMatch(job.pro.cues[1] ?? '', /Face:/);
});

test('a shot whose only sound is talking gets the sound of its action', () => {
  const job = jobOf('Hair oil', { area: 'hair' });
  for (const sfx of ['voice talking', 'voice', '']) assert.notEqual(filmPlan(job, { shots: [{ sfx }, { sfx: 'a cap click' }, {}] }).shots[0].sfx, sfx, sfx);
  assert.equal(filmPlan(job, { shots: [{}, { sfx: 'a cap click' }, {}] }).shots[1].sfx, 'a cap click');
});

test('shots framed alike or with many actions are told to their planner', () => {
  const notes = shotNotes([{ framing: 'Selfie, head and chest', action: 'lifts it' }, { framing: 'selfie head and chest', action: 'lifts it, opens it, pours it, shakes it and sips' }]);
  assert.equal(notes.length, 2);
});

const usage = { area: 'hair', how: 'A few drops on the scalp.', act: 'parts the hair at the roots and presses a fingertip there', never: 'the hands or the face', items: [], stated: false };
const LINE = 'You know that dry feeling at the roots, this one is made for the scalp, and a few drops is all you take.';
function studioWith({ agents = {}, jev = null, media = demoMedia } = {}) {
  return createStudio({ dir: tempDir('usage-'), media, jev, pollMs: 1, maxPolls: 3, cap: 100, agents: {
    ...demoAgents, brief: async () => ({ name: 'Hair oil', language: 'English', type: 'beauty_apply', parts: '', photo_problem: '', facts: [], usage }),
    direct: async () => ({ photo_shows_product: true, options: [{ idea: 'Oil at the roots', line: LINE, tone: 'excited' }], unresolved: [] }), ...agents } });
}
const order = (o = {}) => ({ type: 'beauty_apply', seconds: 10, description: 'A hair oil for the scalp.', product: { name: 'Hair oil', language: 'English' }, photos: { product: [png] }, ...o });
const shotsWith = (action) => async () => ({ ambient: '', shots: beats(action).map(({ framing, action: a, sfx }) => ({ framing, action: a, sfx })) });

test('Quick: a planner that puts hair oil on a hand is told, and after one rewrite the plain shots are filmed', async () => {
  const told = [];
  const studio = studioWith({ agents: { scenes: async (x) => { told.push(x.problems); return shotsWith(WRONG_SHOT)(); } } });
  const job = studio.create(order({ angles: true }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 10 }).done;
  assert.equal(told.length, 2);
  assert.ok(told[1].some((p) => p.startsWith(WRONG)));
  assert.equal(job.script.status, 'ready');
  assert.doesNotMatch(job.script.prompt, /back of the left hand/);
  assert.ok(job.direct.unresolved.some((u) => /Where it goes/.test(u)));
});

test('Quick: a planner that listens is filmed, and every shot of it is from the card', async () => {
  let n = 0;
  const studio = studioWith({ agents: { scenes: async () => shotsWith(n++ ? 'The fingertips massage a drop into the scalp' : WRONG_SHOT)() } });
  const job = studio.create(order({ angles: true }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 10 }).done;
  assert.equal(n, 2);
  assert.match(job.script.prompt, /massage a drop into the scalp/);
});

test('a script typed by hand is held to the card too', async () => {
  const studio = studioWith();
  const job = studio.create(order({ angles: true }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 10 }).done;
  await studio.writeScript(job.id, `${job.script.prompt}\nThe right hand spreads the oil on the back of the left hand.`).done;
  assert.ok(job.script.violations.some((v) => v.startsWith(WRONG)), JSON.stringify(job.script.violations));
  assert.throws(() => studio.generate(job.id, job.script.key));
});

test('Pro: a brief that uses the product wrongly pays for no picture, also when only the reviewer sees it', async () => {
  for (const seen of ['code', 'reviewer']) {
    let drawn = 0, wrong = false;
    const jev = { review: async (state, faults) => (seen === 'reviewer' && wrong && faults.place ? [faults.place] : []), guard: async () => [], pickLine: async () => null };
    const studio = studioWith({ jev, media: { ...demoMedia, sheet: async (...a) => { drawn++; return demoMedia.sheet(...a); } } });
    const job = studio.create(order({ pro: true }));
    await studio.run(job.id);
    await studio.replan(job.id, { angle: 0 }).done;
    assert.equal(job.direct.status, 'review', job.direct.error);
    const brief = structuredClone(job.pro.brief);
    if (seen === 'code') brief.beats[1].action = WRONG_SHOT;
    wrong = true;
    await (await studio.approveBrief(job.id, { brief })).done;
    assert.equal(job.pro.approved, false, seen);
    assert.ok(job.direct.problems.some((p) => p.startsWith(WRONG)), seen);
    assert.equal(drawn, 0);
  }
});

test('a person corrects the card: it is kept as stated, and an untouched one stays a guess', async () => {
  const studio = studioWith();
  const job = studio.create(order({ angles: true }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 10 }).done;
  await studio.setFacts(job.id, { name: 'Hair oil', usage }).done;
  assert.equal(job.product.usage.stated, false);
  await studio.setFacts(job.id, { name: 'Beard oil', usage: { ...usage, area: 'face', act: 'dabs one drop on the cheek' } }).done;
  assert.deepEqual([job.product.usage.area, job.product.usage.stated], ['face', true]);
  assert.match(job.script.prompt, /dabs one drop on the cheek/);
});

test('the number that is said is the number that is filmed', () => {
  const act = (line, ...actions) => agree(line, actions.map((action) => ({ action }))).map((s) => s.action);
  assert.deepEqual(act('Two sprays and I am out the door.', 'Lifts the bottle', 'The right hand sprays the neck once.'), ['Lifts the bottle', 'The right hand sprays the neck twice.']);
  assert.deepEqual(act('Three drops is all you take', 'One drop falls on the scalp.'), ['Three drops falls on the scalp.']);
  assert.deepEqual(act('deux gouttes le soir', 'Presses one small drop onto the cheek'), ['Presses two small drops onto the cheek']);
  assert.deepEqual(act('غير قطرتين ديال الزيت', 'one drop on the parting'), ['two drops on the parting']);
  // Nothing to correct: a range, no number, the right number, the right total, or another thing counted.
  for (const [line, ...shots] of [['Two or three drops', 'one drop lands'], ['A few drops', 'one drop lands'], ['Two sprays', 'sprays the neck twice'], ['Two sprays', 'sprays the neck once', 'sprays the wrist once'], ['Two sprays', 'The right hand lifts the spray bottle once'], ['This one is for two people', 'sprays once'], ['Ten drops', 'one drop lands']]) assert.deepEqual(act(line, ...shots), shots, line);
});

test('the plan of a video follows the words, and a shot without a face is given no expression', () => {
  const job = jobOf('Hair oil', { area: 'hair', act: 'presses one drop onto the parting' }, { seconds: 6, line: { line: 'Two drops, right at the roots.' } });
  const shots = [{ framing: 'Head and chest, 60 cm away', action: 'Lifts the bottle', sfx: 'sleeve' }, { framing: 'From 20 cm, the parting and the fingertips fill the picture', action: 'Presses one drop onto the parting', sfx: 'a tap' }];
  const plan = filmPlan(job, { shots });
  assert.match(plan.beats.join(' '), /two drops onto the parting/i);
  assert.doesNotMatch(plan.expression, /Shot 2/);
  assert.match(plan.expression, /Shot 1: .* As shot 1 ends: /);
  for (const f of ['Selfie, the fingertips at the hair', 'The face fills the picture, a hand beside it', 'Head and shoulders, the hair in view']) assert.ok(!faceless(f), f);
});

test('the reviewer of the Quick shots reads the words said over them', async () => {
  let seen = '';
  const studio = studioWith({ agents: { scenes: shotsWith("The fingertips massage a drop into the scalp") }, jev: { review: async (text, ask) => { if (ask.clash) seen = text; return []; } } });
  const job = studio.create(order({ angles: true, direction: "calm evening" }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 10 }).done;
  assert.match(seen, /Words said over them, in order: "\S/);
});
