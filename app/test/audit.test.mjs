// One property or case for each fault the audit found.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refuseNote } from '../lib/persona.mjs';
import { parseCap, assemblePrompt, MAX_PROMPT, riskyWords } from '../lib/core.mjs';
import { isDarija, checkDarija } from '../lib/darija.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createCloud } from '../lib/cloud.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const mug = { type: 'talking_creator', description: 'A blue mug', product: { name: 'mug' }, photos: { product: [png] } };
const fresh = () => mkdtempSync(join(tmpdir(), 'audit-'));
const studioIn = (extra = {}, dir = fresh()) => createStudio({ dir, agents: demoAgents, media: demoMedia, ...extra });
const slow = (ms) => new Promise((r) => setTimeout(r, ms));

test('a child is refused in any of the three boxes, whatever the wording', async () => {
  const child = ['a little girl', 'a young boy', 'toddlers', 'ten years old', 'a seven-year-old', 'une petite fille', 'une fille de dix ans', 'بنت صغيرة', 'عمرها ١٢ سنة', 'دراري كيلعبو', 'a child plays with it', 'babies', 'a teenage model'];
  await fc.assert(fc.property(fc.constantFrom(...child), fc.constantFrom('character', 'environment', 'direction'), (words, box) => {
    const input = box === 'direction' ? { ...mug, direction: words } : { ...mug, notes: { [box]: words } };
    assert.throws(() => studioIn().create(input), { status: 400 }, `${box}: ${words}`);
  }), { numRuns: 100 });
  for (const adult of ['woman with 5 years of experience', '45 year old, mother of a child', 'a gift for kids', 'un cadeau pour les enfants', 'en boutique depuis dix ans', 'a young woman', 'petite femme', 'هدية للأطفال'])
    assert.equal(refuseNote(adult), '', adult);
});

test('the spending cap is a plain amount or the app does not start', async () => {
  await fc.assert(fc.property(fc.string(), (s) => {
    let cap;
    try { cap = parseCap(s); } catch { return; }
    assert.ok(Number.isFinite(cap) && cap >= 0);
  }));
  assert.equal(parseCap(undefined), 5);
  assert.equal(parseCap('0'), 0);
  for (const bad of ['5 USD', 'Infinity', '-1']) assert.throws(() => parseCap(bad), /MAX_SPEND_USD/);
});

test('however long the writer\'s fields are, the prompt fits and keeps its last rule', async () => {
  const job = { type: 'jewelry', seconds: 8, aspect: '9:16', product: { name: 'ring' }, photos: { product: ['a.jpg'] }, sheets: {} };
  await fc.assert(fc.property(fc.integer({ min: 0, max: 3000 }), fc.integer({ min: 2, max: 3 }), (n, beats) => {
    const long = 'the ring turns 2 cm. '.repeat(n / 20);
    const plan = Object.fromEntries(['scene', 'layout', 'camera', 'behaviour', 'expression', 'movement'].map((k) => [k, long]));
    const prompt = assemblePrompt({ job, plan: { ...plan, beats: Array(beats).fill(long), sound: long } });
    assert.ok(prompt.length <= MAX_PROMPT);
    assert.ok(prompt.endsWith('no watermark.'));
  }));
});

test('no script is made and paid for with a picture that has since changed', async () => {
  const studio = studioIn({ agents: { ...demoAgents, async write(i) { await slow(20); return demoAgents.write(i); } } });
  const job = studio.create(mug);
  await studio.run(job.id);
  const writing = studio.writeScript(job.id);
  assert.throws(() => studio.makeSheet(job.id, 'character'), { status: 409 });
  await writing.done;
  const drawing = studio.makeSheet(job.id, 'character');
  assert.throws(() => studio.generate(job.id, writing.job.script.key), { status: 409 });
  await drawing.done;
});

test('a damaged job file does not stop the others', async () => {
  await fc.assert(fc.asyncProperty(fc.string({ maxLength: 30 }), async (junk) => {
    const dir = fresh();
    const a = studioIn({}, dir).create(mug);
    const b = studioIn({}, dir).create(mug);
    writeFileSync(join(dir, 'jobs', a.id, 'job.json'), `{${junk}`);
    assert.equal(studioIn({}, dir).get(b.id).id, b.id);
  }), { numRuns: 10 });
});

test('two copies of the app cannot both write the spending record', async () => {
  const docs = new Map();
  let clock = 0;
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    if (u.host.startsWith('identity')) return json({ idToken: 't', expiresIn: '3600' });
    if (init.method !== 'PATCH') return json({ documents: [...docs.values()] });
    const id = u.pathname.split('/').pop(), now = docs.get(id);
    const since = u.searchParams.get('currentDocument.updateTime');
    if ((since && now?.updateTime !== since) || (u.searchParams.get('currentDocument.exists') === 'false' && now)) return json({ error: 'precondition' }, 400);
    const doc = { ...JSON.parse(init.body), updateTime: String(++clock) };
    docs.set(id, doc);
    return json(doc);
  };
  const make = (dir) => createCloud({ apiKey: 'k', projectId: 'p', email: 'e', password: 'x', dir, fetchFn });
  const one = fresh(), two = fresh();
  writeFileSync(join(one, 'spend.json'), '[]');
  await make(one).sync();
  const a = make(one), b = make(two);
  await a.restore(); await b.restore();
  writeFileSync(join(one, 'spend.json'), '[1]');
  writeFileSync(join(two, 'spend.json'), '[2]');
  await a.sync();
  await assert.rejects(b.sync(), /precondition/);

  // A record that cannot be read back whole must not turn into "nothing spent".
  const doc = [...docs.values()][0];
  doc.fields.v.stringValue = 'wrong';
  await assert.rejects(make(fresh()).restore(), /spending record/);
});

test('Darija: everyday words pass, the short names count, and saving again does not clear a flag', async () => {
  for (const ok of ['إن شاء الله', 'فلان جا', 'فلم زوين']) assert.deepEqual(checkDarija(ok), [], ok);
  for (const l of ['Darja', 'Derja', 'Moroccan', 'المغربية']) assert.ok(isDarija(l), l);
  const studio = studioIn({ agents: { ...demoAgents, async write(i) { return { ...(await demoAgents.write(i)), spoken_line: 'هذا زوين' }; } } });
  const job = studio.create({ ...mug, product: { name: 'mug', language: 'Darija' } });
  await studio.run(job.id);
  await studio.writeScript(job.id, job.script.prompt).done;
  assert.ok(job.script.violations.some((v) => v.includes('formal')));
  assert.ok(riskyWords('It is 100 percent natural'));
  assert.ok(riskyWords('removes wrinkles'));
});
