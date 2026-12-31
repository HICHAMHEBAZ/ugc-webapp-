// What the agents are told, as properties: no rule contradicts another, and no rule is lost on the way to its worker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { newPerson } from '../lib/persona.mjs';
import { createAgents, demoAgents, calmFrame } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';
import { demoMedia } from '../lib/media.mjs';
import { TONES, presetsFor } from '../lib/presets.mjs';
import { PLACES } from '../lib/places.mjs';
import { createStudio } from '../lib/studio.mjs';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const photo = `data:image/png;base64,${png.toString('base64')}`;
const temp = () => mkdtempSync(join(tmpdir(), 'ugc-rules-'));
const settle = () => new Promise((r) => setTimeout(r, 20));
const words = (n, w = 'word') => Array.from({ length: n }, (_, i) => `${w}${i}`).join(' ');
const jobOf = (o = {}) => ({
  type: 'talking_creator', seconds: 10, aspect: '9:16', direction: '', say: '', sheets: {}, photos: { product: ['a.png'], character: [], environment: [] },
  ...o, product: { name: 'cup', description: 'A clay cup.', language: 'English', ...o.product },
});
/** What one agent call sends, without any network. */
async function sent(call) {
  let body;
  const agents = createAgents('test-key', async (url, init) => { body = JSON.parse(init.body); return { ok: false, status: 400, json: async () => ({}) }; });
  await assert.rejects(call(agents));
  return { system: body.messages[0].content, text: body.messages[1].content.at(-1).text, schema: body.response_format.json_schema.schema, model: body.model };
}
const studioWith = ({ agents, jev = null, dir = temp() } = {}) => createStudio({ dir, agents: { ...demoAgents, ...agents }, media: demoMedia, jev, pollMs: 1, maxPolls: 3, cap: 100 });
const order = (o = {}) => ({ type: 'talking_creator', description: 'A clay cup.', seconds: 10, product: { name: 'cup' }, photos: { product: [photo] }, ...o });
const GOOD = `The cup on your desk keeps the tea warm ${words(18, 'w')}`;

test('an agent that changes the shots is told what one calm phone clip can hold', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(...Object.keys(TYPES)), fc.integer({ min: 4, max: 10 }), async (type, seconds) => {
    const { system, schema } = await sent((a) => a.scenes({ job: jobOf({ type, seconds }), note: 'show the base' }));
    assert.ok(system.includes(calmFrame(TYPES[type])));
    assert.equal(schema.properties.shots.minItems, core.isMultiShot(seconds) ? core.SHOTS : 1);
  }));
});

test('the video prompt is written by code: no model call, and the same choices give the same plan', async () => {
  const agents = createAgents('test-key', async () => { throw new Error('no call expected'); });
  await fc.assert(fc.asyncProperty(fc.constantFrom(...Object.keys(TYPES)), fc.integer({ min: 4, max: 10 }), async (type, seconds) => {
    const job = jobOf({ type, seconds });
    assert.deepEqual(await agents.write({ job }), await agents.write({ job }));
  }));
});

test('the director chooses from lists: every tone, preset and place it may name exists', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(...Object.keys(TYPES)), async (type) => {
    const job = jobOf({ type }), { schema } = await sent((a) => a.direct({ job, images: [] })), option = schema.properties.options.items.properties;
    assert.deepEqual(option.preset.enum, presetsFor(job).map((p) => p.id));
    assert.deepEqual(option.tone.enum, Object.keys(TONES));
    assert.deepEqual(schema.properties.place.enum, [...Object.keys(PLACES), 'other']);
  }));
});

test('no format beat asks a person for what the calm frame forbids', async () => {
  await fc.assert(fc.property(fc.constantFrom(...Object.keys(TYPES)), fc.boolean(), (type, cuts) => {
    const beats = TYPES[type].shots({ ...TYPES[type].defaults, cuts }).map((s) => s[2]).join(' ');
    assert.doesNotMatch(beats, /\b(walk\w*|mid-step|steps? \d|two steps|leans?|half turn|turns? around)\b/i, type);
  }));
});

test('a sentence the shop typed is copied, never written again', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 20 }), async (n) => {
    const say = words(n), job = jobOf({ say, line: { line: 'Another line' } }), plan = await createAgents('test-key').write({ job });
    assert.equal(plan.spoken_line, say);
    assert.equal(core.spokenIn(core.assemblePrompt({ job, plan })), say);
  }));
});

test('learned rules are never announced as mistakes to avoid', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('direct', 'lines', 'scenes'), async (worker) => {
    const { system, text } = await sent((a) => a[worker]({ job: jobOf(), images: [], lessons: ['Keep the cup on the table.'] }));
    assert.match(system + text, /Follow every one:\n- Keep the cup on the table\./);
    assert.doesNotMatch(system + text, /NEVER repeat them/);
  }));
});

test('the line writer is not told both to order and not to order, nor to admit things', async () => {
  const { system, model } = await sent((a) => a.lines({ job: jobOf() }));
  assert.equal(model, 'meta/muse-spark-1.3');
  assert.doesNotMatch(system, /or how to order|small admission/);
  for (const worker of ['lines', 'direct']) {
    const out = (await sent((a) => a[worker]({ job: jobOf(), images: [] }))).system;
    assert.match(out, /Announce news or a change/);
    assert.match(out, /Give the speaker a personal history/);
  }
  await fc.assert(fc.asyncProperty(fc.integer({ min: 4, max: 10 }), async (seconds) => {
    const out = (await sent((a) => a.lines({ job: jobOf({ seconds }) }))).system;
    assert.equal(/one hook that already carries the benefit/.test(out), core.spokenMin(seconds) < 12);
    assert.ok(out.includes(`never under ${core.spokenMin(seconds)}, never over ${core.spokenLimit(seconds)}`));
  }));
});

test('invented news and an invented past are refused; the same news from the shop is not', async () => {
  const news = ['The daily dose has changed, look', 'They made a new formula for this', 'It just launched today', 'La dose a changé, regarde', 'Une nouvelle formule arrive', 'شوف، الجرعة تبدلات دابا', 'الثمن نقص اليوم'];
  const past = ["I'm tired of cold tea", 'I’m so sick of this', 'I tried ten of them', 'I used to hate mornings', "I've been drinking this daily", "J'ai testé ce produit", "J'en ai marre du thé froid", 'أنا جربت هاد الكاس', 'عييت من أتاي بارد'];
  const fine = ["You're tired of cold tea, right?", 'Have you tried it with mint?', 'The price is nine euros', 'One dose is five grams', 'This is for you, look at the clay', 'واش جربتي هاد الكاس؟', 'واش عمرك جربت أتاي هنا؟', 'Tu as essayé le thé ici ?', 'I love how the clay looks'];
  const tail = fc.constantFrom('', ' and that is it.', ' Look at it.');
  await fc.assert(fc.property(fc.constantFrom(...news), tail, (line, end) => {
    assert.ok(core.madeUp(line + end, 'A clay cup.'), line);
    assert.equal(core.madeUp(line + end, 'A clay cup with a new formula.'), null, line);
  }));
  await fc.assert(fc.property(fc.constantFrom(...past), tail, (line, end) => assert.ok(core.madeUp(line + end, line), line)));
  await fc.assert(fc.property(fc.constantFrom(...fine), tail, (line, end) => assert.equal(core.madeUp(line + end, ''), null, line)));
});

test('each refused line comes back with its own reason, and only a short one is told to say more', async () => {
  await fc.assert(fc.asyncProperty(fc.array(fc.integer({ min: 1, max: 40 }), { minLength: 1, maxLength: 3 }), async (sizes) => {
    const least = core.spokenMin(10), most = core.spokenLimit(10), floor = core.spokenFloor(10);
    const asked = [], options = sizes.map((n, i) => ({ line: words(n, `w${'abc'[i]}`), how: '' }));
    const studio = studioWith({ agents: { lines: async (x) => { asked.push(x.problems); return { options: structuredClone(options) }; } } });
    await studio.run(studio.create(order()).id);
    if (sizes.some((n) => n >= floor && n <= most)) return assert.equal(asked.length, 1);
    assert.equal(asked[1].length, sizes.length);
    sizes.forEach((n, i) => {
      assert.ok(asked[1][i].startsWith(`"${options[i].line}" (${n} words): `), asked[1][i]);
      assert.equal(/Say more/.test(asked[1][i]), n < floor);
      assert.equal(/Cut it/.test(asked[1][i]), n > most);
    });
  }), { numRuns: 25 });
});

test('a part listed as not shown but written elsewhere is a note for the rewrite, never a block', async () => {
  const field = fc.constantFrom('scene', 'movement', 'left_hand', 'right_hand', 'beats');
  await fc.assert(fc.property(field, fc.constantFrom('chain', 'cap', 'box (large)'), fc.boolean(), (key, part, there) => {
    const said = `It rests beside the ${there ? part : 'chainsaw captain'} here.`;
    const notes = core.hiddenNotes({ not_in_video: [part], [key]: key === 'beats' ? [said] : said });
    assert.equal(notes.length, there ? 1 : 0, said);
    if (there) assert.ok(notes[0].includes(`"${part}"`));
  }));
  const asked = [];
  const studio = studioWith({ agents: { write: async (x) => { asked.push(x.problems); return { ...(await demoAgents.write(x)), scene: 'A table with a chain on it', not_in_video: ['chain'] }; } } });
  const job = studio.create(order({ type: 'hands_only' }));
  await studio.run(job.id);
  assert.ok(asked[1].some((p) => /"chain" is in not_in_video but also in scene/.test(p)));
  assert.deepEqual(job.script.violations, []);
});

test('the claim check reads everything the shop stated, for the lines and for the script', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('', 'Say delivery is free this week'), fc.constantFrom('', '90 dirhams'), fc.constantFrom('', '12 cm'), async (direction, price, size) => {
    const read = [];
    const jev = { guard: async (facts) => { read.push(facts); return []; } };
    const studio = studioWith({ jev, agents: { lines: async () => ({ options: [{ line: GOOD, how: '' }] }) } });
    await studio.run(studio.create(order({ direction, product: { name: 'cup', price, size } })).id);
    assert.ok(read.length >= 2);
    for (const facts of read) for (const part of ['A clay cup.', direction, price, size]) assert.ok(facts.includes(part), part);
  }), { numRuns: 12 });
  let body;
  await createJev('test-key', async (url, init) => { body = JSON.parse(init.body); return { ok: true, json: async () => ({ answers: {} }) }; }).guard('facts', 'script');
  assert.match(body.questions.invented.instructions, /that the shop's text does not give/);
});

test('code never names what is absent when it describes the cast, and keeps the closing line', async () => {
  await fc.assert(fc.property(fc.constantFrom(...Object.keys(TYPES)), fc.integer({ min: 4, max: 10 }), (type, seconds) => {
    const t = TYPES[type], plan = { scene: 'A table by a window', camera: 'Phone on a tripod', beats: ['The right hand rests.', 'It stays.', 'It rests.'], spoken_line: 'Look at this', sound: 'cloth' };
    const lines = core.assemblePrompt({ job: jobOf({ type, seconds }), plan }).split('\n');
    assert.doesNotMatch(lines.find((l) => l.startsWith('CAST: ')), /\b(no|never|without)\b/i, type);
    assert.equal(lines.includes('Only the sounds below are heard.'), !t.spoken);
    assert.equal(lines.at(-1), 'No subtitles, no on-screen text, no stickers, no watermark.');
  }));
  await fc.assert(fc.property(fc.constantFrom('person', 'hands'), (who) => {
    const { prompt } = newPerson({ who });
    assert.match(prompt, /Unretouched photograph, clean plain backdrop to every edge\.$/);
    assert.doesNotMatch(prompt, /\bno (text|labels|borders|watermark|retouching)\b/i);
  }));
});

test('a refused idea is taught to the strategist only, and nobody waits for it', async () => {
  const taught = [];
  const idea = (text) => ({ idea: text, line: GOOD, tone: 'excited', preset: 'talk-bring-up' });
  const studio = studioWith({ agents: {
    direct: async () => ({ photo_shows_product: true, insight: 'x', options: [idea('A cup that cures the morning'), idea('A cup beside the tea')], unresolved: [] }),
    learn: async ({ failures }) => { taught.push(...failures); return { rules: ['Show the cup in use.'] }; },
  } });
  const job = studio.create(order());
  await studio.run(job.id); await settle();
  assert.deepEqual(job.direct.concepts.map((c) => c.idea), ['A cup beside the tea']);
  assert.deepEqual(taught, ['An idea was refused: "cures" is a promise you need proof for.']);
  assert.equal(studio.lessons(null).find((l) => l.rule === 'Show the cup in use.').for, 'strategy');
});

test('a line of a video the shop liked steers that shop only, in that language only', async () => {
  const repo = new URL('../darija-examples.txt', import.meta.url), before = readFileSync(repo, 'utf8');
  const dir = temp(), seen = [];
  const studio = studioWith({ dir, agents: { lines: async (x) => { seen.push(x.approved); return { options: [{ line: GOOD, how: '' }] }; } } });
  const run = async (owner, language) => { const j = studio.create(order({ product: { name: 'cup', language } }), owner); await studio.run(j.id); return j; };
  const job = await run('A', 'English');
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
  // The script in hand may change after the video; the video's own words are what was liked.
  await studio.writeScript(job.id, job.script.prompt.replace(GOOD, 'Other words')).done;
  studio.feedback(job.id, 'good', '');
  await run('A', 'english'); await run('B', 'English'); await run('A', 'French');
  assert.deepEqual(seen, [[], [GOOD], [], []]);
  studio.feedback(job.id, 'bad', '');
  await run('A', 'English');
  assert.deepEqual(seen.at(-1), []);
  assert.equal(readFileSync(repo, 'utf8'), before);
});

test('liked lines reach the writers with the warning not to copy their facts, a dozen at most', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 12 }), fc.constantFrom('English', 'Darija'), fc.constantFrom('lines', 'direct'), async (n, language, worker) => {
    const approved = Array.from({ length: n }, (_, i) => `liked line ${i}.`);
    const { system } = await sent((a) => a[worker]({ job: jobOf({ product: { language } }), images: [], approved }));
    assert.equal(system.includes('never copy their facts'), n > 0 || (language === 'Darija' && /approved\. Match/.test(system)));
    if (n) assert.ok(system.includes(`"liked line ${n - 1}."`));
    assert.ok((system.match(/^ {2}"/gm) ?? []).length <= 12);
  }));
});
