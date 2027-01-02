// The script writer for each length, the vowel marks the video model gets, and the second reading of a Darija line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { factOf } from '../lib/story.mjs';
import { reviewOf } from '../lib/charters.mjs';
import { DARIJA_WRITER, sayingLine, spell } from '../lib/darija.mjs';
import { LEXICON, MARKS, badMark, voiced, unvoiced, marksFor } from '../lib/harakat.mjs';
import { tempDir } from './support/tmp.mjs';

const photo = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const FACT = 'The thick wall keeps fingers cool';
const fill = (lead, n) => [...lead.split(' '), ...'and then sit with me by the window while the morning light comes over the small table where we always leave it ready for whoever wakes first and wants something warm before the long day starts in this house of ours again today'.split(' ')].slice(0, n).join(' ') + '.';
const SHORT = fill('Why does this clay cup never burn your fingers', 22);
const LONG = fill('Why does this clay cup never burn your fingers', 45);
const SECOND = fill('Glass or clay for the tea you drink slowly', 45);

function make({ agents = {}, jev = {}, order = {}, studio: options = {} } = {}) {
  const jevs = { pickKind: async () => ({ type: 'talking_creator', care: false }), pickType: async () => null, pickLine: async () => null, guard: async () => [], ...jev };
  const studio = createStudio({ dir: tempDir('ugc-writer-'), jev: jevs, media: demoMedia, pollMs: 1, maxPolls: 3, cap: 100, ...options,
    agents: { ...demoAgents, direct: async ({ job }) => ({ photo_shows_product: true, insight: 'x', options: [{ angle: 'moment', idea: 'Hot tea, cool fingers', line: job.seconds === 20 ? '' : SHORT, tone: 'excited', asks: 'Does it burn?', answer: FACT }], unresolved: [] }), ...agents } });
  const job = studio.create({ description: `A clay cup. ${FACT}.`, seconds: 10, angles: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [photo] }, ...order });
  return { studio, job };
}

/** A 20 second angle whose orchestrator sent no words: they are written when it is picked. `faults` answers the reviewer of each line. */
async function picked({ lines, faults = () => [], order }) {
  let on = false;
  const told = [], states = [];
  const { studio, job } = make({ order,
    jev: { review: async (state) => { if (!on || !state.includes('The work to review')) return []; states.push(state); return faults(state.split('The work to review:\n')[1]); } },
    agents: { lines: async (x) => { if (!on) return { options: [] }; told.push(x); return lines(told.length); } },
  });
  await studio.run(job.id);
  on = true;
  await studio.pick(job.id, { angles: [2] }).done;
  return { job, told, states };
}
const answer = (line) => ({ options: [{ line, tone: 'excited' }] });
const chosen = (job) => job.lines.options[job.lines.chosen].line;

test('the lines of a picked length are reviewed against the fact its option named, and a clean one costs one call', async () => {
  const { job, told, states } = await picked({ lines: () => answer(LONG) });
  assert.equal(told.length, 1);
  assert.equal(chosen(job), LONG);
  assert.match(states[0], new RegExp(`It makes the viewer ask: Does it burn\\?\\nThe one fact: ${FACT}`));
});

test('a line with a fault is written once more with the reason, and a worse or missing second try leaves the first', async () => {
  const better = await picked({ lines: (n) => answer(n === 1 ? LONG : SECOND), faults: (w) => (w === LONG ? ['Filler.'] : []) });
  assert.equal(better.told.length, 2);
  assert.match(better.told[1].problems.join(' '), /Filler\./);
  assert.equal(chosen(better.job), SECOND);
  const worse = await picked({ lines: (n) => answer(n === 1 ? LONG : SECOND), faults: (w) => (w === LONG ? ['Filler.'] : ['Filler.', 'Off.']) });
  assert.equal(chosen(worse.job), LONG);
  const down = await picked({ lines: (n) => { if (n > 1) throw new Error('down'); return answer(LONG); }, faults: () => ['Filler.'] });
  assert.equal(chosen(down.job), LONG);
  const always = await picked({ lines: () => answer(LONG), faults: () => ['Filler.'] });
  assert.equal(always.told.length, 2);
  assert.equal(always.job.script.status, 'ready');
});

test('words the shop gave itself are not reviewed', async () => {
  const { told, states } = await picked({ lines: () => answer(LONG), faults: () => ['Filler.'], order: { say: 'Hot tea, cool fingers.' } });
  assert.equal(told.length, 0);
  assert.equal(states.length, 0);
});

test('the picked line is rewritten only for one that is read as better: a tie keeps the words the shop picked', async () => {
  const other = fill('Glass or clay for your slow morning tea', 22);
  for (const [rewrite, kept] of [[['a', 'b'], SHORT], [['a'], SHORT], [[], other]]) {
    const { studio, job } = make({
      jev: { review: async (state) => (!state.includes('The work to review') ? [] : state.endsWith(SHORT) ? ['a'] : rewrite) },
      agents: { lines: async () => answer(other) },
    });
    await studio.run(job.id);
    await studio.pick(job.id, { angles: [1] }).done;
    assert.equal(job.lines.options[job.lines.chosen].line, kept);
  }
});

test('the fact of an option counts only while the shop text states it', () => {
  fc.assert(fc.property(fc.string(), fc.string(), fc.string(), (answerText, description, fact) => {
    const got = factOf({ product: { description, fact }, direct: { answer: answerText } });
    assert.ok(got === fact || got === answerText);
  }));
  const job = { product: { description: 'A cup. The thick wall, keeps fingers cool!', fact: 'clay' }, direct: { answer: FACT } };
  assert.equal(factOf(job), FACT);
  job.product.description = 'A cup.';
  assert.equal(factOf(job), 'clay');
});

test('the reviewer of the words looks for a list only in a short video, and for the wish only when there is one', () => {
  for (const seconds of [6, 10, 20]) for (const direction of ['', 'Say it is handmade']) {
    const faults = reviewOf('lines', { seconds, direction });
    assert.equal('list' in faults, seconds < 15);
    assert.equal('wish' in faults, Boolean(direction));
    for (const f of Object.values(faults)) assert.match(f, /^[A-Z][^?]+\.$/);
  }
});

test('the writers name the question before the line, and the script writer gets everything for its length', async () => {
  const job = { type: 'talking_creator', seconds: 20, aspect: '9:16', direction: 'Say it is handmade', say: '', sheets: {}, choices: {}, notes: {}, photos: { product: ['a.png'], environment: [] }, product: { name: 'cup', description: 'A clay cup.', language: 'English', size: '30 cl' } };
  for (const call of ['lines', 'direct']) {
    let body;
    const agents = createAgents('k', async (url, init) => { body = JSON.parse(init.body); return { ok: false, status: 400, json: async () => ({}) }; });
    await agents[call]({ job, images: [] }).catch(() => {});
    const keys = Object.keys(body.response_format.json_schema.schema.properties.options.items.properties);
    assert.ok(keys.indexOf('asks') < keys.indexOf('line'), call);
    if (call === 'direct') assert.ok(keys.indexOf('answer') < keys.indexOf('line'));
    else {
      const text = body.messages[1].content.at(-1).text;
      for (const part of ['USAGE CARD', 'Say it is handmade', '20 seconds', '30 cl']) assert.ok(text.includes(part), part);
    }
  }
  assert.ok(!DARIJA_WRITER.includes('شنو كيدير؟ ...'));
});

// ---------- vowel marks ----------
const plainLine = 'واش كترش العطر بزاف؟ كيهدن الحمورية دغيا، فيه تمنية وتلاتين غرام.';
const markedLine = 'واش كتْرشّ العْطر بزّاف؟ كيهدّن الحْموريّة دغْيا، فيه تْمنية وتْلاتين غْرام.';
const letters = (s) => s.replace(MARKS, '');

test('the lexicon passes its own checks and marks a line without changing a letter', () => {
  for (const [plain, marked] of Object.entries(LEXICON)) assert.equal(badMark(plain, marked), null, marked);
  assert.equal(voiced(plainLine, LEXICON).normalize('NFC'), markedLine.normalize('NFC'));
  assert.equal(letters(spell(markedLine)), letters(spell(plainLine)));
});

test('a mark that changes a letter, closes a word with a vowel or is Standard Arabic is refused', () => {
  for (const [plain, marked] of [['بزاف', 'بزّااف'], ['قبل', 'قبلَ'], ['قبل', 'قبلً'], ['فيه', 'فِيه'], ['قبل', 'قَبِل'], ['ملّي', 'ملي'], ['كبير', 'كبَِير']]) assert.ok(badMark(plain, marked), marked);
});

test('whatever a model answers, the words keep their letters', () => {
  const mark = fc.constantFrom('', '\u064B', '\u064E', '\u064F', '\u0650', '\u0651', '\u0652', 'x', 'ا');
  const word = fc.constantFrom('واش', 'قبل', 'العطر', 'فيه', 'ملّي');
  fc.assert(fc.property(fc.array(word, { minLength: 1, maxLength: 6 }), fc.array(mark, { maxLength: 6 }), (list, marks) => {
    const line = list.join(' ');
    const map = Object.fromEntries(list.map((w) => [letters(w), [...w].map((c, i) => c + (marks[i] ?? '')).join('')]));
    assert.equal(letters(voiced(line, map)), letters(line));
  }));
});

test('only unknown words are asked about, once, and a failed or wrong answer films the plain word', async () => {
  const asked = [];
  const agents = { marks: async ({ words }) => { asked.push(words); return { words: [{ plain: 'سخون', marked: 'سْخون' }, { plain: 'الكاس', marked: 'الكأس' }] }; } };
  const map = await marksFor(agents, 'بزاف سخون الكاس');
  assert.deepEqual(asked, [['سخون', 'الكاس']]);
  assert.equal(voiced('بزاف سخون الكاس', map), 'بزّاف سْخون الكاس'.normalize('NFC'));
  await marksFor(agents, 'سخون الكاس', map);
  assert.equal(asked.length, 1);
  const down = await marksFor({ marks: async () => { throw new Error('down'); } }, 'سخون');
  assert.equal(voiced('سخون', down), 'سخون');
});

test('the rules read marked words as plain ones', () => {
  assert.ok(core.riskyWords('هاد الكريم كيْداوِي الحبوب'));
  assert.ok(core.madeUp('جْرَّبْت هاد الكريم'));
  assert.equal(core.wordCount(markedLine), core.wordCount(plainLine));
  assert.equal(core.spokenIn(`0s to 6s: Says: "${markedLine}"`), unvoiced(markedLine));
  assert.equal(sayingLine(markedLine), sayingLine(unvoiced(markedLine)));
});

const darija = { description: 'A cup. It keeps tea hot.', seconds: 10, product: { name: 'cup', language: 'Moroccan Darija' }, photos: { product: [photo] } };

test('the script carries the marks, its approval covers them, and what is shown or said back stays plain', async () => {
  for (const harakat of [true, false]) {
    const { studio, job } = make({ studio: { harakat }, order: { ...darija, angles: false, say: plainLine } });
    await studio.run(job.id);
    const { prompt, key } = job.script;
    assert.equal(prompt.includes('العْطر'), harakat);
    assert.equal(core.spokenIn(prompt), unvoiced(core.spokenIn(prompt)));
    assert.ok(core.spokenIn(prompt).includes('العطر'));
    assert.equal(job.say, plainLine);
    assert.equal(key, core.approvalKey({ prompt, refs: core.references(job), seconds: job.seconds, aspect: job.aspect, take: job.take }));
  }
});

// ---------- the second reading ----------
const SAID = 'واش أتاي ديالك ديما كيبرد قبل ما تكملو؟ هاد الكاس كتعمرو مع الفطور، وملي كترجع ليه من بعد كتلقاه باقي سخون.';
const FIXED = SAID.replace('ديما', 'دغيا');

async function read(proofread, order = {}) {
  let calls = 0;
  const { studio, job } = make({ order: { ...darija, angles: false, ...order }, agents: {
    direct: async () => ({ photo_shows_product: true, options: [{ idea: 'Tea stays hot', line: SAID, tone: 'excited' }], unresolved: [] }),
    proofread: async (x) => { calls++; return proofread(x); },
  } });
  await studio.run(job.id);
  return { job, calls };
}

test('the chosen Darija line is read once more, and an edit that fails a check or never comes leaves it', async () => {
  const good = await read(async () => ({ line: FIXED, changes: [] }));
  assert.equal(good.calls, 1);
  assert.equal(unvoiced(core.spokenIn(good.job.script.prompt)), unvoiced(spell(FIXED)));
  for (const proofread of [async () => ({ line: `${SAID} هذا` }), async () => ({ line: 'قصير.' }), async () => { throw new Error('down'); }]) {
    const { job } = await read(proofread);
    assert.equal(core.spokenIn(job.script.prompt), unvoiced(spell(SAID)));
  }
});

test('typed words and other languages are not proofread', async () => {
  assert.equal((await read(async () => assert.fail(), { say: SAID })).calls, 0);
  assert.equal((await read(async () => assert.fail(), { product: { name: 'cup', language: 'English' } })).calls, 0);
});
