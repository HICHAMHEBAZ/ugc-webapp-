import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { FORMAL, FOREIGN, DARIJA_WRITER, checkDarija, spell } from '../lib/darija.mjs';

// Real Darija words that sit close to a listed word: look-alikes, joined prefixes, dropped hamzas.
const REAL = ('ليه وليه ليها ليك ديك داك داكشي هاديك هاداك هادشي ويلي ودي أودي إيه ايه تبع تبعتي هناك كان وكان كانت ولدي ولدك والديك فلان فلم ومو مول '
  + 'حيت فين كيف كي قد قدو يمكن ممكن حتى تا ولا ولكن ولات ولى إلا الا وإلا غير زوين واعر هكا هاكا تما تماك لهيه شي شوية بشوية شكون شنو علاش واش كيفاش فوقتاش شحال '
  + 'بزاف دابا ديما دغيا ملي فاش باش بلي بحال بلا زعما المهم مثلا راه راها حلو حلوة خلاص يعني زين هالة الهالات باس لاباس تمن بتمن تم متلج تلاتة ربعة سبعة ستة سير سيروم '
  + 'سوا ماشي مشى مشات جا جات حاجة حوايج قرعة القرعة فالقرعة علبة بالعلبة فالعلبة للوجه وجهك الحبوب الحمورية البشرة كيرطب كينقي كيهدن خمسطاش عشرين تلاتين ربعين مية ميتين تمنية').split(' ');
const real = fc.constantFrom(...REAL);
const realLine = fc.array(real, { minLength: 1, maxLength: 27 }).map((w) => w.join(' '));
const junk = fc.constantFrom('هذا', 'لهذا', 'حيث', 'كثير', 'مثلج', 'ف', 'و', 'لا', 'تنسى', 'SVR', '15', '٪', '،', ',', '?', '؟', '...', '…', ':', ';', '.', '-', '—', '😍', '\u200B', '\u064E', '\u0651', '\u0640', 'ثَلْج', 'إن شاء الله', '\u0654');
const messy = fc.array(fc.oneof(real, junk, fc.string({ maxLength: 3, unit: 'binary' })), { maxLength: 12 }).chain((w) => fc.constantFrom(' ', '').map((gap) => w.join(gap)));
const listed = [...Object.keys(FORMAL), ...Object.keys(FOREIGN)];
const letters = (s) => (s.match(/[\p{L}\p{M}]+/gu) ?? []).length;
const runs = { numRuns: Number(process.env.RUNS) || 1000 };

test('real Darija passes, in any order', async () => {
  for (const w of REAL) assert.deepEqual(checkDarija(`شوف ${w}`), [], w);
  await fc.assert(fc.property(realLine, (l) => assert.deepEqual(checkDarija(`شوف ${l}`), [], l)), runs);
});

test('everyday lines that were once refused pass', async () => {
  for (const l of ['قلت ليه يشوف هاد العلبة', 'ويلي شحال زوين', 'إيه مزيان', 'تبع معايا هاد الروتين', 'جا من هناك', 'لا نتا لا هو', 'لا نهار لا ليل', 'زرقا ولا تاخد الحمرا',
    'إِن شاء الله', 'إن شاء اللّه', 'غير خمسة عشرة دقايق', 'تمن عشرة دراهم', 'هاد السيروم كان مزيان', 'هادا ولدي']) assert.deepEqual(checkDarija(spell(l)), [], l);
});

test('every listed word can match, and its replacement passes the check', async () => {
  for (const w of listed) assert.ok(checkDarija(`شوف ${w} دابا`).length, `${w} can never match`);
  for (const use of [...Object.values(FORMAL), ...Object.values(FOREIGN)]) assert.deepEqual(checkDarija(use.replace(/ (?:before a noun|alone)\b|\bor\b|\(.*\)|\.\.\./g, ' ')), [], use);
});

test('spelling never hides a formal or foreign word', async () => {
  const prefixed = fc.oneof(fc.tuple(fc.constantFrom('', 'و'), fc.constantFrom(...listed)).map((p) => p.join('')),
    fc.tuple(fc.constantFrom('ب', 'ل', 'وب', 'ول', 'فل'), fc.constantFrom('هذا', 'هذه', 'ذلك')).map((p) => p.join('')),
    fc.tuple(fc.constantFrom('ال', 'وال', 'بال', 'فال', 'لل'), fc.constantFrom('شيء', 'أشياء', 'قارورة', 'قنينة')).map((p) => p.join('')));
  await fc.assert(fc.property(prefixed, fc.constantFrom('', '\u200B', '\u0640', '\u064E'), fc.nat(6), (w, mark, at) => {
    if (['ويلي', 'ودي', 'ومو', 'ولدي'].includes(w)) return;
    const i = 1 + (at % w.length), typed = w.slice(0, i) + mark + w.slice(i);
    assert.ok(checkDarija(spell(`شوف ${typed} دابا`)).length, `${w} got through`);
  }), runs);
});

// All a good line gets is the mark of a doubled letter, and millilitres spelled as said.
const unmarked = (l) => l.replace(/\u0651/g, '').replace(/ميلي(?!\p{L})/gu, 'ملي');

test('spell is stable, leaves no letter or mark a voice misreads, and adds no words', async () => {
  await fc.assert(fc.property(messy, (l) => {
    const once = spell(l);
    assert.equal(spell(once), once);
    assert.doesNotMatch(once, /[\u064B-\u0650\u0652\u0640\u200B-\u200F]|\.{2}|…/);
    assert.ok(!checkDarija(once).some((p) => p.includes('as it is said, with')), once);
    assert.ok(letters(once) <= letters(l.normalize('NFC')), once);
  }), runs);
  await fc.assert(fc.property(realLine, (l) => assert.equal(unmarked(spell(l)), l)), runs);
});

test('digits of any script and letters of any other script are refused', async () => {
  await fc.assert(fc.property(fc.constantFrom('7', '٧', '۷', '７', '½', '²'), (d) => assert.ok(checkDarija(`شوف ${d}`).some((p) => p.includes('number')))));
  await fc.assert(fc.property(fc.string({ unit: 'binary', minLength: 1, maxLength: 1 }).filter((c) => c !== 'ـ' && /(?!\p{Script=Arabic})\p{L}/u.test(c.normalize('NFC'))), (c) => assert.ok(checkDarija(`شوف ${c}`).length, c)), runs);
});

test('a brand passes however its accents are encoded, another word does not', async () => {
  assert.deepEqual(checkDarija('هاد Oréal زوين'.normalize('NFD'), 'L\'Oréal'), []);
  assert.equal(checkDarija('هاد kitchen زوين', 'L\'Oréal').length, 1);
});

test('formal teens are refused, the Moroccan ones pass', async () => {
  for (const n of ['خمسة عشر', 'ثلاثة عشر', 'تلاتة عشر', 'أحد عشر', 'اثنا عشر', 'خمس عشرة']) assert.ok(checkDarija(`فيه ${n} فالمية`).length, n);
  for (const n of ['حضاش', 'طناش', 'تلطاش', 'ربعطاش', 'خمسطاش', 'سطاش', 'سبعطاش', 'تمنطاش', 'تسعطاش']) assert.deepEqual(checkDarija(`فيه ${n} فالمية`), [], n);
});

test('the example lines pass, need no respelling and fill a 6 s clip, then 10 s ones', async () => {
  const examples = DARIJA_WRITER.match(/"[^"]{40,}"/g).map((l) => l.slice(1, -1));
  assert.equal(examples.length, 4);
  for (const [i, l] of examples.entries()) {
    const seconds = i ? 10 : 6;
    assert.deepEqual(checkDarija(l), [], l);
    assert.equal(unmarked(spell(l)), l);
    assert.equal(core.madeUp(l), null, l);
    assert.equal(core.riskyWords(l), null, l);
    const n = core.wordCount(l);
    assert.ok(n >= core.spokenMin(seconds) && n <= core.spokenLimit(seconds), `${n}: ${l}`);
  }
});

test('cure claims are refused in Darija, look-alikes are not', () => {
  for (const w of ['كيداوي', 'كتداوي', 'كتداويها', 'كتعالج', 'كتشفي', 'كيبري', 'وكيداوي']) assert.ok(core.riskyWords(`هاد الكريم ${w} الحبوب`), w);
  for (const w of ['تبريد', 'كيبرد', 'كيبرق', 'كيرطب', 'كيهدن', 'كينقص']) assert.equal(core.riskyWords(`هاد الكريم ${w} مزيان`), null, w);
});

test('words are counted the same with or without spaces after the marks', async () => {
  await fc.assert(fc.property(fc.array(real, { minLength: 1, maxLength: 30 }), fc.constantFrom('،', ',', '؟', '!', '…', '.'), fc.constantFrom('', ' ', ' - '), (w, mark, gap) => {
    assert.equal(core.wordCount(w.join(mark + gap)), w.length);
  }), runs);
  assert.equal(core.wordCount("It's 3.5 cm, well-made"), 4);
  // The form counts for itself: it must agree with the server.
  const inForm = new Function('s', `return (${/const words = (.+);/.exec(readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'))[1]})(s)`);
  await fc.assert(fc.property(messy, (l) => assert.equal(inForm(l), core.wordCount(l))), runs);
});
