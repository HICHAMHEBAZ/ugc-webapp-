// Writer -> assembly -> checks: what reaches the final prompt. Each test states the correct behaviour, so a failing
// test is an open defect. Generators use ordinary sentences: a guard must pass them, not only catch bad templates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { presetPlan } from '../lib/presets.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const job = (over = {}, product = {}) => {
  const type = over.type ?? 'jewelry';
  return {
    type, seconds: 4, aspect: '9:16',
    product: { name: 'silver earring', description: 'silver earring', size: '', language: 'English', ...product },
    photos: { product: ['p.jpg'] },
    sheets: { ...(TYPES[type].who === 'none' ? {} : { character: { file: 'c.png' } }), environment: { file: 'e.png' } },
    ...over,
  };
};
const plan = (over = {}) => ({
  scene: 'A small kitchen with a wooden table.', camera: 'Phone on a tripod 45 cm from the table.',
  beats: ['The right hand sets the jar down.', 'The right hand rests on the table.'], spoken_line: 'Look at this one.', sound: 'a soft knock', ...over,
});
const assemble = (over = {}, jobOver = {}, product = {}) => core.assemblePrompt({ job: job(jobOver, product), plan: plan(over) });
const lineOf = (prompt, start) => prompt.split('\n').find((l) => l.startsWith(start)) ?? '';
const gate = (over = {}, jobOver = {}, product = {}) => {
  const j = job(jobOver, product);
  return core.lint(j, core.assemblePrompt({ job: j, plan: plan(over) }));
};
const passes = (sentences, check) => fc.assert(fc.property(fc.constantFrom(...sentences), check), { numRuns: 60 });

// ---------- guards that fire on ordinary writing ----------

test('moving a head, a product or steam near the lens is not a camera move', async () => {
  await passes([
    'She tilts her head and looks into the lens.',
    'The right hand pushes the jar 5 cm toward the lens.',
    'Steam drifts in front of the lens.',
    'The right hand tilts the bottle so the label faces the phone.',
    'Her hair drifts across her cheek as she faces the camera.',
    'The left hand does not move while the right lifts the jar toward the lens.',
  ], (beat) => {
    for (const filming of ['tripod', 'handheld']) {
      assert.deepEqual(gate({ beats: [beat, 'The right hand rests.'] }, { filming }).filter((v) => /camera/i.test(v)), [], `${filming}: ${beat}`);
    }
  });
});

test('golden light, a pearl-sized dab and crystal clear water are not invented materials', async () => {
  await passes([
    'Golden afternoon light falls on the jar.',
    'The right hand takes a pearl-sized dab of cream.',
    'A crystal clear drop falls beside the bottle.',
    'The crust turns golden under the window light.',
  ], (beat) => assert.deepEqual(gate({ beats: [beat, 'The right hand rests.'] }), [], beat));
});

test('a material the shop named in French or Arabic may be named in the English beats', () => {
  for (const [description, beat] of [['Bague en or 18 carats', 'The gold ring turns once.'], ['Collier de perles', 'The pearls catch the light.'], ['خاتم من الذهب', 'The gold ring turns once.']]) {
    assert.deepEqual(gate({ beats: [beat, 'The right hand rests.'] }, {}, { name: description, description }), [], description);
  }
});

test('ordinary French and English words are not health promises', async () => {
  const own = 'amlou, miel pur, rempli à la main';
  await passes([
    'Chaque pot est rempli soigneusement à la main.',
    'Une touche soignée pour votre table.',
    'A tray of Moroccan sweet treats sits on the table.',
    'A little treat with the afternoon tea.',
  ], (s) => assert.equal(core.riskyWords(s, own), null, s));
});

test('"e.g.," and "etc.," are not broken punctuation', async () => {
  await passes([
    'Spoons, jars, etc., sit on the counter.',
    'A few small things, e.g., a cup, stand on the left.',
    'The shelf is approx., 40 cm wide.',
  ], (scene) => assert.deepEqual(gate({ scene }), [], scene));
});

test('light from one window reaching the other wall does not move the window', async () => {
  await passes([
    'The shelf on the right wall catches the window light.',
    'A towel hangs on the right wall and the window is behind the phone.',
    'The right wall is lit softly by the window.',
    'A shelf on the right wall and the window behind it.',
  ], (scene) => assert.deepEqual(core.conflicts(assemble({ scene, layout: 'The window is on the left wall.' })), [], scene));
});

test('"eye level" and a note that the eyes are out of frame are not a chin-up contradiction', async () => {
  await passes([
    'The jar is held at eye level of the lens.',
    'Her eyes stay out of the frame.',
    'The clasp is a small hook and eye at the back.',
  ], (behaviour) => assert.deepEqual(core.conflicts(assemble({ behaviour }, {}, { name: 'silver necklace' })), [], behaviour));
});

test('the sentence the shop typed may say that something is not used', async () => {
  await passes(['Preservatives are not used here.', 'Not used to this taste yet?', 'It is not worn out after a year.'], (say) => {
    assert.deepEqual(gate({}, { type: 'talking_creator', say }), [], say);
  });
});

// ---------- defects the checks let through ----------

test('with cuts, the close-up shot still cannot ask for the whole body', () => {
  const out = assemble({ beats: ['Wide view of the room.', 'Close-up: full-body view from head to toe.', 'Medium view, a nod.'] }, { seconds: 10 });
  assert.ok(core.conflicts(out).some((v) => /close/i.test(v)), lineOf(out, 'FRAMING'));
});

test('a camera told to stay still cannot also move closer or rise', async () => {
  await passes(['The camera moves 10 cm closer to the jar.', 'The phone slowly rises 20 cm.', 'The camera circles the jar.'], (beat) => {
    assert.ok(gate({ beats: [beat, 'The right hand rests.'] }, { filming: 'tripod' }).some((v) => /camera/i.test(v)), beat);
  });
});

test('a hand that holds the phone has no second job', () => {
  const out = gate({ camera: TYPES.beauty_apply.defaults.camera, left_hand: 'holds the jar', right_hand: 'spreads the cream on the back of the other hand' }, { type: 'beauty_apply' });
  assert.ok(out.some((v) => /hand/i.test(v)), 'phone and jar are both in the left hand, and nothing says so');
});

test('a video with nothing to say is refused, whatever its type', () => {
  for (const type of Object.keys(TYPES)) {
    assert.ok(gate({ spoken_line: '' }, { type }).some((v) => /no words to say/.test(v)), type);
    assert.ok(!gate({ spoken_line: 'Look at this one.' }, { type }).some((v) => /no words to say/.test(v)), type);
  }
});

test('a written frame shape or length that differs from the chosen one is refused', () => {
  assert.ok(gate({ scene: 'A vertical 9:16 phone clip in a kitchen.' }, { aspect: '16:9' }).length > 0, '9:16 inside a 16:9 script');
  assert.ok(gate({ scene: 'A 10 second clip in a kitchen.' }, { seconds: 4 }).length > 0, '10 seconds inside a 4 second script');
});

// ---------- what the code itself puts in or cuts out ----------

test('a spoken line within the word limit is never cut', async () => {
  const word = fc.constantFrom('authentique', 'cosmétique', 'soigneusement', 'artisanalement', 'exceptionnellement', 'huile', 'argan', 'disponible');
  await fc.assert(fc.property(fc.array(word, { minLength: 12, maxLength: 16 }), (words) => {
    const said = lineOf(assemble({ spoken_line: words.join(' ') }, { type: 'talking_creator', seconds: 10 }), 'VOICE').match(/"(.*)"/)?.[1] ?? '';
    assert.equal(said.trim(), words.join(' '), `${words.join(' ').length} characters, ${words.length} words`);
  }));
});

test('without people there is no behaviour or face, and hands alone have no face', () => {
  const people = { behaviour: 'Her shoulders relax and she blinks.', expression: 'Her brows lift.' };
  assert.equal(lineOf(assemble(people, { type: 'asmr_hero' }), 'BEHAVIOUR'), '');
  for (const type of ['asmr_hero', 'hands_only', 'unboxing', 'home_demo']) assert.equal(lineOf(assemble(people, { type }), 'FACE AND EXPRESSION'), '', type);
});

const jpg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0, 1]).toString('base64')}`;
async function scripted(write, input = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const studio = createStudio({ dir, agents: { ...demoAgents, wantsDetail: true, write }, media: demoMedia });
  const made = studio.create({ description: 'silver pendant necklace', photos: { product: [jpg] }, ...input });
  await studio.run(made.id);
  rmSync(dir, { recursive: true, force: true });
  return made.script;
}

test('the writer is not asked for a person\'s behaviour in a video without people', async () => {
  const asked = [];
  await scripted(async ({ job: j, problems }) => { asked.push(...problems); return demoAgents.write({ job: j }); }, { type: 'asmr_hero' });
  assert.deepEqual(asked.filter((p) => /behaviour/.test(p)), []);
});

test('a rewrite asked only for more detail never replaces a clean draft with a blocked one', async () => {
  let calls = 0;
  const script = await scripted(async ({ job: j }) => {
    // Complete for the video model; only the room is described thinly.
    const draft = { ...presetPlan(j), layout: 'A table.', spoken_line: 'Look at this one, it is right here, I wear it daily.' };
    return calls++ ? { ...draft, beats: ['The gold chain swings.', 'The chin lifts.'] } : draft;
  });
  assert.ok(calls > 1, 'a rewrite was asked for');
  assert.deepEqual(script.violations, [], 'the first draft was clean, only thin');
});

test('a talking video without any words is flagged, not filmed silent', async () => {
  const script = await scripted(async ({ job: j }) => ({ ...(await demoAgents.write({ job: j })), spoken_line: '' }), { type: 'talking_creator' });
  assert.ok(script.violations.length > 0, lineOf(script.prompt, 'No speech'));
});

test('jewellery is framed where it is worn, the object named before its parts', () => {
  for (const [name, area] of [
    ['silver chain bracelet', /hand and wrist/], ['silver ring with a chain band', /hand and wrist/], ['silver pendant earrings', /ear and jaw/],
    ['bague en argent', /hand and wrist/], ['boucles d\'oreilles en argent', /ear and jaw/], ['collier en argent', /chin to the upper chest/],
  ]) assert.match(core.framing(job({}, { name, description: name })), area, name);
});

test('a part left out of the video removes only that part of the size', () => {
  const out = assemble({ not_in_video: ['cap'] }, {}, { size: 'Capacity: 30 ml' });
  assert.match(lineOf(out, 'PRODUCT ('), /Capacity: 30 ml/);
});

test('an outdoor sound is not placed in a quiet room', () => {
  // The bank's "friend follows two steps" pattern is filmed in open shade with this sound.
  assert.doesNotMatch(lineOf(assemble({ scene: 'Open shade on a street.', sound: 'footsteps and street air' }, { type: 'clothing_tryon' }), 'AMBIENT'), /quiet room/);
});

test('a long hand instruction is not left ending on half a clause', () => {
  const does = 'reaches in from the lower right edge of the frame, closes around the glass jar with the thumb in front and four fingers behind, lifts it 10 cm straight up from the wooden table, turns it a quarter so the label faces the lens, and sets it back';
  const hands = lineOf(assemble({ right_hand: does }), 'HANDS');
  const kept = hands.replace(/^HANDS: Right hand: /, '').replace(/\.$/, '');
  assert.ok(does === kept || /^[,.;]/.test(does.slice(kept.length)), hands);
});

test('for a try-on the writer is not told the clothes come from the character sheet', async () => {
  let sent = '';
  const agents = createAgents('k', async (url, o) => {
    sent = JSON.parse(o.body).messages[1].content.at(-1).text;
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{}' } }] }) };
  });
  await agents.write({ job: job({ type: 'clothing_tryon' }), images: [] }).catch(() => {});
  assert.doesNotMatch(lineOf(sent, 'Pictures:'), /hands, clothes/);
});

// ---------- holds today: every type, length and shape ----------

test('every type, length and shape assembles a script that passes its own gate', () => {
  const fill = (k) => Array.from({ length: 40 }, (_, i) => `${k} detail ${i} sits 4 cm from the left.`).join(' ');
  for (const [type, t] of Object.entries(TYPES)) {
    for (const seconds of [4, 8, 9, 10]) {
      for (const aspect of core.ASPECTS) {
        const j = job({ type, seconds, aspect }, { name: 'argan oil', description: 'argan oil', size: '50 ml' });
        const prompt = core.assemblePrompt({ job: j, plan: plan({
          scene: fill('scene'), layout: fill('layout'), camera: fill('frame'),
          beats: t.shots({ ...t.defaults, line: 'Argan oil.', language: 'English' }).map((s, i) => `${s[2]} ${fill(`beat${i}`)}`).slice(0, seconds >= 6 ? 3 : 2),
          behaviour: fill('pose'), expression: fill('face'), movement: fill('move'), spoken_line: 'Argan oil.',
        }) });
        assert.ok(prompt.length <= core.MAX_PROMPT, `${type} ${seconds} ${aspect}: ${prompt.length}`);
        assert.deepEqual(core.lint(j, prompt), [], `${type} ${seconds} ${aspect}`);
      }
    }
  }
});
