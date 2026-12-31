import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newPerson } from '../lib/persona.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

test('every person is an adult on a three-panel sheet, and the shop\'s words decide who', async () => {
  await fc.assert(fc.property(fc.constantFrom('person', 'hands'), fc.string({ maxLength: 40 }), (who, product) => {
    const p = newPerson({ who, product });
    const years = Number(/aged (\d+)/.exec(p.description)[1]);
    assert.ok(years >= 20 && years <= 45);
    assert.match(p.prompt, /three (equal )?panels/);
    assert.ok(p.prompt.includes(p.description));
    assert.doesNotMatch(p.prompt, /undefined/);
  }));
  for (const note of ['a man, forties', 'un homme', 'راجل']) assert.match(newPerson({ note }).description, /adult man/);
  for (const note of ['a woman', 'une femme', 'مرا']) assert.match(newPerson({ note, product: 'beard oil' }).description, /adult woman/);
  assert.match(newPerson({ product: 'silver earrings' }).description, /adult woman/);
});

test('people differ from one job to the next', () => {
  assert.ok(new Set(Array.from({ length: 50 }, () => newPerson().description)).size > 45);
});

test('the studio draws a new person for each job, and again on redraw', async () => {
  const prompts = [];
  const media = { ...demoMedia, async sheet(input) { prompts.push(input); return demoMedia.sheet(input); } };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'who-')), agents: demoAgents, media, persona: newPerson });
  const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
  const job = studio.create({ type: 'talking_creator', description: 'A blue mug', product: { name: 'mug' }, photos: { product: [png] } });
  await studio.makeSheet(job.id, 'character').done;
  const first = job.sheets.character.prompt;
  await studio.makeSheet(job.id, 'character').done;
  assert.notEqual(job.sheets.character.prompt, first);
  assert.equal(job.sheets.character.status, 'ready');
  assert.deepEqual(prompts.map((p) => p.refs.length), [0, 0]);
});

test('the sheet shows the front from the collar down, the back, and one large face; everyone is Mediterranean North African', () => {
  for (const note of ['', 'a woman, forties', 'un homme']) {
    const { prompt } = newPerson({ note });
    assert.match(prompt, /Mediterranean North African adult/);
    assert.match(prompt, /from the collar down to the shoes.*full-body back view.*close-up from the shoulders up/);
  }
  assert.match(newPerson({ who: 'hands' }).prompt, /Mediterranean North African adult/);
});
