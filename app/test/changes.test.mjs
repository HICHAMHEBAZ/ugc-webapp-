// What the shop changes after the first script: another idea, corrected facts, a note. Each is text only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createApp } from '../server.mjs';
import { createAccess } from '../lib/access.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const photo = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const temp = () => mkdtempSync(join(tmpdir(), 'changes-'));
const LINES = ['My tea stays warm in this cup all morning long, I swear, every day', 'This cup keeps the tea warm while I work all day, look at it', 'You see this cup right here, my bread and tea every single morning'];
const IDEAS = ['A cup beside the tea', 'A cup on the desk', 'A cup by the bread'].map((idea, i) => ({ idea, line: LINES[i], tone: ['excited', 'teasing', 'confiding'][i], preset: 'x' }));

function rig({ down = () => false, jev } = {}) {
  const seen = { writer: [], lines: 0 };
  const agents = {
    ...demoAgents,
    direct: async () => ({ photo_shows_product: true, insight: 'n', options: structuredClone(IDEAS), unresolved: ['Colour not said.'] }),
    lines: async () => { seen.lines++; return { options: LINES.map((line) => ({ line, how: 'lively' })) }; },
    write: async (a) => { seen.writer.push(structuredClone({ problems: a.problems, previous: a.previous, product: a.job.product, idea: a.job.direct.idea })); if (down()) throw new Error('down'); return demoAgents.write(a); },
  };
  const studio = createStudio({ dir: temp(), agents, media: demoMedia, pollMs: 1, ...(jev ? { jev } : {}) });
  return { studio, seen };
}
const make = async (r, o = {}) => {
  const job = r.studio.create({ type: 'talking_creator', seconds: 5, description: 'A clay cup', product: { name: 'clay cup' }, photos: { product: [photo] }, ...o });
  await r.studio.run(job.id);
  assert.equal(job.script.status, 'ready', job.script.error);
  return job;
};
const choices = (job) => structuredClone({ direct: job.direct, lines: job.lines, product: job.product, confirmed: job.confirmed, filming: job.filming });
const money = (r) => r.studio.money().spent;

test('another idea brings its own words and tone, asks for no new lines, and draws nothing', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 2 }), async (i) => {
    const r = rig(), job = await make(r), files = JSON.stringify(job.sheets), asked = r.seen.lines, before = money(r);
    await r.studio.useIdea(job.id, i).done;
    const { idea, tone, ideaBy } = job.direct;
    assert.deepEqual({ idea, tone, ideaBy }, { idea: IDEAS[i].idea, tone: IDEAS[i].tone, ideaBy: 'you' });
    assert.ok(core.spokenIn(job.script.prompt).includes(LINES[i]), 'the words of that idea are said');
    assert.equal(r.seen.writer.at(-1).idea, IDEAS[i].idea);
    assert.equal(r.seen.lines, asked);
    assert.equal(JSON.stringify(job.sheets), files);
    assert.equal(money(r), before);
  }), { numRuns: 6 });
});

test('an idea that does not exist is refused and changes nothing', async () => {
  const r = rig(), job = await make(r), before = JSON.stringify(job);
  await fc.assert(fc.property(fc.oneof(fc.integer({ min: 3 }), fc.integer({ max: -1 }), fc.constantFrom('0', null, undefined, 'length', {}, 0.5)), (i) => {
    assert.throws(() => r.studio.useIdea(job.id, i), { status: 400 });
    assert.equal(JSON.stringify(job), before);
  }));
});

test('when no new script comes, every choice stays as it was', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('useIdea', 'setFacts', 'restyle', 'rewrite'), async (action) => {
    let down = false;
    const r = rig({ down: () => down }), job = await make(r), before = choices(job), { prompt, key } = job.script;
    down = true;
    await r.studio[action](job.id, { useIdea: 1, setFacts: { name: 'bowl', price: '90 MAD' }, rewrite: 'Slower, please' }[action]).done;
    assert.deepEqual(choices(job), before);
    assert.deepEqual([job.script.prompt, job.script.key, job.script.status], [prompt, key, 'ready']);
    assert.match(job.script.error, /down/);
  }), { numRuns: 12 });
});

test('corrected facts reach the writer, and the gaps they fill are no longer listed', async () => {
  const word = fc.constantFrom('90 MAD', '', '120 dirhams'), size = fc.constantFrom('', '9 cm tall');
  await fc.assert(fc.asyncProperty(word, size, fc.constantFrom('French', 'English'), async (price, dims, language) => {
    const r = rig(), job = await make(r);
    await r.studio.setFacts(job.id, { name: ' tea cup ', fact: 'Made by hand', size: dims, price, language, care: true, evil: 1 }).done;
    const { name, fact, size: s, price: p, language: l, care, evil } = r.seen.writer.at(-1).product;
    assert.deepEqual([name, fact, s, p, l], ['tea cup', 'Made by hand', dims, price, language]);
    assert.ok(!care && evil === undefined, 'only the five facts can be set');
    const gaps = job.direct.unresolved;
    assert.equal(gaps.some((g) => g.startsWith('No price')), !price);
    assert.equal(gaps.some((g) => g.startsWith('No size')), !dims);
    assert.ok(gaps.includes('Colour not said.'));
    assert.equal(new Set(gaps).size, gaps.length);
  }), { numRuns: 12 });
});

test('a product cannot lose its name or its language', async () => {
  const r = rig(), job = await make(r), before = JSON.stringify(job);
  for (const bad of [{ name: '  ' }, { language: '' }]) assert.throws(() => r.studio.setFacts(job.id, bad), { status: 400 });
  assert.equal(JSON.stringify(job), before);
});

test('the claim check knows a fact that the shop confirmed', async () => {
  const facts = [];
  const jev = { guard: async (f) => { facts.push(f); return []; }, pickPattern: async (_, l) => l[0].id };
  const r = rig({ jev }), job = await make(r);
  assert.ok(!facts.at(-1).includes('Fired twice'));
  await r.studio.setFacts(job.id, { fact: 'Fired twice' }).done;
  assert.match(facts.at(-1), /Fired twice/);
});

test('a change after a finished video keeps the video, its takes and one approval per payment', async () => {
  await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('useIdea', 'setFacts', 'rewrite', 'restyle'), { minLength: 1, maxLength: 4 }), async (actions) => {
    const r = rig(), job = await make(r), used = job.script.key;
    await r.studio.generate(job.id, used).done;
    assert.equal(job.video.status, 'done');
    const { file } = job.video, { take } = job;
    for (const [i, a] of actions.entries()) await r.studio[a](job.id, { useIdea: i % 3, setFacts: { price: `${i} MAD` }, rewrite: 'Closer' }[a]).done;
    assert.deepEqual([job.video.file, job.take, job.video.status], [file, take, 'done']);
    assert.notEqual(job.script.key, used);
    assert.throws(() => r.studio.generate(job.id, used), { status: 409 });
    await r.studio.generate(job.id, job.script.key).done;
    assert.deepEqual(job.takes.map((t) => t.file), [file]);
  }), { numRuns: 8 });
});

test('a note reaches the writer with the draft it is about, and stays through its retries', async () => {
  const r = rig(), job = await make(r), { plan } = job.script;
  assert.ok(plan?.beats?.length, 'the plan is kept with the script');
  await r.studio.rewrite(job.id, 'Hold it closer to the lens').done;
  const { problems, previous } = r.seen.writer.at(-1);
  assert.match(problems[0], /Hold it closer to the lens/);
  assert.deepEqual(previous, plan);
  // After a hand edit the plan no longer matches the script, so the edited text is the draft.
  const edited = job.script.prompt.replace('phone microphone', 'phone microphone, close');
  await r.studio.writeScript(job.id, edited).done;
  assert.equal(job.script.plan, undefined);
  await r.studio.rewrite(job.id, 'Slower').done;
  assert.deepEqual(r.seen.writer.at(-1).previous, { script: edited });
  for (const bad of ['', '   ', undefined, 'add a little girl next to her']) assert.throws(() => r.studio.rewrite(job.id, bad), { status: 400 });
});

test('nothing can be changed while a script is written', async () => {
  const r = rig(), job = await make(r), first = r.studio.writeScript(job.id), before = choices(job);
  for (const [a, x] of [['useIdea', 1], ['setFacts', { name: 'bowl' }], ['rewrite', 'Closer'], ['restyle']]) assert.throws(() => r.studio[a](job.id, x), { status: 409 }, a);
  assert.deepEqual(choices(job), before);
  await first.done;
});

test('the page can ask for each change, and a code pays each with one of its tries', async () => {
  const r = rig(), file = join(temp(), 'keys.json');
  writeFileSync(file, JSON.stringify([{ name: 'C', hash: '0'.repeat(64), videos: 1, used: 0 }]));
  const app = createApp({ studio: r.studio, demo: 'all', access: { ...createAccess({ file }), who: () => 'C' } });
  await new Promise((ok) => app.listen(0, '127.0.0.1', ok));
  try {
    const base = `http://127.0.0.1:${app.address().port}`;
    const config = await (await fetch(`${base}/api/config`)).json();
    // The page and the server count the same words.
    assert.deepEqual(config.lengths.map((l) => [l.seconds, l.least, l.most, l.shots]), [6, 10, 20].map((s) => [s, core.spokenMin(s), core.spokenLimit(s), core.shotCount(s)]));
    for (const l of config.lengths) assert.equal(config.prices.video[l.seconds], core.videoPrice(l.seconds));
    assert.deepEqual([core.spokenMin(10), core.spokenLimit(10)], [30, 33]);
    const job = r.studio.create({ type: 'talking_creator', seconds: 5, description: 'A clay cup', product: { name: 'clay cup' }, photos: { product: [photo] } }, 'C');
    await r.studio.run(job.id);
    const post = async (action, body) => {
      const res = await fetch(`${base}/api/jobs/${job.id}/${action}`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      while (job.script.status === 'working') await new Promise((ok) => setTimeout(ok, 1));
      return res.status;
    };
    assert.equal(await post('idea', { index: 2 }), 202);
    assert.equal(job.direct.idea, IDEAS[2].idea);
    assert.equal(await post('facts', { price: '90 MAD' }), 202);
    assert.equal(job.product.price, '90 MAD');
    assert.equal(await post('script', { note: 'Closer' }), 202);
    assert.match(r.seen.writer.at(-1).problems[0], /Closer/);
    assert.equal(await post('script', { note: '' }), 400);
    let last = 202;
    for (let i = 0; i < 25 && last === 202; i++) last = await post(['idea', 'facts', 'script'][i % 3], { index: i % 3, price: `${i}`, ...(i % 3 === 2 ? { note: 'Again' } : {}) });
    assert.equal(last, 403);
    assert.ok(r.studio.used('C').writes <= 20);
  } finally { app.closeAllConnections(); app.close(); }
});
