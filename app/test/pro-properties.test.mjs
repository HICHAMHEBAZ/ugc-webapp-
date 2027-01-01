// Properties of the Pro tab that must hold for every type and length, checked without any model.
// Each came from a text-only run of the real writers: these were the ways a brief was lost before filming.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents, createAgents } from '../lib/agents.mjs';
import { presetsFor } from '../lib/presets.mjs';
import { demoMedia } from '../lib/media.mjs';
import { briefProblems, cleanBrief, writeBrief } from '../lib/pro.mjs';
import { TYPES } from '../lib/types.mjs';
import * as core from '../lib/core.mjs';
import { tempDir } from './support/tmp.mjs';

const bytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const png = `data:image/png;base64,${bytes.toString('base64')}`;
const media = { ...demoMedia, demo: false, sheet: async () => ({ bytes, cost: 0 }) };
const order = (type, seconds) => ({ pro: true, type, seconds, angle: 'the morning', description: 'A clay cup. It holds 30 cl.', product: { name: 'clay cup', language: 'English' }, photos: { product: [png] } });
const SECONDS = [6, 10, 20];
const SPOKEN = Object.keys(TYPES).filter((t) => TYPES[t].spoken);

async function briefFor(type, seconds, opts = {}) {
  const studio = createStudio({ dir: tempDir('prop-'), agents: demoAgents, media, ...opts });
  const job = studio.create(order(type, seconds));
  await studio.run(job.id);
  await studio.replan(job.id, { angle: 0 }).done;
  return { studio, job };
}

test('every type and length: one framing for all shots is never added to a Pro script, and it ends without on-screen text', async () => {
  for (const type of SPOKEN) for (const seconds of SECONDS) {
    const { studio, job } = await briefFor(type, seconds);
    const brief = structuredClone(job.pro.brief);
    // The demo line is sized for one-take scripts: trimmed here to the limit of the length.
    const most = Math.floor(core.spokenLimit(seconds) / brief.beats.length);
    for (const b of brief.beats) b.says = b.says.split(/\s+/).slice(0, most).join(' ');
    await (await studio.approveBrief(job.id, { brief })).done;
    const at = `${type} ${seconds}s`;
    if (job.script.status !== 'ready') continue;
    assert.doesNotMatch(job.script.prompt, /^FRAMING:/m, at);
    assert.match(job.script.prompt, /No subtitles, no on-screen text/, at);
    assert.ok(!job.script.violations.some((v) => /starts at the chin/.test(v)), at);
  }
});

test('any shot that counts on words on screen is refused, whatever the length', async () => {
  for (const seconds of SECONDS) {
    const { job } = await briefFor('talking_creator', seconds);
    for (const words of ["on-screen text 'Tap to shop' appears", 'a caption names the price', 'then the end card', 'text reads SHOP', 'a price overlay']) {
      for (let i = 0; i < job.pro.brief.beats.length; i++) {
        const brief = structuredClone(job.pro.brief);
        brief.beats[i].action = words;
        assert.ok(briefProblems(job, cleanBrief(brief, job)).some((p) => /no captions or text on screen/.test(p)), `${seconds}s shot ${i + 1}: ${words}`);
      }
    }
    const brief = structuredClone(job.pro.brief);
    brief.beats[0].action = 'Taps the touch screen of the machine';
    assert.ok(!briefProblems(job, cleanBrief(brief, job)).some((p) => /text on screen/.test(p)));
  }
});

test('one word over the limit is refused at every length, and the limit itself is not', async () => {
  for (const seconds of SECONDS) {
    const { job } = await briefFor('talking_creator', seconds);
    const say = (n) => {
      const brief = structuredClone(job.pro.brief);
      brief.beats.forEach((b, i) => { b.says = i === 0 ? Array(n - (brief.beats.length - 1)).fill('cup').join(' ') : 'cup'; b.reply = ''; });
      return briefProblems(job, cleanBrief(brief, job)).filter((p) => /too long/.test(p));
    };
    assert.deepEqual(say(core.spokenLimit(seconds)), [], `${seconds}s`);
    assert.equal(say(core.spokenLimit(seconds) + 1).length, 1, `${seconds}s`);
  }
});

test('the director gets a last pass only for what code still refuses, without the advice', async () => {
  for (const [refused, passes] of [[['broken'], 3], [[], 2]]) {
    const asked = [];
    const agents = { pro: async (input) => {
      if (input.step === 'director') asked.push(input.problems);
      if (input.step === 'review') return { reaches_goal: false, notes: ['Shot 1: closer.'] };
      return demoAgents.pro(input);
    } };
    const job = { type: 'talking_creator', seconds: 10, product: { name: 'clay cup', language: 'English', description: 'A clay cup.' }, choices: {}, pro: {}, photos: { product: [] } };
    await writeBrief({ agents, job, images: [], check: async () => refused });
    assert.equal(asked.length, passes);
    if (passes === 3) assert.deepEqual(asked[2], ['broken']);
  }
});

test('a refused claim names the shot that made it', async () => {
  const CLAIM = "The script makes a claim about the product being sold, that the shop's text does not give.";
  const jev = { pickType: async () => null, pickLine: async () => null, guard: async (facts, prompt) => (prompt.includes('unbreakable') ? [CLAIM] : []) };
  const { studio, job } = await briefFor('talking_creator', 10, { jev });
  const brief = structuredClone(job.pro.brief);
  brief.beats.forEach((b, i) => { b.says = ['Look at this clay cup of mine, right here today.', 'This clay cup is unbreakable, really, every single day.', 'It holds thirty cl, so pick it up now.'][i]; b.reply = ''; });
  await (await studio.approveBrief(job.id, { brief })).done;
  assert.ok(job.direct.problems.some((p) => p.startsWith('Shot 2, "This clay cup is unbreakable')), job.direct.problems.join(' | '));
  assert.ok(!job.direct.problems.some((p) => /^Shot [13],/.test(p)));
});

test('film wording and talk of what is missing are refused in the brief, before any picture is paid for', async () => {
  for (const seconds of SECONDS) {
    const { job } = await briefFor('jewelry', seconds);
    for (const [words, refused] of [['A raking light crosses the ring', /raking light/], ['Slow motion as it turns', /[Ss]low motion/], ['The chain is not visible', /what is missing/]]) {
      const brief = structuredClone(job.pro.brief);
      brief.beats.at(-1).framing = words;
      assert.ok(briefProblems(job, cleanBrief(brief, job)).some((p) => refused.test(p)), `${seconds}s: ${words}`);
    }
  }
});

test('a brief stays inside its type: no face with hands only, nobody when the product is alone', async () => {
  const bad = { hands: ['Her face as she smiles at the jar', 'A woman lifts the jar to the mirror'], none: ['One hand lifts the pack', 'She bites the snack'] };
  for (const type of SPOKEN.filter((t) => TYPES[t].who !== 'person')) for (const seconds of SECONDS) {
    const { job } = await briefFor(type, seconds);
    const refusedFor = (words) => {
      const brief = structuredClone(job.pro.brief);
      brief.beats.at(-1).action = words;
      return briefProblems(job, cleanBrief(brief, job)).some((p) => /^This format shows/.test(p));
    };
    const at = `${type} ${seconds}s`;
    for (const words of bad[TYPES[type].who]) assert.ok(refusedFor(words), `${at}: ${words}`);
    assert.ok(!refusedFor('The handmade jar of face cream stays on the shelf'), at);
    if (TYPES[type].who === 'hands') assert.ok(!refusedFor("A woman's two hands open the jar"), at);
  }
});

test('every type says what its Pro brief has to keep showing', () => {
  for (const [id, t] of Object.entries(TYPES)) assert.ok(t.stays?.length > 20, id);
});

test('every Pro writer gets the chosen type, the anchor order, and the shot writers its bank of moves', async () => {
  for (const type of SPOKEN) for (const step of ['strategy', 'script', 'shots', 'director']) {
    let sent = '';
    const fake = async (url, o) => { sent = JSON.parse(o.body).messages.map((m) => (typeof m.content === 'string' ? m.content : m.content.map((c) => c.text ?? '').join('\n'))).join('\n'); return new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] })); };
    const job = { type, seconds: 10, product: { name: 'clay cup', language: 'English', description: 'A clay cup.' }, photos: { product: [] }, choices: {}, pro: {} };
    await createAgents('k', fake).pro({ step, job, n: 3, images: [], data: {} }).catch(() => {});
    const at = `${type} ${step}`;
    assert.ok(sent.includes(`"${TYPES[type].label}"`) && sent.includes(TYPES[type].stays), at);
    assert.match(sent, /opens on a hook only this product could have/, at);
    assert.equal(sent.includes('The bank of ways'), step === 'shots' || step === 'director', at);
    if (step === 'shots') for (const p of presetsFor(job)) assert.ok(sent.includes(p.title), `${at}: ${p.id}`);
  }
});
