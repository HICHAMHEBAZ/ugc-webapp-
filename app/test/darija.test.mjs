import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FORMAL, checkDarija, isDarija } from '../lib/darija.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const good = 'شوف هاد الحاجة مزيانة.';
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;

test('every formal word is caught, alone, joined to و or ف, and with vowel marks', () => {
  fc.assert(fc.property(fc.constantFrom(...Object.keys(FORMAL)), fc.constantFrom('', 'و', 'ف'), fc.boolean(), (w, joined, marked) => {
    if (joined + w === 'فلم') return;
    const word = joined + (marked ? `${w[0]}\u064E${w.slice(1)}` : w);
    assert.ok(checkDarija(`شوف ${word} دابا`).some((p) => p.includes('formal')), word);
  }), { numRuns: 500 });
});

test('digits and foreign letters are refused, the shop\'s own brand is not', () => {
  fc.assert(fc.property(fc.nat(), (n) => assert.ok(checkDarija(`${good} ${n}`).some((p) => p.includes('number')))));
  fc.assert(fc.property(fc.stringMatching(/^[B-HJ-Z][a-z]{3,8}$/), (name) => {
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
  const job = studio.create({ type: 'talking_creator', description: 'A blue mug', photos: { product: [png] }, product: { name: 'mug', language: 'Moroccan Darija' }, ...over });
  await studio.run(job.id);
  return { script: job.script, seen };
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
  assert.equal(seen.length, 3);
  assert.ok(script.violations.some((p) => p.includes('formal')));
});

test('the sentence the shop typed is left as written', async () => {
  const { script } = await scriptWith(['هذا'], { say: 'هذا هو المنتج' });
  assert.ok(!script.violations.some((p) => p.includes('Spoken line')));
  assert.ok(script.prompt.includes('هذا هو المنتج'));
});
