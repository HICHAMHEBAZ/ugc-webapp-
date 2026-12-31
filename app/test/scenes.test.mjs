// Every video speaks, clips of 6 s or more have a hook, an insert and a close, and the shot plan reaches the script.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const LINE = 'You know that shiny look by noon, this one cuts it, and it stays right by the sink so you just grab it.';
const shots = [{ framing: 'selfie at arm length', action: 'holds it by the cheek', sfx: 'a soft cap click' }, { framing: 'close on the label', action: 'turns the bottle', sfx: 'glass tapping a nail' }, { framing: 'medium', action: 'one nod', sfx: 'cloth rustle' }];

async function scripted({ type = 'talking_creator', seconds = 10, scenes = async () => ({ ambient: 'birds outside', shots: structuredClone(shots) }), agents = {} } = {}) {
  const asked = [];
  const studio = createStudio({
    dir: mkdtempSync(join(tmpdir(), 'scenes-')), media: demoMedia,
    agents: { ...demoAgents, scenes, async direct() { return { options: [{ idea: 'by the sink', line: LINE, tone: 'excited', preset: '' }], place: 'bathroom', wish_changes_shots: true, unresolved: [] }; }, async write(x) { asked.push(x); return { ...(await demoAgents.write(x)), spoken_line: LINE }; }, ...agents },
  });
  const job = studio.create({ type, seconds, description: 'A serum that cuts oil.', product: { name: 'serum' }, photos: { product: [png] } });
  await studio.run(job.id);
  return { studio, job: studio.get(job.id), asked };
}

test('every type is spoken, and its script carries ambient sound, effects and the words', async () => {
  for (const type of Object.keys(TYPES)) {
    const { job } = await scripted({ type });
    const p = job.script.prompt;
    assert.match(p, /^AMBIENT: phone microphone, quiet room, birds outside, low under the voice from the first frame to the last and across the cuts\. No music\.$/m, type);
    assert.match(p, /^SFX: Shot 1: a soft cap click\. Shot 2: glass tapping a nail\. Shot 3: cloth rustle\. Each sound lands/m, type);
    assert.equal(core.spokenIn(p), LINE, type);
    assert.match(p, TYPES[type].who === 'person' ? /^VOICE: The person says/m : /^VOICE: Off camera, .*No face or mouth/m, type);
    assert.deepEqual(job.script.violations, [], type);
  }
});

test('a planned word the gate refuses is left out rather than filmed, and the preset fills the gap', async () => {
  const { job } = await scripted({ scenes: async () => ({ ambient: 'cinematic hum', shots: structuredClone(shots) }) });
  assert.equal(job.scenes.ambient, '');
  assert.deepEqual(job.script.violations, []);
});

test('the shots are planned by an agent only when the shop asks to see something else', async () => {
  let calls = 0;
  const direct = async () => ({ options: [{ idea: 'by the sink', line: LINE, tone: 'excited', preset: '' }], place: 'bathroom', unresolved: [] });
  const { studio, job } = await scripted({ scenes: async () => { calls++; return { about_words: false, about_pictures: true, ambient: '', shots: structuredClone(shots) }; }, agents: { direct } });
  assert.equal(calls, 0);
  await studio.rewrite(job.id, 'show the label closer').done;
  assert.equal(calls, 1);
  assert.match(job.script.prompt, /a soft cap click/);
});

test('a scene planner that does not answer does not stop the script', async () => {
  const { job } = await scripted({ scenes: async () => { throw new Error('down'); } });
  assert.equal(job.script.status, 'ready');
  assert.match(job.script.prompt, /^SFX: /m);
});

test('a line that would leave the clip half silent cannot be paid for', async () => {
  const { studio, job } = await scripted({ agents: { wantsDetail: true, async direct() { return { idea: 'x', unresolved: [] }; }, async write(x) { return { ...(await demoAgents.write(x)), spoken_line: 'Look at this.' }; } } });
  assert.ok(job.script.violations.some((v) => /half silent/.test(v)), JSON.stringify(job.script.violations));
  assert.throws(() => studio.generate(job.id, job.script.key), /flagged/);
});
