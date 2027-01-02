// The plain skeleton, filmed when nobody wrote the shots: for every length and way of filming, must pass the gate that guards the money.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { TONES, filmPlan } from '../lib/filming.mjs';
import { PLACES, newPlace, usualPlace } from '../lib/places.mjs';

const NAMES = { jewelry: ['silver necklace', 'hoop earrings', 'silver ring', 'silver bracelet'] };
function* jobs() {
  for (const type of Object.keys(TYPES)) for (const name of NAMES[type] ?? ['clay cup']) for (const filming of ['handheld', 'tripod']) for (const seconds of [4, 5, 6, 8, 10, 20]) for (const photos of [1, 2]) {
    const place = newPlace({ place: usualPlace(type), type, pick: (l) => l[l.length - 1] });
    const job = {
      type, seconds, filming, aspect: '9:16', camera: filming, direction: '', say: '', notes: {}, choices: {},
      photos: { product: Array.from({ length: photos }, (_, i) => `p${i}.png`), character: [], environment: [] },
      product: { name, description: `A ${name}.`, language: 'English', size: '8 cm' },
      sheets: { ...(TYPES[type].who === 'none' ? {} : { character: { status: 'ready', file: 'c.png' } }), environment: { status: 'ready', file: 'e.png', ...place } },
    };
    for (const way of [0, 1]) yield [{ ...job, product: { ...job.product, usage: { area: 'home', how: '', act: way ? '' : 'presses it once onto the board', never: '', items: [], stated: false } }, direct: { way, tone: 'teasing' } }, { id: `${type} ${way}` }];
  }
}
const build = (job) => {
  const plan = { ...filmPlan(job), spoken_line: 'Look at this one right here.' };
  return { plan, prompt: core.assemblePrompt({ job: { ...job, scenes: { ambient: '', shots: plan.shots } }, plan }) };
};

test('every type, length and way of filming passes the gate with full detail', () => {
  let n = 0;
  for (const [job, p] of jobs()) {
    const { plan, prompt } = build(job), at = `${p.id} ${job.filming} ${job.seconds}s`;
    assert.deepEqual(core.lint(job, prompt), [], `${at}\n${prompt}`);
    assert.deepEqual(core.thin(plan, TYPES[job.type].who), [], at);
    assert.doesNotMatch(prompt, /\{[PU]\}/);
    n++;
  }
  assert.ok(n > 400, String(n));
});

test('from 9 seconds the proof shot or the one before it is a close-up of the product, never a talking face; 6 seconds are two shots that answer each other', () => {
  for (const [job, p] of jobs()) {
    const { plan } = build(job);
    assert.equal(plan.shots.length, core.shotCount(job.seconds));
    assert.equal(new Set(plan.shots.map((s) => s.framing)).size, plan.shots.length);
    if (plan.shots.length > 2) {
      // In a long video the close view is the fourth shot, where the proof is; in a ten second one it is the second.
      const close = plan.shots[plan.shots.length >= 5 ? 3 : 1];
      assert.match(close.framing, /Close-up from|only the product/, p.id);
      assert.doesNotMatch(close.framing + close.action, /\b(face|mouth|eyes)\b/, p.id);
    }
  }
});

test('a phone held by the person leaves one free hand', () => {
  for (const [job, p] of jobs()) {
    if (job.filming !== 'handheld' || job.type === 'clothing_tryon' || job.type === 'bags_shoes') continue;
    assert.doesNotMatch(filmPlan(job).shots.map((s) => s.action).join(' '), /both hands|left hand/i, p.id);
  }
});

test('asking for another way always opens the video differently', () => {
  for (const [job] of jobs()) assert.notEqual(filmPlan(job).shots[0].action, filmPlan({ ...job, direct: { ...job.direct, way: job.direct.way + 1 } }).shots[0].action, `${job.type} ${job.seconds}`);
});

test('a ring-light stand and a phone in the hand look different, and both look like a phone', () => {
  for (const [job] of jobs()) {
    const look = build(job).prompt.split('\n').find((l) => l.startsWith('LOOK:'));
    assert.match(look, /Snapchat story shot on an iPhone/);
    assert.equal(/ring light straight from the front/.test(look), job.filming === 'tripod');
  }
});

test('a shot the shop asked to change wins, and an empty or refused field falls back to the skeleton', () => {
  for (const [job] of jobs()) {
    const base = filmPlan(job).shots, plan = filmPlan(job, { shots: [{ framing: '', action: 'The right hand waves the product once', sfx: '' }] });
    assert.equal(plan.shots[0].framing, base[0].framing);
    assert.match(plan.beats[0], /waves the product once/);
  }
});

test('an act that promises or asks for a film effect is replaced by a plain one', () => {
  const [job] = [...jobs()].find(([j]) => j.type === 'hands_only' && j.seconds === 10);
  const with_ = (act) => filmPlan({ ...job, product: { ...job.product, usage: { ...job.product.usage, act } } }).shots[1].action;
  for (const act of ['cures the pain at once', 'presses it in slow motion', '']) assert.match(with_(act), /turns it by a few degrees/);
  assert.match(with_('presses it once onto the board'), /presses it once onto the board/);
});

test('every tone passes the gate', () => {
  const [job] = [...jobs()].find(([j]) => j.type === 'talking_creator' && j.seconds === 10);
  for (const tone of Object.keys(TONES)) assert.deepEqual(core.lint(job, build({ ...job, direct: { ...job.direct, tone } }).prompt), [], tone);
});

test('every place is drawn empty, passes the sheet rules and never names the product', () => {
  for (const place of Object.keys(PLACES)) for (const type of Object.keys(TYPES)) for (const words of [[], ['lamp'], ['teapot', 'bowl'], ['towel']]) for (const pick of [(l) => l[0], (l) => l[l.length - 1]]) {
    const made = newPlace({ place, type, words, pick });
    assert.deepEqual(core.lintSheet(made.prompt, words, 2500, true), [], `${place} ${words}`);
    assert.ok(made.layout.length > 250 && core.roomOnly(made.layout) === made.layout, made.layout);
    assert.deepEqual(core.conflicts(made.layout), []);
  }
});

test('every type says its tempo, voice, face, body, breaths, feeling, loudness, room sound and action sounds, so the video model guesses none', () => {
  const said = 'Look at this one right here.';
  for (const [job, p] of jobs()) {
    const { prompt } = build(job), who = TYPES[job.type].who, at = `${p.id} ${job.filming} ${job.seconds}s`;
    const line = (name) => prompt.split('\n').find((l) => l.startsWith(`${name}:`)) ?? '';
    assert.match(line('VOICE'), new RegExp(`${core.wordCount(said)} words in .* seconds.*Accent:.*phone's own microphone`), at);
    assert.match(line('AMBIENT'), /(lived-in room|open air), \p{L}+.*never dead silence, quieter than the voice/u, at);
    if (core.isMultiShot(job.seconds)) assert.match(line('SFX'), new RegExp(Array.from({ length: core.shotCount(job.seconds) }, (_, i) => `Shot ${i + 1}: .+`).join(' ')), at);
    if (who === 'person') { assert.match(line('FACE AND EXPRESSION'), /Lips?.*teeth/i, at); assert.ok(line('BEHAVIOUR').length > 120, at); }
    assert.deepEqual(core.unreal(job, prompt), [], at);
    // Each part is guarded: without it the script cannot be paid for.
    for (const name of ['AMBIENT', 'SFX', 'BREATHS', 'FEELING', 'LOUDNESS', 'PRODUCT MOVEMENT', ...(who === 'none' ? [] : ['BEHAVIOUR']), ...(who === 'person' ? ['FACE AND EXPRESSION'] : [])]) {
      assert.equal(core.unreal(job, prompt.replace(line(name), `${name}: natural`)).length, 1, `${at} ${name}`);
    }
  }
});

test('a line is said at an easy speed and always ends 0.9 s before the cut; the shop can ask for calm or fast', () => {
  assert.deepEqual([core.spokenMin(10), core.spokenLimit(10), core.speechWindow(10)], [19, 25, [0.3, 9.1]]);
  assert.deepEqual([core.spokenMin(6), core.spokenLimit(6)], [10, 13]);
  for (const s of [6, 10, 20]) assert.ok(core.spokenLimit(s, 'calm') < core.spokenLimit(s) && core.spokenLimit(s) < core.spokenLimit(s, 'fast'));
  assert.equal(core.spokenLimit(10, 'constructor'), core.spokenLimit(10));
});

test('a video without people never names a hand or a finger in its shots', () => {
  for (const [job, p] of jobs()) if (TYPES[job.type].who === 'none') {
    const shots = build(job).prompt.split('\n').filter((l) => /^[\d.]+s to /.test(l)).join(' ');
    assert.doesNotMatch(shots, /\b(hands?|fingers?|thumbs?|person)\b/i, p.id);
  }
});
