// How long a video is, how fast it is said and how it ends; who speaks in it; and what the shop typed itself.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { craftNotes, cleanBrief, writeBrief, briefProblems } from '../lib/pro.mjs';
import { sameFraming } from '../lib/skeleton.mjs';
import { filmPlan, isSelfie } from '../lib/filming.mjs';
import { tempDir } from './support/tmp.mjs';

const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const order = (o = {}) => ({ type: 'talking_creator', description: 'A clay cup.', product: { name: 'clay cup', language: 'English' }, photos: { product: [png] }, ...o });
const words = (n) => Array.from({ length: n }, (_, i) => `w${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}`).join(' ');
const studioWith = (o = {}) => createStudio({ dir: tempDir('length-'), agents: demoAgents, media: demoMedia, pollMs: 1, maxPolls: 3, ...o });
const pro = (o = {}) => ({ type: 'talking_creator', seconds: 10, product: { name: 'clay cup', language: 'English', description: 'A clay cup.' }, choices: {}, notes: {}, sheets: {}, pro: {}, photos: { product: [] }, ...o });

test('every script leaves room after the last word and says so in its last shot', async () => {
  for (const seconds of [6, 10, 20]) for (const pace of Object.keys(core.PACES)) {
    const studio = studioWith(), job = studio.create(order({ seconds, pace, say: words(core.spokenLimit(seconds, pace)) }));
    await studio.run(job.id);
    assert.deepEqual(job.script.violations, [], `${seconds} ${pace}`);
    const end = core.speechWindow(seconds)[1], shots = job.script.prompt.split('\n').filter((l) => /^[\d.]+s to /.test(l));
    assert.ok(seconds - end > 0.89);
    assert.equal(shots.length, core.shotCount(seconds));
    assert.ok(shots.at(-1).includes(`By ${end}s the last word is finished`));
    assert.match(job.script.prompt, new RegExp(`nobody speaks from ${end}s to ${seconds}s`.replaceAll('.', '\\.')));
  }
});

test('a shot lasts as long as its words, the shots touch and none is too short to see', () => {
  fc.assert(fc.property(fc.constantFrom(6, 10, 20), fc.array(fc.integer({ min: 0, max: 30 }), { minLength: 5, maxLength: 5 }), (seconds, all) => {
    const n = core.shotCount(seconds), times = core.beatTimes(n, seconds, all.slice(0, n));
    assert.equal(times[0][0], 0);
    assert.equal(times.at(-1)[1], seconds);
    times.forEach(([from, to], i) => { assert.ok(to - from >= 1.3, JSON.stringify(times)); if (i) assert.equal(from, times[i - 1][1]); });
  }));
});

test('the suggested length is the shortest the typed words fit, and never the longest by itself', () => {
  for (const n of [1, 13, 14, 25, 26, 53]) {
    const seconds = core.suggestedLength({ say: words(n) });
    assert.ok(n <= core.spokenLimit(seconds));
    assert.ok(core.LENGTHS.every((l) => l.seconds >= seconds || core.spokenLimit(l.seconds) < n));
  }
  assert.equal(core.suggestedLength({ description: 'A clay cup.' }), 6);
  assert.equal(core.suggestedLength({ description: words(200), voices: ['a'], direction: words(40), fact: words(30) }), 10);
});

test('words the shop typed count as its own statement, and a refusal names the words at fault', async () => {
  const facts = [];
  const jev = { pickType: async () => null, pickLine: async () => null, guard: async (text, prompt) => { facts.push(text); return prompt.includes('clears your skin') ? ['The script promises a health result.'] : []; } };
  const studio = studioWith({ jev });
  const good = studio.create(order({ seconds: 6, say: 'Fresh and feminine, it lasts for hours and smells so good' }));
  await studio.run(good.id);
  assert.deepEqual(good.script.violations, []);
  assert.ok(facts.some((f) => f.includes('The shop also states: Fresh and feminine, it lasts for hours')));
  const bad = studio.create(order({ seconds: 6, say: 'It smells so good, it clears your skin' }));
  await studio.run(bad.id);
  const named = bad.script.violations.find((v) => v.startsWith('Change these words'));
  assert.match(named, /“it clears your skin”/);
  assert.doesNotMatch(named, /“It smells so good”/);
});

test('two voices need nine seconds; with a friend filming, both hands are free', () => {
  const brief = (voice) => ({ cast: { companion: { voice, sex: 'man', age: '30s' } }, beats: [] });
  for (const [seconds, voice] of [[6, 'none'], [10, 'off'], [20, 'off']]) assert.equal(cleanBrief(brief('off'), pro({ seconds })).cast.companion.voice, voice);
  const alone = pro({ filming: 'handheld' }), friend = pro({ filming: 'handheld', pro: { story: { voice: 'off', shots: [] } } });
  assert.ok(isSelfie(alone) && !isSelfie(friend));
  assert.match(filmPlan(alone).camera, /held in the left hand/);
  assert.match(filmPlan(friend).camera, /held by a friend/);
});

test('the planner of the shots hears of shots that look alike, Arabic directions and a hand that is not free, and nothing is held back for it', async () => {
  assert.ok(sameFraming('Selfie, chest up, face and product', 'selfie chest up, product and face'));
  assert.ok(!sameFraming('Selfie from 45 cm, head and chest', 'Only the product and the fingers from 20 cm'));
  const heard = [], agents = { pro: async (x) => {
    if (x.step === 'shots' && x.problems?.length) heard.push(x.problems);
    const out = await demoAgents.pro(x);
    if (x.step === 'script') out.beats[0].feel = 'صوت دافئ';
    if (x.step === 'shots') out.beats.forEach((b) => { b.framing = 'Chest up, facing the phone'; b.action = 'Lifts it with both hands'; });
    return out;
  } };
  const { brief, problems } = await writeBrief({ agents, job: pro({ filming: 'handheld' }), images: [], check: async () => [] });
  assert.match(heard[0].join(' '), /Shot 1: write feel.*English/);
  assert.match(heard[0].join(' '), /Shot 2 is framed like shot 1/);
  assert.match(heard[0].join(' '), /left hand holds the phone/);
  assert.equal(heard.length, 1);
  assert.equal(brief.beats[0].feel, '');
  assert.deepEqual(problems, []);
  assert.ok(craftNotes(pro(), brief).length > 0);
});

test('a brief written when six seconds had three shots keeps them', () => {
  const beats = ['hook', 'proof', 'payoff'].map((role) => ({ role, says: 'one two', action: 'a', silent: 's' })), cast = {};
  const job = pro({ seconds: 6, pro: { brief: { beats } } });
  assert.deepEqual(cleanBrief({ beats, cast }, job).beats.map((b) => b.role), ['hook', 'proof', 'payoff']);
  assert.deepEqual(cleanBrief({ beats, cast }, pro({ seconds: 6 })).beats.map((b) => b.role), ['hook', 'payoff']);
});

test('a second person who is given nothing to do is named, not dropped in silence', () => {
  const at = (voice, beat = {}, seconds = 20) => {
    const job = pro({ seconds }), says = { says: 'one two', action: 'a' };
    return briefProblems(job, cleanBrief({ cast: { companion: { voice, sex: 'man', age: '30s' } }, beats: [{ ...says, ...beat }, says, says, says, says] }, job)).filter((p) => /choose "Nobody else"/.test(p)).length;
  };
  assert.deepEqual([at('none'), at('off'), at('off', { reply: 'really?' }), at('seen'), at('seen', { other: true }), at('seen', { reply: 'really?' }), at('off', {}, 6)], [0, 1, 0, 1, 0, 0, 0]);
});
