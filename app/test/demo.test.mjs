// The demo of a Medium or Long video: a short clip of its hook and its proof, tried before the whole video is paid for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import * as core from '../lib/core.mjs';
import { tempDir } from './support/tmp.mjs';

const bytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const order = { type: 'talking_creator', angles: true, confirmed: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [`data:image/png;base64,${bytes.toString('base64')}`] } };
/** Videos that cost money, so the ledger shows what was paid. */
const media = { ...demoMedia, demo: false, sheet: async () => ({ bytes, cost: 0.02 }), download: async () => Buffer.from('video') };

async function made(t, { seconds = 10, ...options } = {}) {
  const dir = tempDir('demo-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const studio = createStudio({ dir, agents: demoAgents, media, pollMs: 1, maxPolls: 3, cap: 100, ...options });
  const job = studio.create(order);
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [job.direct.concepts.findIndex((c) => c.seconds === seconds)] }).done;
  assert.equal(job.script.status, 'ready', job.script.error);
  const spent = () => JSON.parse(readFileSync(join(dir, 'spend.json'), 'utf8')).filter((e) => e.status !== 'released').length;
  return { studio, job, demo: studio.demo(job), spent };
}

test('a Medium and a Long video come with a demo of their hook and proof; a Short one does not', async (t) => {
  for (const seconds of [10, 20]) {
    const { job, demo } = await made(t, { seconds });
    assert.equal(demo.clipOf, job.id);
    assert.ok(demo.seconds <= core.DEMO_SECONDS && demo.seconds < job.seconds);
    assert.equal(demo.script.status, 'ready', demo.script.error);
    assert.deepEqual(demo.script.violations, []);
    assert.ok(core.wordCount(demo.script.say) <= core.spokenLimit(core.DEMO_SECONDS));
    const { say } = core.demoPlan(core.shotWords(core.spokenIn(job.script.prompt), seconds), job.pace);
    assert.equal(demo.script.say, say);
    assert.notEqual(demo.script.key, job.script.key);
  }
  assert.equal((await made(t, { seconds: 6 })).demo, null);
});

test('a demo is approved and paid on its own, once, and its key pays for nothing else', async (t) => {
  const { studio, job, demo, spent } = await made(t);
  const before = spent();
  assert.throws(() => studio.generate(job.id, demo.script.key), { status: 409 });
  assert.throws(() => studio.generate(demo.id, job.script.key), { status: 409 });
  const first = studio.generate(demo.id, demo.script.key);
  assert.throws(() => studio.generate(demo.id, demo.script.key), { status: 409 });
  await first.done;
  assert.equal(demo.video.status, 'done');
  assert.equal(spent(), before + 1);
  assert.equal(job.video.status, 'idle');
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
  assert.equal(spent(), before + 2);
});

test('a demo of an earlier script is not filmed, and a script changed by hand has none', async (t) => {
  const { studio, job, demo } = await made(t);
  const old = demo.script.key;
  await studio.writeScript(job.id, `${job.script.prompt}\nAMBIENT: a bird outside.`).done;
  assert.equal(demo.script.status, 'none');
  assert.throws(() => studio.generate(demo.id, old), { status: 409 });
});

test('the spending cap holds back a demo that would leave too little for the whole video', async (t) => {
  const { studio, demo } = await made(t, { cap: core.videoPrice(10) + 0.2 });
  assert.throws(() => studio.generate(demo.id, demo.script.key), { status: 402 });
});
