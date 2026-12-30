// The prompt must be detailed and must never ask for two things that cannot both happen. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const job = (over = {}) => ({
  type: 'jewelry', seconds: 4, aspect: '9:16',
  product: { description: 'silver pendant on a chain', name: 'silver pendant necklace', size: '', language: 'English' },
  photos: { product: ['p.jpg'] }, sheets: { character: { file: 'c.png' }, environment: { file: 'e.png' } }, ...over,
});
const plan = (over = {}) => ({
  scene: 'By a window.', camera: 'Phone on a tripod 45 cm from the collar.', camera_move: 'still',
  beats: ['The shoulders turn.', 'The chin lifts.'], spoken_line: '', sound: 'a soft rustle', ...over,
});
const line = (prompt, key) => prompt.split('\n').find((l) => l.startsWith(`${key}: `)) ?? '';

test('every part of the size is kept whole, or left out whole', async () => {
  const part = fc.constantFrom('Creole diameter 1.5 cm', 'pendant length 3 cm total', 'chain length 50 cm', 'width 12 mm', 'weight 8 g');
  await fc.assert(fc.property(fc.uniqueArray(part, { minLength: 1, maxLength: 5 }), (parts) => {
    const out = line(core.assemblePrompt({ job: job({ product: { ...job().product, size: parts.join('; ') } }), plan: plan() }), 'PRODUCT (highest priority)');
    for (const p of parts) assert.ok(out.includes(p), `${p} was cut: ${out}`);
  }));
  const long = Array.from({ length: 30 }, (_, i) => `part ${i} length ${i + 1} cm`);
  const size = line(core.assemblePrompt({ job: job({ product: { ...job().product, size: long.join('; ') } }), plan: plan() }), 'PRODUCT (highest priority)').split('Real size: ')[1];
  for (const p of size.replace(/\.$/, '').split('; ')) assert.ok(long.includes(p), `half a part: ${p}`);
});

test('the sound line says each thing once, whatever the writer repeats', async () => {
  const bit = fc.constantFrom('quiet room', 'Room tone of a still bathroom:', 'Quiet kitchen room tone', 'no speech', 'No speech.', 'no music', 'No voice, no music.', 'with', 'with no voice', 'a soft knock on wood', 'Cloth rustles', ',', '.', 'and');
  await fc.assert(fc.property(fc.array(bit, { maxLength: 8 }), (bits) => {
    const out = line(core.assemblePrompt({ job: job(), plan: plan({ sound: bits.join(' ') }) }), 'SOUND');
    assert.equal(out.match(/quiet room/gi).length, 1, out);
    assert.equal(out.match(/no music/gi).length, 1, out);
    assert.ok(!/speech|voice|room tone/i.test(out), out);
    assert.ok(!/[,;:]\s*[.,;:]|\.\./.test(out), out);
    assert.ok(!/quiet room, [A-Z]/.test(out), out);
    assert.ok(!/\b(with|and)\. No music/.test(out), out);
  }));
});

test('jewellery is framed close, by where it is worn', async () => {
  const framing = (name) => line(core.assemblePrompt({ job: job({ product: { ...job().product, name, description: name } }), plan: plan() }), 'FRAMING');
  assert.match(framing('silver mini-creole necklace'), /chin to the upper chest/);
  assert.match(framing('Amazigh earring, mini hoop'), /ear and jaw/);
  assert.match(framing('silver cuff bracelet'), /hand and wrist/);
});

test('an assembled prompt never contradicts itself about the camera', async () => {
  await fc.assert(fc.property(fc.constantFrom('still', 'push_in', 'handheld'), fc.constantFrom(4, 7, 10), (camera_move, seconds) => {
    const j = job({ seconds });
    assert.deepEqual(core.lint(j, core.assemblePrompt({ job: j, plan: plan({ camera_move }) })), []);
  }));
});

test('a camera that both moves and stays still is refused, wherever it is written', async () => {
  const still = fc.constantFrom('The camera stays still.', 'The phone never pans.', 'It ends on the same framing it began with, camera locked off.');
  const moving = fc.constantFrom('The camera drifts 2 cm.', 'The phone makes a slow push toward the cheek.', 'The camera tilts 2 degrees.');
  await fc.assert(fc.property(still, moving, fc.boolean(), (a, b, inBeat) => {
    const p = plan({ camera_move: undefined, camera: a, beats: ['The chin lifts.', inBeat ? b : 'The shoulders turn.'], scene: inBeat ? 'By a window.' : `By a window. ${b}` });
    assert.ok(core.conflicts(core.assemblePrompt({ job: job(), plan: p })).some((v) => /camera/i.test(v)), `${a} | ${b}`);
  }));
});

test('one window cannot be on both walls, and a close-up cannot also show the whole head', async () => {
  const bad = (p) => core.conflicts(core.assemblePrompt({ job: job(), plan: plan(p) }));
  assert.ok(bad({ scene: 'A window on the left wall.', layout: 'The window is on the right wall.' }).some((v) => /window/i.test(v)));
  assert.ok(bad({ camera: 'Framed from just above her head to mid-chest.' }).some((v) => /close/i.test(v)));
  assert.deepEqual(bad({ scene: 'A window on the left wall.', beats: ['The right hand moves left.', 'The chin lifts.'] }), []);
});

test('each hand has one job, so there is never a third hand', async () => {
  const out = core.assemblePrompt({ job: job(), plan: plan({ left_hand: 'holds the jar', right_hand: 'taps the lid' }) });
  assert.equal(line(out, 'HANDS'), 'HANDS: Left hand: holds the jar. Right hand: taps the lid.');
  // The writer often repeats the hand's name, or claims the whole clip and then moves the hand away in a beat.
  const own = fc.constantFrom('', 'The right hand ', 'the right hand '), whole = fc.constantFrom('', ' for the whole clip', ' throughout the clip');
  fc.assert(fc.property(own, whole, (a, b) => {
    const hands = line(core.assemblePrompt({ job: job(), plan: plan({ right_hand: `${a}rests on the skin${b}.` }) }), 'HANDS');
    assert.equal(hands, 'HANDS: Right hand: rests on the skin.');
  }));
  assert.equal(line(core.assemblePrompt({ job: job(), plan: plan({ left_hand: '', right_hand: '' }) }), 'HANDS'), '');
});

test('a shot that starts at the chin never asks for eyes', async () => {
  const up = fc.constantFrom('Her eyes soften.', 'She blinks once.', 'The brows stay relaxed.', 'Her gaze drops.');
  await fc.assert(fc.property(up, fc.constantFrom('behaviour', 'expression', 'beat'), (words, where) => {
    const p = plan(where === 'beat' ? { beats: [words, 'The chin lifts.'] } : { [where]: words });
    assert.ok(core.conflicts(core.assemblePrompt({ job: job(), plan: p })).some((v) => /chin/i.test(v)), words);
  }));
  const ring = job({ product: { ...job().product, name: 'silver ring', description: 'silver ring' } });
  assert.deepEqual(core.conflicts(core.assemblePrompt({ job: ring, plan: plan({ behaviour: 'Her eyes stay out of shot.' }) })), []);
});

test('thin fields are named, detailed ones pass', async () => {
  const long = (n, extra = '') => `${extra}${'the light stays soft '.repeat(40)}`.slice(0, n);
  const full = { scene: long(300), layout: long(300, '40 cm '), light: long(200, 'from the left '), camera: long(150, '45 cm '), behaviour: long(300), movement: long(300, '3 mm '), realism: long(150), beats: [long(250, '2 cm '), long(250, '1 cm ')] };
  assert.deepEqual(core.thin(full), []);
  await fc.assert(fc.property(fc.constantFrom('scene', 'layout', 'light', 'camera', 'behaviour', 'movement', 'realism'), (key) => {
    const out = core.thin({ ...full, [key]: 'short' });
    assert.ok(out.length === 1 && out[0].includes(key), out.join());
  }));
  assert.ok(core.thin({ ...full, movement: long(300) }).some((v) => /movement/.test(v)), 'movement needs a measure');
});

const jpg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0, 1]).toString('base64')}`;
async function scripted(write) {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const studio = createStudio({ dir, agents: { ...demoAgents, wantsDetail: true, write }, media: demoMedia });
  const made = studio.create({ description: 'silver pendant necklace', photos: { product: [jpg] } });
  await studio.run(made.id);
  rmSync(dir, { recursive: true, force: true });
  return made.script;
}

test('missing detail asks for a rewrite but never blocks the script', async () => {
  let calls = 0;
  const script = await scripted(async ({ job: j }) => { calls++; return demoAgents.write({ job: j }); });
  assert.equal(calls, 3);
  assert.equal(script.status, 'ready');
  assert.deepEqual(script.violations, []);
});

test('a rewrite that fails keeps the draft already written', async () => {
  let calls = 0;
  const script = await scripted(async ({ job: j }) => { if (calls++) throw new Error('timed out'); return demoAgents.write({ job: j }); });
  assert.equal(script.status, 'ready', script.error);
  assert.match(script.prompt, /PRODUCT/);
});

test('over 8 seconds the script is several shots with hard cuts, otherwise one clip', () => {
  const beats = ['Wide view, the chin lifts.', 'Close-up, the shoulders turn.', 'Medium view, a small nod.'];
  for (const seconds of [4, 8, 9, 10]) {
    for (const camera_move of ['still', 'push_in', 'handheld']) {
      const j = job({ seconds }), prompt = core.assemblePrompt({ job: j, plan: plan({ beats, camera_move }) });
      const multi = seconds > 8;
      assert.equal(/3 shots joined by hard cuts/.test(prompt), multi);
      assert.equal(/one continuous casual phone clip/.test(prompt), !multi);
      assert.equal(/^CONTINUITY: /m.test(prompt), multi);
      assert.equal((prompt.match(/^[\d.]+s to [\d.]+s: SHOT \d\. /gm) ?? []).length, multi ? 3 : 0);
      assert.deepEqual(core.lint(j, prompt), []);
    }
  }
});
