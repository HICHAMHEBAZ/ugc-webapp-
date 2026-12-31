import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORMAL, checkDarija, isDarija, DARIJA_WRITER, spell, breathe, tidyEnd, careWords } from '../lib/darija.mjs';
import { createStudio } from '../lib/studio.mjs';
import * as core from '../lib/core.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const good = 'شوف هاد الحاجة مزيانة.';
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;

test('every formal word is caught, alone, joined to و or ف, and with vowel marks', async () => {
  await fc.assert(fc.property(fc.constantFrom(...Object.keys(FORMAL)), fc.constantFrom('', 'و', 'ف'), fc.boolean(), (w, joined, marked) => {
    if (['فلم', 'ولدي'].includes(joined + w)) return;
    const word = joined + (marked ? `${w[0]}\u064E${w.slice(1)}` : w);
    assert.ok(checkDarija(`شوف ${word} دابا`).some((p) => p.includes('formal')), word);
  }), { numRuns: 500 });
});

test('digits and foreign letters are refused, the shop\'s own brand is not', async () => {
  await fc.assert(fc.property(fc.nat(), (n) => assert.ok(checkDarija(`${good} ${n}`).some((p) => p.includes('number')))));
  await fc.assert(fc.property(fc.stringMatching(/^[B-HJ-Z][a-z]{3,8}$/), (name) => {
    assert.equal(checkDarija(`${good} ${name}`).length, 1);
    assert.deepEqual(checkDarija(`${good} ${name}`, `${name} mug`), []);
  }));
  assert.deepEqual(checkDarija(good), []);
  assert.equal(checkDarija('لا تفوت هاد الفرصة').length, 1);
});

test('Darija is recognised by name, other languages are not', () => {
  for (const l of ['Moroccan Darija', 'darija, casual', 'الدارجة المغربية', 'Moroccan Arabic', 'arabe marocain']) assert.ok(isDarija(l), l);
  for (const l of ['English', 'French', 'Arabic', 'Moroccan French', '', undefined]) assert.ok(!isDarija(l), String(l));
});

async function scriptWith(lines, over = {}) {
  const seen = [];
  let i = 0;
  const agents = { ...demoAgents, async write(input) {
    seen.push(input.problems);
    return { ...(await demoAgents.write(input)), spoken_line: lines[Math.min(i++, lines.length - 1)] };
  } };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'dar-')), agents, media: demoMedia });
  const job = studio.create({ type: 'talking_creator', seconds: 4, description: 'A blue mug', photos: { product: [png] }, product: { name: 'mug', language: 'Moroccan Darija' }, ...over });
  await studio.run(job.id);
  return { script: job.script, seen, studio, job };
}

test('a formal line is rewritten before anyone sees it', async () => {
  const { script, seen } = await scriptWith(['هذا هو المنتج', good]);
  assert.equal(seen.length, 2);
  assert.ok(seen[1].some((p) => p.includes('"هذا"')));
  assert.deepEqual(script.violations, []);
  assert.ok(script.prompt.includes(good));
});

test('a line that stays formal blocks filming until a person fixes it', async () => {
  const { script, seen } = await scriptWith(['هذا هو المنتج']);
  assert.equal(seen.length, 2, 'the same answer twice is not asked for a third time');
  assert.ok(script.violations.some((p) => p.includes('formal')));
});

test('editing the script around a formal line keeps its flag', async () => {
  const { studio, job } = await scriptWith(['هذا هو المنتج']);
  const flags = job.script.darija;
  assert.ok(flags.length);
  await studio.writeScript(job.id, job.script.prompt.replace('SCENE', 'SCENE ')).done;
  await studio.writeScript(job.id, `Soft morning. ${job.script.prompt}`).done;
  assert.deepEqual(studio.get(job.id).script.darija, flags);
});

test('a Latin word is allowed from the product name, not from the description', async () => {
  const over = { description: 'A blue mug for your kitchen', product: { name: 'Zellij mug', language: 'Moroccan Darija' } };
  assert.ok((await scriptWith(['شوف هاد kitchen زوين'], over)).script.darija.length);
  assert.deepEqual((await scriptWith(['شوف هاد Zellij زوين'], over)).script.darija, []);
});

test('the sentence the shop typed is left as written', async () => {
  const { script } = await scriptWith(['هذا'], { say: 'هذا هو المنتج' });
  assert.ok(!script.violations.some((p) => p.includes('Spoken line')));
  assert.ok(core.spokenIn(script.prompt).includes('هذا هو المنتج'));
});

test('words of other dialects are caught, the model sentences pass', () => {
  for (const l of ['هاد القنينة كتسوي اللون', 'مش بحال لخرين', 'وكمان مزيان']) assert.ok(checkDarija(l).some((p) => p.includes('not Moroccan')), l);
  for (const l of DARIJA_WRITER.match(/"[^"]{40,}"/g)) assert.deepEqual(checkDarija(l.slice(1, -1)), [], l);
});

test('ث and ذ are written as said, a formal word is left to be flagged', () => {
  assert.equal(spell('أتاي مثلج بلا ما يثقل، مثلا هذا'), 'أتاي متلج بلا ما يتقل، مثلا هذا');
});

test('a line without one mark gets its breaths, a punctuated line is left alone', () => {
  assert.equal(breathe('شنو كيدير هاد السيروم شوف كيرطب البشرة وزيد عليها راه خفيف'), 'شنو كيدير هاد السيروم؟ شوف كيرطب البشرة، وزيد عليها راه خفيف');
  for (const line of ['هاد الكاس راه خفيف، شوف كيفاش كيبان', 'هاد الكاس زوين']) assert.equal(breathe(line), line);
});

test('a loose word at the end is dropped, half a sentence joins the one before it, a good ending stays', () => {
  assert.equal(tidyEnd('كيوحد اللون، وراه خفيف، عرفتي؟'), 'كيوحد اللون، وراه خفيف.');
  assert.equal(tidyEnd('كيدخل دغيا فالصباح والليل! قبل الكريم ديالك'), 'كيدخل دغيا فالصباح والليل، قبل الكريم ديالك');
  for (const line of ['شوف هاد الكاس! راه كيبقى سخون.', 'ديرو قبل ما تخرج لخدمتك.', 'واش بغيتي تجربو؟']) assert.equal(tidyEnd(line), line);
});

test('formal care words are sent back with the everyday one', () => {
  for (const w of ['كيعطي الإشراق للبشرة', 'كينقص مظهر التجاعيد']) assert.equal(careWords(w).length, 1, w);
  assert.deepEqual(careWords('كينور الوجه وكيخلي التجاعيد الصغار يبانو قل'), []);
});
