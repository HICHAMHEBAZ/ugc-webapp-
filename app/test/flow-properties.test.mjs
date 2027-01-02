// Properties of what the flow hands from one step to the next: the demo, the shots of a long video, the words of each
// shot, the one place, and when a picked line is read again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { framings } from '../lib/filming.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { tempDir } from './support/tmp.mjs';

const word = fc.stringMatching(/^[a-z]{1,8}[.,?]?$/);
const sentence = (min, max) => fc.array(word, { minLength: min, maxLength: max }).map((w) => w.join(' '));
const plain = (s) => s.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.,;:?]+$/, ''));
const PACE = fc.constantFrom('calm', 'natural', 'fast');

test('each shot gets its own words: together they are the line, in order, for any length', () => {
  fc.assert(fc.property(sentence(5, 60), fc.constantFrom(6, 10, 20), (line, seconds) => {
    const parts = core.shotWords(line, seconds);
    assert.equal(parts.length, core.shotCount(seconds));
    assert.equal(parts.filter(Boolean).join(' '), line);
    const said = core.saidByShot(line, seconds).split('\n');
    assert.deepEqual(said.map((l) => /"(.*)"$/.exec(l)[1]), parts);
  }));
});

test('a demo always films the proof, says only words of the script and fits its seconds', () => {
  fc.assert(fc.property(sentence(5, 60), fc.constantFrom(10, 20), PACE, (line, seconds, pace) => {
    const parts = core.shotWords(line, seconds), demo = core.demoPlan(parts, pace);
    const proof = seconds === 20 ? 3 : 1;
    assert.ok(demo.shots.includes(proof));
    assert.ok(demo.seconds <= core.DEMO_SECONDS);
    assert.ok(core.wordCount(demo.say) <= core.spokenLimit(core.DEMO_SECONDS, pace));
    const all = plain(line);
    assert.ok(plain(demo.say).every((w) => all.includes(w)));
    // When the hook and the proof fit together, both are there, each whole.
    if (demo.shots.length === 2) assert.deepEqual(demo.shots.flatMap((i) => plain(parts[i])), plain(demo.say));
  }));
});

test('in a long video the product is used in the proof shot and the setup shows the moment', () => {
  const job = { type: 'beauty_apply', seconds: 20, camera: 'auto', notes: {}, choices: {}, product: { usage: { area: 'face', act: 'dab a drop on the cheek' } }, photos: { product: ['a'] }, sheets: {} };
  const frames = framings(job, 5);
  assert.match(frames[3], /hand at work where the product is used/);
  assert.doesNotMatch(frames[1], /hand at work/);
});

const LONG = 'This clay cup keeps your fingers cool while the tea stays warm so pour it hot and sit down with me for a minute and then tell me what you think about it because I keep one right here on the table every morning';
const photo = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;

/** A Long angle picked, with a director that writes `line` and a reviewer that finds nothing of its own. */
async function picked(line, extra = {}) {
  const calls = { direct: [], lines: [], review: 0, proof: 0 };
  const agents = {
    ...demoAgents,
    direct: async (x) => { calls.direct.push(x.job); return { photo_shows_product: true, insight: 'x', place: 'bathroom', options: [{ angle: 'gift', idea: 'A cup for a friend', who: 'a tea drinker', reaction: 'a small nod', line, tone: 'excited' }], unresolved: [] }; },
    lines: async (x) => { calls.lines.push(x); return { options: [{ line: line.replace(/\S+ \S+$/, 'ok, right?'), tone: 'excited' }] }; },
    ...extra,
  };
  const jev = { pickKind: async () => ({ type: 'talking_creator', care: false }), pickType: async () => null, pickLine: async () => null, guard: async () => [], review: async (state) => { if (state.endsWith(line)) calls.review += 1; return []; } };
  const studio = createStudio({ dir: tempDir('flow-'), agents, jev, media: demoMedia, pollMs: 1, maxPolls: 3, cap: 100 });
  const job = studio.create({ description: 'A clay cup. The thick wall keeps fingers cool.', angles: true, confirmed: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [photo] } });
  await studio.run(job.id);
  const before = { review: calls.review, lines: calls.lines.filter((x) => x.job.seconds === 20).length };
  await studio.pick(job.id, { angles: [job.direct.concepts.findIndex((c) => c.seconds === 20 && c.line)] }).done;
  return { studio, job, calls, before };
}

test('the angle screen costs no review; a picked long line with no question back is written again, one with it is not', async () => {
  const without = await picked(`${LONG}.`);
  assert.equal(without.before.review, 0);
  assert.equal(without.calls.lines.filter((x) => x.job.seconds === 20).length - without.before.lines, 1);
  assert.match(without.job.lines.options[0].line, /\?$/);
  const withIt = await picked(`${LONG}, right?`);
  assert.equal(withIt.calls.lines.filter((x) => x.job.seconds === 20).length - withIt.before.lines, 0);
});

test('the picked angle keeps its own buyer and reaction', async () => {
  const { job } = await picked(`${LONG}, right?`);
  assert.equal(job.direct.who, 'a tea drinker');
  assert.equal(job.direct.reaction, 'a small nod');
});

test('every length is written for the one place the reader named', async () => {
  const usage = { area: 'none', how: '', act: '', never: '', items: [], stated: false };
  const { job, calls } = await picked(`${LONG}, right?`, { brief: async () => ({ name: 'clay cup', fact: '', language: 'English', type: 'talking_creator', place: 'kitchen', usage }) });
  assert.deepEqual(calls.direct.map((j) => j.product.room), ['kitchen', 'kitchen', 'kitchen']);
  assert.equal(job.direct.place, 'kitchen');
});
