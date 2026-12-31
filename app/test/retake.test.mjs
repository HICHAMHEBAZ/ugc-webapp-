// A new take that brings nothing must not hide the video already paid for, and a failure says what was charged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { tempDir } from './support/tmp.mjs';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const order = { type: 'talking_creator', description: 'silver ring', seconds: 10, product: { name: 'ring' }, photos: { product: [`data:image/png;base64,${png.toString('base64')}`] } };
const done = async () => ({ status: 'completed', unsigned_urls: ['u'], usage: { cost: 0.5 } });

/** A studio with one finished video; `next` then changes how the service answers. */
async function filmed(t) {
  const dir = tempDir('retake-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const media = { sheet: async () => ({ bytes: png, cost: 0.02 }), submit: async () => ({ remoteId: '1', pollingUrl: '/v' }), poll: done, download: async () => Buffer.from('v') };
  const lines = [];
  const studio = createStudio({ dir, agents: demoAgents, media, pollMs: 1, maxPolls: 3, cap: 100, log: (l) => lines.push(l) });
  const job = studio.create(order);
  await studio.run(job.id);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
  return { studio, job, media, lines, first: job.video.file };
}
const refusal = (maybeBilled) => async () => { throw Object.assign(new Error('The AI service answered 400: no'), { maybeBilled }); };
const kept = (job, first) => {
  assert.equal(job.video.status, 'done');
  assert.equal(job.video.file, first);
  assert.deepEqual(job.takes, []);
};

test('a refused retake keeps the finished video and says nothing was charged', async (t) => {
  const { studio, job, media, first, lines } = await filmed(t);
  media.submit = refusal(false);
  const spent = studio.money().spent;
  await studio.generate(job.id, job.script.key).done;
  kept(job, first);
  assert.equal(job.failure.charge.status, 'none');
  assert.equal(studio.money().spent, spent);
  assert.ok(lines.some((l) => l.startsWith('studio video_failed') && l.includes('charge=none')));
  assert.ok(!lines.join('\n').includes('ring'), 'no words of the shop in the log');
});

test('a retake the service gave up on tells a charge from no report', async (t) => {
  for (const [usage, status] of [[{ cost: 0.3 }, 'charged'], [{ cost: 0 }, 'none'], [undefined, 'unreported']]) {
    const { studio, job, media, first } = await filmed(t);
    media.poll = async () => ({ status: 'failed', usage });
    await studio.generate(job.id, job.script.key).done;
    kept(job, first);
    assert.equal(job.failure.charge.status, status);
  }
});

test('a retake lost on the way is "unknown", and giving up on it brings the video back', async (t) => {
  const { studio, job, media, first } = await filmed(t);
  media.submit = refusal(true);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'unknown');
  assert.equal(job.video.charge.status, 'unknown');
  assert.ok(job.video.charge.usd > 0);
  assert.equal(job.takes.at(-1).file, first, 'the page shows it from here meanwhile');
  studio.resolve(job.id, 'acknowledge');
  kept(job, first);
  assert.equal(job.failure.charge.status, 'unknown');
});

test('a first video that is refused is failed, with nothing charged', async (t) => {
  const dir = tempDir('retake-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const media = { sheet: async () => ({ bytes: png, cost: 0.02 }), submit: refusal(false) };
  const studio = createStudio({ dir, agents: demoAgents, media, cap: 100 });
  const job = studio.create(order);
  await studio.run(job.id);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'failed');
  assert.deepEqual(job.video.charge, { status: 'none' });
});

test('a script rating is kept on the script and logged', async (t) => {
  const { studio, job, lines } = await filmed(t);
  studio.rate(job.id, 'bad');
  assert.equal(job.script.rating, 'bad');
  assert.throws(() => studio.rate(job.id, 'maybe'), /good or bad/);
  assert.ok(lines.some((l) => l.startsWith('studio script_rating') && l.includes('verdict=bad')));
});
