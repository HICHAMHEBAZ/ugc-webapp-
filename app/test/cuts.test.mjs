// One order gives three scripts: 6, 10 and 20 seconds. The shop films the one it chooses.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import * as core from '../lib/core.mjs';
import { presetPlan } from '../lib/presets.mjs';

const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const order = (o = {}) => ({ type: 'talking_creator', description: 'A clay cup.', product: { name: 'clay cup' }, photos: { product: [png] }, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Every length gets its own words, exactly as many as it needs.
const say = (seconds, tag = 'w') => Array.from({ length: core.spokenLimit(seconds) }, (_, i) => `${tag}${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}`).join(' ');
const lines = async ({ job }) => ({ options: [{ line: say(job.seconds), tone: 'excited' }, { line: say(job.seconds, 'z'), tone: 'warm' }] });
async function made(t, { agents = {}, input = {}, media = demoMedia } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cuts-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const open = () => createStudio({ dir, agents: { ...demoAgents, lines, ...agents }, media, pollMs: 1, maxPolls: 3 });
  const studio = open(), job = studio.create(order(input));
  await studio.run(job.id);
  return { studio, job, open };
}
const LENGTHS = core.LENGTHS.map((l) => l.seconds);
const cut = (job, seconds) => (seconds === job.seconds ? job : job.cuts.find((c) => c.seconds === seconds));
const shots = (prompt) => prompt.match(/^\d+(\.\d+)?s to \d+(\.\d+)?s:/gm).length;

test('one order gives a checked script for 6, 10 and 20 seconds, each with its own words and shots', async (t) => {
  assert.deepEqual(LENGTHS, [6, 10, 20]);
  const { job } = await made(t);
  assert.equal(job.seconds, 6, 'the cheapest one is in hand first');
  for (const [seconds, n] of [[6, 3], [10, 3], [20, 5]]) {
    const { script } = cut(job, seconds);
    assert.equal(script.status, 'ready', script.error);
    assert.deepEqual(script.violations, []);
    assert.equal(core.spokenIn(script.prompt), say(seconds));
    assert.equal(shots(script.prompt), n);
    assert.match(script.prompt, new RegExp(`phone video, ${seconds} seconds`));
  }
  assert.equal(job.writes, 1, 'three scripts are one try');
});

test('the three scripts are written at the same time, not one after the other', async (t) => {
  let now = 0, most = 0;
  const write = async (x) => { most = Math.max(most, ++now); await wait(30); now--; return demoAgents.write(x); };
  await made(t, { agents: { write } });
  assert.equal(most, 3);
});

test('choosing another length is free, and only the chosen one can be filmed', async (t) => {
  const sent = [];
  const { studio, job } = await made(t, { media: { ...demoMedia, submit: async (x) => { sent.push(x); return demoMedia.submit(x); } } });
  const short = job.script, long = structuredClone(cut(job, 20).script), key = short.key;
  await studio.useCut(job.id, 20).done;
  assert.equal(job.seconds, 20);
  assert.equal(job.script.prompt, long.prompt);
  assert.equal(cut(job, 6).script.prompt, short.prompt, 'the first one waits');
  assert.equal(job.writes, 1);
  assert.throws(() => studio.generate(job.id, key), { status: 409 }, 'an approval of the short one does not pay for the long one');
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
  assert.deepEqual(sent.map((s) => [s.seconds, s.prompt]), [[20, long.prompt]]);
  // The next take of another length needs, and gets, a fresh approval.
  await studio.useCut(job.id, 6).done;
  await studio.generate(job.id, job.script.key).done;
  assert.deepEqual(sent.map((s) => s.seconds), [20, 6]);
  assert.equal(job.takes.length, 1);
});

test('a length that does not exist, or a job with one length, cannot be switched', async (t) => {
  const { studio, job } = await made(t);
  for (const bad of [7, '10', null, undefined, NaN]) assert.throws(() => studio.useCut(job.id, bad), { status: 400 });
  const one = await made(t, { input: { seconds: 8 } });
  assert.equal(one.job.cuts, undefined);
  assert.equal(one.job.seconds, 8);
  assert.throws(() => one.studio.useCut(one.job.id, 10), { status: 400 });
});

test('words the shop typed are said in the shortest length they fit, and the others are asked to say the same', async (t) => {
  for (const [n, seconds] of [[8, 6], [core.spokenLimit(6), 6], [core.spokenLimit(6) + 1, 10], [core.spokenLimit(20), 20]]) {
    const typed = Array.from({ length: n }, (_, i) => `t${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}`).join(' '), asked = [];
    const { job } = await made(t, { input: { say: typed }, agents: { lines: async (x) => { asked.push([x.job.seconds, x.job.typed]); return lines(x); } } });
    assert.equal(job.seconds, seconds);
    assert.equal(core.spokenIn(job.script.prompt), typed);
    assert.deepEqual(asked.sort((a, b) => a[0] - b[0]), LENGTHS.filter((s) => s !== seconds).map((s) => [s, typed]));
    for (const s of LENGTHS) if (s !== seconds) assert.equal(core.spokenIn(cut(job, s).script.prompt), say(s));
  }
  await assert.rejects(made(t, { input: { say: Array(core.spokenLimit(20) + 1).fill(0).map((_, i) => `w${i}`).join(' ') } }), { status: 400 });
});

test('another style changes all three; a change by hand only the one in hand', async (t) => {
  const { studio, job } = await made(t, { agents: { write: async ({ job: j }) => ({ ...presetPlan(j), spoken_line: '' }) } });
  const before = LENGTHS.map((s) => cut(job, s).script.prompt);
  await studio.restyle(job.id).done;
  const after = LENGTHS.map((s) => cut(job, s).script.prompt);
  after.forEach((p, i) => { assert.notEqual(p, before[i]); assert.equal(core.spokenIn(p), core.spokenIn(before[i]), 'the words stay'); });
  await studio.useLine(job.id, 1).done;
  assert.equal(core.spokenIn(job.script.prompt), say(6, 'z'));
  assert.deepEqual([10, 20].map((s) => cut(job, s).script.prompt), after.slice(1));
});

test('corrected facts reach all three, and a rewrite that fails leaves all three as they were', async (t) => {
  let down = false;
  const { studio, job } = await made(t, { agents: { write: async (x) => { if (down) throw new Error('down'); return demoAgents.write(x); } } });
  await studio.setFacts(job.id, { name: 'blue mug', size: '9 cm' }).done;
  for (const s of LENGTHS) assert.match(cut(job, s).script.prompt, /9 cm/);
  const before = structuredClone(LENGTHS.map((s) => cut(job, s).script.prompt)), kept = structuredClone(job.product);
  down = true;
  await studio.setFacts(job.id, { size: '30 cm' }).done;
  assert.equal(job.script.error, 'down');
  assert.deepEqual(job.product, kept);
  assert.deepEqual(LENGTHS.map((s) => [cut(job, s).script.status, cut(job, s).script.prompt]), before.map((p) => ['ready', p]));
});

test('one length that fails does not take the others down, and choosing it writes it again', async (t) => {
  let down = true;
  const { studio, job } = await made(t, { agents: { write: async (x) => { if (down && x.job.seconds === 20) throw new Error('down'); return demoAgents.write(x); } } });
  assert.deepEqual(LENGTHS.map((s) => cut(job, s).script.status), ['ready', 'ready', 'failed']);
  down = false;
  await studio.useCut(job.id, 20).done;
  assert.equal(job.script.status, 'ready');
  assert.equal(job.writes, 2);
});

test('while another length is written it cannot be chosen, pictures and changes wait, and the one in hand can be filmed', async (t) => {
  let hold = null;
  const { studio, job } = await made(t, { agents: { write: async (x) => { if (hold && x.job.seconds !== 6) await hold; return demoAgents.write(x); } } });
  let go;
  hold = new Promise((r) => { go = r; });
  const { done } = studio.restyle(job.id);
  while (job.script.status === 'working') await wait(5);
  assert.equal(job.script.status, 'ready');
  for (const f of [() => studio.useCut(job.id, 20), () => studio.restyle(job.id), () => studio.mayDraw(job.id, 'environment')]) assert.throws(f, { status: 409 });
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
  go();
  await done;
  await studio.useCut(job.id, 20).done;
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.seconds, 20);
});

test('a new picture is followed by all three scripts', async (t) => {
  const { studio, job } = await made(t);
  await studio.run(job.id, ['environment']);
  const refs = core.references(job).map((r) => r.file).join();
  for (const s of LENGTHS) { assert.equal(cut(job, s).script.status, 'ready'); assert.equal(cut(job, s).script.files, refs); }
});

test('the shop\'s wish for other shots reaches each length without mixing them up', async (t) => {
  const scenes = async ({ job }) => { await wait(job.seconds); return { ambient: '', shots: Array.from({ length: core.shotCount(job.seconds) }, () => ({ framing: '', action: `The right hand taps the cup ${job.seconds} times`, sfx: '' })) }; };
  const { job } = await made(t, { agents: { scenes, direct: async (x) => ({ ...(await demoAgents.direct(x)), wish_changes_shots: true }) }, input: { direction: 'tap the cup' } });
  for (const s of LENGTHS) {
    const c = cut(job, s);
    assert.ok(c.scenes.shots.every((x) => x.action.includes(`cup ${s} times`)), String(s));
    assert.equal(core.spokenIn(c.script.prompt), say(s));
  }
});

test('after a restart the three scripts are there, and one that was being written says it stopped', async (t) => {
  const { job, open } = await made(t);
  const again = open().get(job.id);
  assert.deepEqual(LENGTHS.map((s) => cut(again, s).script.prompt), LENGTHS.map((s) => cut(job, s).script.prompt));
  let stop;
  const held = await made(t, { agents: { write: async (x) => { if (stop && x.job.seconds === 20) await stop; return demoAgents.write(x); } } });
  let go;
  stop = new Promise((r) => { go = r; });
  const { done } = held.studio.restyle(held.job.id);
  while ([6, 10].some((s) => cut(held.job, s).script.status === 'working')) await wait(5);
  const after = held.open().get(held.job.id);
  assert.equal(cut(after, 20).script.status, 'failed');
  assert.equal(after.script.status, 'ready');
  go(); await done;
});
