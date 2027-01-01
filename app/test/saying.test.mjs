// Words kept in their own language, and letters the voice got wrong in real videos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spell, checkDarija, sayingLine, DARIJA_WRITER } from '../lib/darija.mjs';
import { frenchFor, NEWS } from '../lib/loanwords.mjs';
import { riskyWords, madeUp, wordCount, assemblePrompt, lint, spokenIn } from '../lib/core.mjs';

test('a French word stays French, in one spelling, however it was written', () => {
  for (const w of ['vanille', 'la vanille', 'Vanilla', 'الفانيليا', 'لافاني']) assert.match(spell(`هاد البنة ديال ${w} زوينة`), /ديال (ال)?ڤانيي زوينة/, w);
  assert.equal(spell('بالفانيليا والمانجو'), 'بالڤانيي والمانگ');
  assert.deepEqual(checkDarija(spell('شوف هاد البرفان ديال la vanille')), []);
});

test('a brand is never cut up or translated', () => {
  assert.equal(spell('هاد Crème de la Mer'), 'هاد Crème de la Mer');
  assert.equal(spell('هاد Vanille Noire', 'Vanille Noire'), 'هاد Vanille Noire');
});

test('news names are sent back with the word Moroccans say, also behind a prefix', () => {
  for (const [w, use] of Object.entries(NEWS)) for (const p of ['', 'ال', 'وال', 'بال', 'لل']) assert.ok(checkDarija(`شوف ${p}${w}`).some((x) => x.includes(use)), p + w);
});

test('the writer is told which words of this product stay French', () => {
  assert.deepEqual(frenchFor('Whey protein with strawberries and vanilla').map((w) => w.fr), ['vanille', 'fraise', 'protéine']);
  assert.deepEqual(frenchFor('Silver necklace, bottle with cap'), []);
  assert.match(DARIJA_WRITER, /vanille is الڤانيي/);
});

test('doubled letters are marked where they are always said, and nowhere else', () => {
  assert.equal(spell('ملي كيهدن الحمورية وكيرطب البشرة قدامك'), 'ملّي كيهدّن الحمورية وكيرطّب البشرة قدّامك');
  assert.equal(spell('فيه تلاتين ملي'), 'فيه تلاتين ميلي');
  for (const l of ['الشمس والخليج والخليط', 'محل حلو', 'الأقدام', 'شعر رطب', 'العمر ديالو']) assert.equal(spell(l), l);
});

test('the mark hides no forbidden word and adds none to the count', () => {
  assert.ok(riskyWords('هاد الكريم كيداوّي الحبوب'));
  assert.ok(madeUp('جرّبت هاد الكريم'));
  const l = 'ملي كيهدن الحمورية'; assert.equal(wordCount(spell(l)), wordCount(l));
});

test('the prompt tells the voice how to say the line, outside the quoted words, in Darija only', () => {
  const line = spell('ملي كتخرج فالعشية، ديرو هاد البرفان ديال vanille قدامك.');
  const said = sayingLine(line);
  assert.match(said, /ڤانيي is vanille, بارفان is parfum/);
  assert.match(said, /ع in فالعشية is a real voiced/);
  assert.match(said, /ق in قدّامك is a deep q/);
  assert.doesNotMatch(said, /"/);
  const job = (language) => ({ id: 'a', type: 'jewelry', seconds: 6, aspect: '9:16', camera: 'tripod', photos: { product: ['p.jpg'], character: [], environment: [] }, sheets: { character: { status: 'ready', file: 'c.jpg', prompt: 'a woman' }, environment: { status: 'ready', file: 'e.jpg', prompt: 'a room' } }, product: { name: 'x', description: 'x', language }, notes: {} });
  const plan = { scene: 'a room', beats: ['She holds it.', 'She smiles.'], spoken_line: line, sound: 'a tap' };
  const prompt = assemblePrompt({ job: job('Moroccan Darija'), plan });
  assert.match(prompt, /SAYING: /);
  assert.equal(spokenIn(prompt), line);
  assert.doesNotMatch(lint(job('Moroccan Darija'), prompt).join(' '), /punctuation|repeated|no words/);
  assert.doesNotMatch(assemblePrompt({ job: job('French'), plan }), /SAYING:/);
});
