// The look the owner asked for: a plain iPhone video under a ring light, on a tripod or in the hand. Nothing cinematic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { BANK, candidatesFor } from '../lib/bank.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createAgents, demoAgents, patternText } from '../lib/agents.mjs';
import { CHARTERS, compile } from '../lib/charters.mjs';
import { demoMedia } from '../lib/media.mjs';
import { newPerson } from '../lib/persona.mjs';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const types = Object.keys(TYPES);
const anyType = fc.constantFrom(...types), anyLength = fc.integer({ min: core.SECONDS.min, max: core.SECONDS.max });
const jobOf = (type, over = {}) => ({
  type, seconds: 10, aspect: '9:16', product: { name: 'argan oil', description: 'argan oil', size: '50 ml', language: 'English' },
  photos: { product: ['p.jpg'] }, sheets: { ...(TYPES[type].who === 'none' ? {} : { character: { file: 'c.png' } }), environment: { file: 'e.png' } }, ...over,
});
const planOf = (type, over = {}) => {
  const t = TYPES[type];
  return { scene: 'A small room with a wooden table.', camera: 'The phone is 60 cm away', beats: t.shots({ ...t.defaults, line: 'Argan oil.', language: 'English' }).map((s) => s[2]).slice(0, 3), spoken_line: t.spoken ? 'Argan oil.' : '', sound: 'cloth', ...over };
};
const lineOf = (prompt, start) => prompt.split('\n').filter((l) => l.startsWith(start));
const studioWith = (o = {}) => createStudio({ dir: mkdtempSync(join(tmpdir(), 'look-')), agents: { ...demoAgents, ...o.agents }, media: demoMedia, ...(o.persona ? { persona: o.persona } : {}), ...(o.jev ? { jev: o.jev } : {}) });
const order = (o = {}) => ({ type: 'jewelry', description: 'A silver necklace', product: { name: 'necklace' }, photos: { product: [png] }, ...o });

test('every script states one look and one way of holding the phone, and passes its own gate', async () => {
  await fc.assert(fc.property(anyType, anyLength, fc.constantFrom('tripod', 'handheld'), (type, seconds, filming) => {
    const job = jobOf(type, { seconds, filming }), prompt = core.assemblePrompt({ job, plan: planOf(type, { beats: planOf(type).beats.slice(0, seconds > 8 ? 3 : 2), camera: core.cameraText(TYPES[type].defaults.camera, filming) }) });
    const look = lineOf(prompt, 'LOOK: '), camera = lineOf(prompt, 'CAMERA: ');
    assert.equal(look.length, 1);
    assert.match(look[0], /raw iPhone video, sharp from the front to the back wall/);
    assert.match(look[0], /ring light right behind the phone/);
    assert.equal(/the face/.test(look[0]), TYPES[type].who === 'person');
    assert.equal(camera.length, 1);
    assert.ok(camera[0].endsWith(core.CAMERA[filming]), camera[0]);
    assert.equal(/tripod/i.test(camera[0]), filming === 'tripod', camera[0]);
    assert.deepEqual(core.lint(job, prompt), []);
  }), { numRuns: 150 });
});

test('outside, the light is daylight and no ring light is named', async () => {
  await fc.assert(fc.property(anyType, fc.constantFrom('A quiet street by a wall.', 'A terrace with plants.', 'A market stall.'), (type, scene) => {
    const prompt = core.assemblePrompt({ job: jobOf(type), plan: planOf(type, { scene }) });
    assert.match(lineOf(prompt, 'LOOK: ')[0], /Even open daylight/);
    assert.doesNotMatch(prompt, /ring light/i);
  }));
});

const FILM = ['cinematic', 'film grain', 'bokeh', 'shallow depth of field', 'blurred background', 'golden hour', 'color grading', 'colour graded', 'rim light', 'backlit', 'raking light', 'anamorphic', 'slow motion', 'slow-motion', '85 mm lens', '50mm lens', 'rack pull', 'focus pull', 'one glint'];
test('film language is refused wherever it is written, by an agent or by hand', async () => {
  await fc.assert(fc.property(fc.constantFrom(...FILM), fc.constantFrom('scene', 'layout', 'camera', 'behaviour', 'expression', 'movement', 'beats'), (word, field) => {
    const text = `The room has ${word} on the wall`, plan = planOf('talking_creator');
    const bad = { ...plan, [field]: field === 'beats' ? [text, ...plan.beats.slice(1)] : text };
    const job = jobOf('talking_creator');
    assert.ok(core.lint(job, core.assemblePrompt({ job, plan: bad })).some((v) => /plain iPhone video/.test(v)), `${field}: ${word}`);
  }), { numRuns: 200 });
});
test('the person may still say such a word', () => {
  const job = jobOf('talking_creator', { say: 'This one looks cinematic in my hand' });
  assert.deepEqual(core.lint(job, core.assemblePrompt({ job, plan: planOf('talking_creator') })), []);
});

test('the shop picks the camera, else the pattern or the format does; older jobs still have one', async () => {
  await fc.assert(fc.property(fc.constantFrom('auto', '', undefined, 'crane', 'constructor'), fc.constantFrom(...BANK), (wanted, e) => {
    assert.equal(core.cameraMode(wanted, e.camera), /tripod|mount|propped/.test(e.camera) ? 'tripod' : 'handheld', e.id);
    for (const mode of ['tripod', 'handheld']) assert.equal(core.cameraMode(mode, e.camera), mode);
  }));
  for (const type of types) {
    const { camera } = TYPES[type].defaults;
    for (const mode of ['tripod', 'handheld']) assert.equal(core.cameraMode('', core.cameraText(camera, mode)), mode, type);
    const prompt = core.assemblePrompt({ job: jobOf(type), plan: planOf(type) }); // no `camera` and no `filming`
    assert.ok(prompt.includes(core.CAMERA[core.cameraMode('', camera)]), type);
  }
});

test('the camera chosen on the form reaches the script, and only known values are kept', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('tripod', 'handheld', 'auto', 'drone', 7, null), anyType, async (camera, type) => {
    const studio = studioWith(), job = studio.create(order({ type, camera }));
    await studio.run(job.id);
    const known = ['tripod', 'handheld'].includes(camera);
    assert.equal(job.camera, known ? camera : 'auto');
    assert.equal(job.filming, known ? camera : core.cameraMode('', TYPES[type].defaults.camera));
    assert.ok(job.script.prompt.includes(core.CAMERA[job.filming]));
    assert.deepEqual(core.lint(job, job.script.prompt), []);
  }), { numRuns: 60 });
});

test('the writer hears one way of filming and one set of beats, and is not asked for light or movement', async () => {
  let body;
  const agents = createAgents('k', async (_, o) => { body = JSON.parse(o.body); return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{}' } }] }) }; });
  await fc.assert(fc.asyncProperty(fc.constantFrom(...BANK), fc.constantFrom('tripod', 'handheld'), fc.boolean(), async (e, filming, withPattern) => {
    await agents.write({ job: jobOf(e.types[0], { filming, direct: { idea: 'x', pattern: withPattern ? e.id : null } }), images: [] }).catch(() => {});
    const system = body.messages[0].content, text = body.messages[1].content.at(-1).text;
    assert.ok(system.includes(filming === 'tripod' ? 'The phone is on a tripod, whatever the pattern says' : 'The phone is handheld, whatever the pattern says'));
    assert.equal(text.includes('Format beats'), !withPattern);
    assert.equal(text.includes('Pattern chosen'), withPattern);
    const usual = /^Usual camera: (.*)$/m.exec(text)[1];
    assert.equal(core.cameraMode('', usual), filming);
    for (const k of ['light', 'realism', 'camera_move']) assert.ok(!(k in body.response_format.json_schema.schema.properties), k);
  }), { numRuns: 60 });
});

// ---------- the bank ----------
const bankText = (e) => [e.title, e.idea, e.camera, e.sound, ...e.beats, ...e.do].join(' . ');
test('no pattern asks for a light effect, a focus effect or a moving camera', () => {
  for (const e of BANK) {
    assert.ok(!('light' in e), e.id);
    assert.doesNotMatch(bankText(e), /\b(glints?|sparkle|daylight|sunlight|catch(es)? (the )?light|focus|raking|sway\w*|drift\w*)\b/i, e.id);
    assert.doesNotMatch(patternText(e.id), /^Light:/m, e.id);
  }
});
test('no pattern makes the person walk, lean or turn round; one shows the back', () => {
  for (const e of BANK) {
    if (e.id === 'wear-half-turn') continue;
    assert.doesNotMatch(bankText(e), /\b(walk\w*|steps? (forward|closer|toward|back)|stepping|(two|one|light) steps?|leans?|leaning|spins?|spinning|the person turns)\b/i, e.id);
  }
});
test('the back pattern is offered only with a second product photo', async () => {
  for (const n of [1, 2]) {
    const offered = [];
    const jev = { pickPattern: async (_, list) => { offered.push(...list.map((e) => e.id)); return list[0].id; }, guard: async () => [] };
    const studio = studioWith({ jev }), job = studio.create(order({ type: 'clothing_tryon', product: { name: 'dress' }, photos: { product: Array(n).fill(png) } }));
    await studio.run(job.id);
    assert.equal(offered.includes('wear-half-turn'), n > 1);
    assert.ok(offered.length >= candidatesFor('clothing_tryon').length - 1);
  }
});

// ---------- pictures ----------
test('every picture is asked for as a plain, evenly lit iPhone photo', async () => {
  for (const type of types) {
    const drawn = [];
    const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'look-')), agents: demoAgents, persona: newPerson, media: { ...demoMedia, sheet: async (a) => { drawn.push(a.prompt); return demoMedia.sheet(a); } } });
    // The app's own words must not be refused because the product is a phone case.
    const job = studio.create(order({ type, product: { name: 'iPhone case' }, description: 'iPhone case' }));
    await studio.run(job.id);
    assert.equal(drawn.length, TYPES[type].who === 'none' ? 1 : 2, type);
    for (const p of drawn) {
      assert.equal(p.split(core.PHOTO_LOOK).length, 2, p);
      assert.doesNotMatch(p, /cinematic|85 mm|natural daylight|ring light|studio/i);
    }
    // The writer reads who and where, not how the picture was taken.
    for (const s of Object.values(job.sheets)) assert.ok(!s.prompt.includes('iPhone photo'), type);
  }
});
test('no charter asks for light in the picture', () => {
  for (const name of Object.keys(CHARTERS)) assert.doesNotMatch(compile(name), /natural light|window side|one light source/i, name);
});
