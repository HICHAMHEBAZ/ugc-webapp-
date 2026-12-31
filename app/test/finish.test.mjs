import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, captionsFrom, rtl, canExport } from '../public/finish.js';

const darija = 'واش وجهك كيبان طافي فالصباح؟ شوفي هاد السيروم، فيه الفيتامين سي، كينور البشرة وكيخلي التجاعيد الصغار يبانو قل، راه خفيف بزاف، عرفتي شنو، غير ديريه على وجه نقي وناشف، قبل الكريم، وخرجي مرتاحة';
const french = 'Le matin, votre peau a l\'air fatiguée ? Ce sérum à la vitamine C est très léger. Mettez-le avant la crème !';
const allWords = (captions) => captions.flatMap((c) => c.words);

test('the module loads without a page and says it cannot export there', () => {
  assert.deepEqual(Object.keys(LOOKS), ['bold', 'clean', 'box']);
  assert.equal(canExport().ok, false);
});

test('rtl goes by the first letter', () => {
  assert.equal(rtl('واش sérum'), true);
  assert.equal(rtl('249 درهم'), true);
  assert.equal(rtl('249 DH'), false);
  assert.equal(rtl('sérum ديال الوجه'), false);
  assert.equal(rtl('... 12'), false);
  assert.equal(rtl(''), false);
  assert.equal(rtl(undefined), false);
});

test('every word is kept, spelled as written, in chunks of at most 4', () => {
  for (const line of [darija, french]) {
    const captions = captionsFrom(line, 10);
    assert.equal(allWords(captions).map((w) => w.text).join(' ').replaceAll('\u00a0', ' '), line);
    for (const c of captions) {
      assert.ok(c.words.length <= 4, c.words.map((w) => w.text).join(' '));
      assert.ok(c.words.map((w) => w.text).join(' ').length <= 26);
      assert.equal(c.from, c.words[0].from);
      assert.equal(c.to, c.words.at(-1).to);
    }
    assert.ok(captions.filter((c) => c.words.length === 1).length <= 1);
  }
});

test('a mark typed with a space before it stays on its word', () => {
  const words = allWords(captionsFrom('Fatiguée ? Oui !', 4)).map((w) => w.text);
  assert.deepEqual(words, ['Fatiguée\u00a0?', 'Oui\u00a0!']);
});

test('chunks break at punctuation', () => {
  const first = captionsFrom(darija, 10)[0].words.map((w) => w.text);
  assert.ok(!first.slice(0, -1).some((w) => w.endsWith('؟')));
  const texts = captionsFrom('Bonjour à tous. Voici le sérum.', 5).map((c) => c.words.map((w) => w.text).join(' '));
  assert.deepEqual(texts, ['Bonjour à tous.', 'Voici le sérum.']);
});

test('times run forward inside the video, leaving the quiet ends', () => {
  const words = allWords(captionsFrom(darija, 10, { silence: 0.5 }));
  assert.equal(words[0].from, 0.5);
  assert.equal(words.at(-1).to, 9.5);
  words.forEach((w, i) => {
    assert.ok(w.to > w.from);
    if (i) assert.ok(w.from >= words[i - 1].to - 0.002);
  });
  const long = words.find((w) => w.text === 'التجاعيد');
  const short = words.find((w) => w.text === 'سي،');
  assert.ok(long.to - long.from > short.to - short.from);
});

test('no word is timed inside a pause that was heard', () => {
  const speech = [{ from: 1, to: 4 }, { from: 6, to: 9 }];
  const words = allWords(captionsFrom(darija, 10, { speech }));
  assert.equal(words[0].from, 1);
  assert.equal(words.at(-1).to, 9);
  for (const w of words) for (const t of [w.from, w.to]) assert.ok(t <= 4.001 || t >= 5.999, `${w.text} ${t}`);
});

test('a chunk ends where a nearby pause was heard', () => {
  const captions = captionsFrom('Bonjour à tous. Voici le sérum.', 7, { speech: [{ from: 0.5, to: 3 }, { from: 4, to: 6 }] });
  assert.equal(captions[0].to, 3);
  assert.equal(captions[1].from, 4);
});

test('nothing to say gives no captions', () => {
  assert.deepEqual(captionsFrom('', 10), []);
  assert.deepEqual(captionsFrom('   ', 10), []);
  assert.deepEqual(captionsFrom('salut', 0), []);
  assert.equal(captionsFrom('salut', 3, { speech: [] }).length, 1);
});
