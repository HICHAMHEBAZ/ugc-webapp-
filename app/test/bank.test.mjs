import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BANK, candidatesFor } from '../lib/bank.mjs';
import { TYPES } from '../lib/types.mjs';
import { riskyWords } from '../lib/core.mjs';

const words = (x) => [x.title, x.when, x.idea, x.camera, x.light, x.sound, ...x.beats, ...x.do, ...x.dont];

test('the bank is large, ids are unique and every type is covered', async () => {
  assert.ok(BANK.length >= 100);
  assert.equal(new Set(BANK.map((x) => x.id)).size, BANK.length);
  for (const x of BANK) assert.ok(x.types.length && x.types.every((t) => Object.hasOwn(TYPES, t)), x.id);
  for (const t of Object.keys(TYPES)) assert.ok(candidatesFor(t).length >= 8, t);
});

test('entries keep their limits', async () => {
  for (const x of BANK) {
    assert.match(x.id, /^[a-z]+(-[a-z]+)+$/);
    assert.ok(x.beats.length >= 2 && x.beats.length <= 3, x.id);
    for (const list of [x.do, x.dont]) assert.ok(list.length <= 3 && list.every((s) => s.length <= 160), x.id);
    for (const s of [...words(x), x.source]) assert.ok(s.trim(), x.id);
  }
});

test('no entry carries a banned word, a timestamp, a name or a brand', async () => {
  const banned = /\b(cinematic|stunning|beautiful|bokeh|8k|child|children|kids?|teen\w*|teeth|grin|grimace|gold(en)?|gemstones?|diamonds?|pearls?|enamel(led)?|filigree|crystals?|rub(y|ies)|emeralds?|sapphires?)\b/i;
  const brands = /\b(iphone|samsung|apple|nike|adidas|gucci|zara|shein|amazon|tiktok|instagram)\b/i;
  for (const x of BANK) {
    for (const s of words(x)) {
      assert.equal(riskyWords(s), null, `${x.id}: ${s}`);
      assert.doesNotMatch(s, banned, x.id);
      assert.doesNotMatch(s, brands, x.id);
      assert.doesNotMatch(s, /\d\s*s\s*(-|–|to)\s*\d|@|https?:|\.\./, x.id);
      // A capital in the middle of a sentence would be somebody's or something's name.
      assert.doesNotMatch(s, /[a-z,;] [A-Z][a-z]+/, `${x.id}: ${s}`);
    }
  }
});
