// Every video directs its own sound: where the speaker breathes, what they feel shot by shot, where the voice gets loud,
// and the background of that one video. The first real videos came out wall to wall, at one level, with little or
// nothing behind the voice. These properties hold for any type, length, tone, place, words and director answer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { TONES, presetsFor, presetPlan } from '../lib/presets.mjs';
import { PLACES, newPlace, usualPlace } from '../lib/places.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { compile } from '../lib/charters.mjs';
import { tempDir } from './support/tmp.mjs';

const WORDS = ['واش', 'وجهك', 'كيبان', 'طافي', 'فالصباح', 'شوفي', 'هاد', 'السيروم', 'كينور', 'البشرة', 'خفيف', 'بزاف', 'ديريه', 'قبل', 'الكريم', 'مرتاحة', 'look', 'this', 'one', 'sits', 'by', 'the', 'sink', 'so', 'you', 'grab', 'it', 'every', 'morning', 'before', 'work'];
// Each word once, so that no sentence can repeat; with any punctuation, or none at all.
const spoken = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 1, maxLength: 28 })
  .chain((words) => fc.array(fc.constantFrom('', '', '', '،', '؟', '!', '.', ','), { minLength: words.length, maxLength: words.length }).map((marks) => words.map((w, i) => w + marks[i]).join(' ')));
// What a director may answer for the background: nothing, good sounds, things that must never be heard, or noise.
const heard = fc.oneof(
  fc.constantFrom(undefined, '', 'a kettle starting to boil', 'birds at the open window, a tea glass set down', 'no music, no voice', 'quiet room', 'a radio playing music', 'people talking nearby', 'cinematic hum', 'the phone buzzes as it moves closer'),
  fc.string({ unit: 'grapheme', maxLength: 140 }),
);
const video = fc.record({
  type: fc.constantFrom(...Object.keys(TYPES)), seconds: fc.integer({ min: core.SECONDS.min, max: core.SECONDS.max }),
  id: fc.string({ minLength: 4, maxLength: 12 }),
  tone: fc.constantFrom(...Object.keys(TONES), undefined, 'no-such-tone'), place: fc.constantFrom(...Object.keys(PLACES), null, 'other'),
  camera: fc.constantFrom('handheld', 'tripod'), pick: fc.nat(), line: spoken, ambience: heard, bare: fc.boolean(),
});

function build({ type, seconds, id, tone, place, camera, pick, line, ambience, bare }) {
  const room = newPlace({ place: usualPlace(type), type, pick: (l) => l[0] });
  const job = {
    id, type, seconds, filming: camera, camera, aspect: '9:16', direction: '', say: '', notes: {}, choices: {}, place,
    photos: { product: ['p.png'], character: [], environment: [] },
    product: { name: 'clay cup', description: 'A clay cup.', language: 'English', size: '8 cm' },
    sheets: { ...(TYPES[type].who === 'none' ? {} : { character: { status: 'ready', file: 'c.png' } }), environment: { status: 'ready', file: 'e.png', ...room } },
  };
  const ways = presetsFor(job);
  job.direct = { pattern: ways[pick % ways.length].id, tone, ambience };
  const plan = { ...presetPlan(job), spoken_line: line };
  if (bare) delete plan.ambient; // a plan written without any background must still not be filmed silent
  return { job, prompt: core.assemblePrompt({ job, plan }) };
}
const part = (prompt, name) => prompt.split('\n').find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? '';
const background = (prompt) => /^phone microphone, (?:lived-in room|open air), (.+), heard from the first frame to the last/.exec(part(prompt, 'AMBIENT'))?.[1].split(', ') ?? [];

test('property: every video says where the speaker breathes, what they feel and where the voice gets loud', async () => {
  await fc.assert(fc.property(video, (v) => {
    const { job, prompt } = build(v), shots = core.shotCount(job.seconds);
    const breaths = part(prompt, 'BREATHS'), feeling = part(prompt, 'FEELING'), loud = part(prompt, 'LOUDNESS');
    assert.match(breaths, /audible breath in before the first word/);
    assert.match(breaths, /comma/);
    if (shots > 1) {
      for (const [at] of core.beatTimes(shots, job.seconds).slice(1)) assert.ok(breaths.includes(`${at}s`), `no breath at the cut at ${at}s: ${breaths}`);
      assert.match(feeling, /Shot 1: /);
      assert.ok(feeling.includes(`Shot ${shots}: `), feeling);
      const first = feeling.match(/Shot 1: ([^.]+)\./)?.[1], last = feeling.match(new RegExp(`Shot ${shots}: ([^.]+)\\.`))?.[1];
      assert.ok(first && last && first !== last, `the feeling does not change: ${feeling}`);
    } else assert.match(feeling, /first .+ then .+ last /);
    assert.match(loud, /\bsoft\b/);
    assert.match(loud, /\bloud\b/);
    // The directions never quote the words: a quoted word would be said twice, or stay behind after the shop edits the line.
    assert.doesNotMatch(breaths + feeling + loud, /["«»“”]/);
    assert.doesNotMatch(prompt, /unbroken sentence/);
  }), { numRuns: 400 });
});

test('property: every video has its own background, never silent, never talk or music', async () => {
  await fc.assert(fc.property(video, (v) => {
    const { prompt } = build(v), sounds = background(prompt);
    assert.ok(sounds.length >= 2, `too little to hear: ${part(prompt, 'AMBIENT')}`);
    assert.equal(new Set(sounds).size, sounds.length, part(prompt, 'AMBIENT'));
    assert.doesNotMatch(sounds.join(', '), /\b(music|radio|speech|voice|talking|quiet|silent|silence|cinematic|phone|camera)\b/i);
    assert.match(part(prompt, 'AMBIENT'), /in every breath and pause, never dead silence, quieter than the voice\. No music\.$/);
  }), { numRuns: 400 });
});

test('property: the finished script passes both gates, and losing any sound direction stops it', async () => {
  await fc.assert(fc.property(video, (v) => {
    const { job, prompt } = build(v);
    assert.deepEqual(core.lint(job, prompt), [], prompt);
    assert.deepEqual(core.unreal(job, prompt), [], prompt);
    assert.ok(!core.riskyWords(prompt, core.ownWords(job), core.isCare(job)), prompt);
    for (const name of ['BREATHS', 'FEELING', 'LOUDNESS', 'AMBIENT']) {
      const flat = prompt.split('\n').map((l) => (l.startsWith(`${name}:`) ? `${name}: natural` : l)).join('\n');
      assert.equal(core.unreal(job, flat).length, 1, name);
    }
  }), { numRuns: 200 });
});

const base = { type: 'talking_creator', seconds: 10, id: 'a1b2', tone: 'confiding', place: 'bathroom', camera: 'handheld', pick: 0, line: 'look this one, sits by the sink.', ambience: undefined, bare: false };

test('each tone is heard differently', () => {
  const feelings = Object.keys(TONES).map((tone) => part(build({ ...base, tone }).prompt, 'FEELING'));
  assert.equal(new Set(feelings).size, feelings.length, feelings.join('\n'));
});

test('another place sounds different, and two videos in one place do not all sound the same', () => {
  const places = Object.keys(PLACES).map((place) => background(build({ ...base, place }).prompt).join());
  assert.equal(new Set(places).size, places.length, places.join('\n'));
  for (const place of Object.keys(PLACES)) {
    const videos = Array.from({ length: 24 }, (_, i) => background(build({ ...base, place, id: `job${i}` }).prompt).join());
    assert.ok(new Set(videos).size >= 3, `${place}: ${[...new Set(videos)].join(' | ')}`);
  }
  // The same video says the same thing every time it is written.
  assert.equal(build(base).prompt, build(base).prompt);
});

test("the director is asked what this video's background sounds like, and it reaches the script", async () => {
  assert.match(compile('orchestrator'), /ambience:/);
  const LINE = 'You know that shiny look by noon, this one cuts it, and it stays right by the sink so you just grab it.';
  for (const [ambience, wanted] of [['a moped passing under the window, a kettle heating', /, a moped passing under the window, a kettle heating, heard/], ['cinematic music, people talking', /, [^,]+, [^,]+, heard/]]) {
    const studio = createStudio({
      dir: tempDir('sound-'), media: demoMedia,
      // The real writer is code, so the test runs that one: what the director says must get through it.
      agents: { ...demoAgents, async direct() { return { options: [{ idea: 'by the sink', line: LINE, tone: 'confiding', preset: '' }], place: 'bathroom', ambience, unresolved: [] }; }, async write({ job }) { return { ...presetPlan(job), spoken_line: job.line?.line ?? LINE }; } },
    });
    const job = studio.create({ type: 'talking_creator', seconds: 10, description: 'A serum that cuts oil.', product: { name: 'serum' }, photos: { product: [png] } });
    await studio.run(job.id);
    const { script } = studio.get(job.id);
    assert.match(part(script.prompt, 'AMBIENT'), wanted);
    assert.doesNotMatch(part(script.prompt, 'AMBIENT'), /cinematic|talking/);
    assert.deepEqual(script.violations, []);
  }
});

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
