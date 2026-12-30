import { fit } from '../lib/core.mjs';
import { YELLI } from '../presets/yelli-girl.mjs';
import { CHARTERS, compile, narrow, MAX_ADDED } from '../lib/charters.mjs';
import { runDag } from '../lib/orchestrator.mjs';
import { lintSheet, cleanSheet, productWords } from '../lib/core.mjs';
import { demoMedia } from '../lib/media.mjs';
import { lint, approvalKey, references } from '../lib/core.mjs';
import { merge, SEED, MAX_LESSONS, MAX_LESSON } from '../lib/lessons.mjs';
import { assemblePrompt } from '../lib/core.mjs';
// Invariants that protect money, the key, the files and the prompt. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { TYPES } from '../lib/types.mjs';
import { openrouter } from '../lib/media.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';
import { createApp } from '../server.mjs';

// ---------- the video state machine, checked over every reachable state ----------
test('every path: only a user submit starts a paid call, and "unknown" is never resent by itself', async () => {
  const seen = new Set(['idle']);
  const queue = ['idle'];
  while (queue.length) {
    const state = queue.shift();
    for (const event of core.VIDEO_EVENTS) {
      const to = core.next(state, event);
      if (!to) continue;
      if (to === 'submitting') assert.equal(event, 'submit', `${state} --${event}--> submitting`);
      if (state === 'submitting' || state === 'rendering') assert.notEqual(event, 'submit', 'second submit while in flight');
      if (state === 'unknown') assert.ok(['acknowledge', 'resume'].includes(event), 'unknown left without a person');
      if (!seen.has(to)) { seen.add(to); queue.push(to); }
    }
  }
  assert.deepEqual([...seen].sort(), [...core.VIDEO_STATES].sort(), 'a state cannot be reached');
  assert.equal(core.next('unknown', 'submit'), null);
});

// ---------- money ----------
test('the ledger never passes the cap, whatever the order of reserves and releases', async () => {
  const op = fc.oneof(
    fc.record({ kind: fc.constant('reserve'), usd: fc.integer({ min: 0, max: 3000 }).map((c) => c / 1000) }),
    fc.record({ kind: fc.constant('release'), at: fc.nat(30) }),
  );
  await fc.assert(fc.property(fc.array(op, { maxLength: 60 }), fc.integer({ min: 0, max: 10 }), (ops, cap) => {
    let ledger = [];
    for (const [i, o] of ops.entries()) {
      if (o.kind === 'reserve') { try { ledger = core.reserve(ledger, `e${i}`, o.usd, cap); } catch (e) { assert.equal(e.status, 402); } }
      else if (ledger.length) ledger = core.settle(ledger, ledger[o.at % ledger.length].id, 'released');
      assert.ok(core.spent(ledger) <= cap);
    }
  }));
});

test('a video is always 4 to 10 seconds and at most $0.80', async () => {
  await fc.assert(fc.property(fc.anything(), (x) => {
    let s;
    try { s = core.clampSeconds(x); } catch { return; } // objects that cannot become a number
    assert.ok(Number.isInteger(s) && s >= 4 && s <= 10);
    assert.ok(core.videoPrice(s) <= 0.8);
  }));
});

// ---------- prompt ----------
const words = fc.string({ maxLength: 900 });
test('the prompt numbers every reference in send order, covers the whole clip and stays short', async () => {
  await fc.assert(fc.property(
    fc.constantFrom(...Object.keys(TYPES)), fc.integer({ min: 4, max: 10 }), fc.integer({ min: 1, max: 4 }),
    fc.record({ scene: words, camera: words, beats: fc.array(words, { minLength: 2, maxLength: 3 }), spoken_line: words, sound: words }),
    words, (type, seconds, n, plan, name) => {
      const job = {
        type, seconds, product: { name, size: '', language: 'English' },
        photos: { product: Array.from({ length: n }, (_, i) => `product-${i}.jpg`) },
        sheets: { ...(TYPES[type].who === 'none' ? {} : { character: { file: 'c.png' } }), environment: { file: 'e.png' } },
      };
      const refs = core.references(job);
      assert.equal(refs.filter((r) => r.role === 'product').length, n, 'product photos are always sent');
      assert.equal(refs.at(-1).role, 'environment');
      const map = core.referenceMap(refs);
      assert.deepEqual(map.match(/@Image\d+/g), refs.map((_, i) => `@Image${i + 1}`));
      const prompt = core.assemblePrompt({ job, plan });
      assert.ok(prompt.length <= core.MAX_PROMPT);
      assert.ok(prompt.includes('PRODUCT (highest priority)'));
      assert.ok(prompt.includes('No subtitles'), 'the last rule was cut off');
      const times = core.beatTimes(plan.beats.length, seconds);
      assert.equal(times[0][0], 0);
      assert.equal(times.at(-1)[1], seconds);
      times.slice(1).forEach((t, i) => assert.equal(t[0], times[i][1]));
      if (!TYPES[type].spoken) assert.ok(prompt.includes('Only the sounds below are heard.'));
    }));
});

test('any change to what was approved changes the approval key', async () => {
  const base = { prompt: 'p', seconds: 8, refs: [{ file: 'a.jpg' }] };
  await fc.assert(fc.property(fc.string(), fc.integer({ min: 4, max: 10 }), fc.string(), (prompt, seconds, file) => {
    const other = { prompt, seconds, refs: [{ file }] };
    assert.equal(core.approvalKey(base) === core.approvalKey(other), prompt === 'p' && seconds === 8 && file === 'a.jpg');
  }));
});

// ---------- the key and the files ----------
test('the API key never goes to a host other than openrouter.ai', async () => {
  const hosts = fc.oneof(fc.webUrl(), fc.constantFrom('https://openrouter.ai.evil.test/x', 'http://openrouter.ai/x', '//evil.test/x', 'https://openrouter.ai@evil.test/', '/api/v1/videos/a'));
  await fc.assert(fc.asyncProperty(hosts, async (url) => {
    const calls = [];
    const media = openrouter('SECRET', async (u, o) => { calls.push({ u, o }); return new Response('{}'); });
    await media.download(url).catch(() => {});
    await media.poll(url).catch(() => {});
    for (const { u, o } of calls) if (o.headers.Authorization) {
      const x = new URL(u);
      assert.equal(`${x.protocol}//${x.host}`, 'https://openrouter.ai');
    }
  }));
});

test('media paths cannot leave the job folder', async () => {
  await fc.assert(fc.property(fc.string(), fc.constantFrom('..', '%2e%2e', '\\..\\', '/', ''), (a, b) => {
    const m = core.MEDIA_PATH.exec(`/media/${a}${b}${a}`);
    if (m) assert.ok(!/[\\/]|\.\./.test(m[2]) && /^[a-f0-9]{12}$/.test(m[1]));
  }));
});

test('only real JPG, PNG or WebP bytes are accepted', async () => {
  await fc.assert(fc.property(fc.uint8Array({ maxLength: 40 }), (bytes) => {
    const buf = Buffer.from(bytes);
    const ext = core.imageExt(buf);
    if (ext === 'jpg') assert.equal(buf[0], 0xff);
    if (ext === 'png') assert.equal(buf.toString('latin1', 1, 4), 'PNG');
    if (ext === 'webp') assert.equal(buf.toString('latin1', 8, 12), 'WEBP');
  }));
});

// ---------- the orchestrator ----------
const jpg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const brief = { type: 'jewelry', seconds: 8, product: { name: 'ring' }, photos: { product: [jpg] } };
function setup({ submit, cap = 5 } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const sent = [];
  const media = {
    async sheet() { return { bytes: png, cost: 0.02 }; },
    async submit(x) { sent.push(x); return submit ? submit() : { remoteId: '1', pollingUrl: '/api/v1/videos/1' }; },
    async poll() { return { status: 'completed', unsigned_urls: ['u'], usage: { cost: 0.64 } }; },
    async download() { return Buffer.from('video'); },
  };
  const make = () => createStudio({ dir, agents: demoAgents, media, cap, pollMs: 1 });
  return { dir, sent, make, studio: make(), clean: () => rmSync(dir, { recursive: true, force: true }) };
}
async function ready(studio) {
  const job = studio.create(brief);
  await studio.makeSheet(job.id, 'character').done;
  await studio.makeSheet(job.id, 'environment').done;
  await studio.writeScript(job.id).done;
  return job;
}

test('clicking many times sends one video', async () => {
  const { studio, sent, clean } = setup();
  const job = await ready(studio);
  const runs = [];
  for (let i = 0; i < 20; i++) { try { runs.push(studio.generate(job.id, job.script.key).done); } catch (e) { assert.equal(e.status, 409); } }
  await Promise.all(runs);
  assert.equal(sent.length, 1);
  assert.equal(job.video.status, 'done');
  assert.equal(studio.money().spent, 0.68); // two sheets at 0.02 and the video at its billed 0.64
  clean();
});

test('no payment without the approval the user saw', async () => {
  const { studio, sent, clean } = setup();
  const job = await ready(studio);
  await fc.assert(fc.asyncProperty(fc.option(fc.string()), async (key) => {
    fc.pre(key !== job.script.key);
    assert.throws(() => studio.generate(job.id, key), { status: 409 });
  }));
  const old = job.script.key;
  await studio.writeScript(job.id, `${job.script.prompt} and a new line`).done;
  assert.throws(() => studio.generate(job.id, old), { status: 409 });
  assert.equal(sent.length, 0);
  clean();
});

test('a risky promise blocks payment', async () => {
  const { studio, clean } = setup();
  const job = await ready(studio);
  await studio.writeScript(job.id, 'This cream cures everything, guaranteed.').done;
  assert.ok(job.script.violations.length);
  assert.throws(() => studio.generate(job.id, job.script.key), { status: 409 });
  clean();
});

test('a lost answer is counted as spent and is not retried, even after a restart', async () => {
  const { studio, sent, make, clean } = setup({ submit: () => { throw Object.assign(new Error('timeout'), { maybeBilled: true }); } });
  const job = await ready(studio);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'unknown');
  const again = make();
  assert.equal(again.get(job.id).video.status, 'unknown');
  assert.throws(() => again.generate(job.id, job.script.key), { status: 409 });
  assert.equal(sent.length, 1);
  assert.equal(again.money().spent, 0.68);
  clean();
});

test('a clear refusal costs nothing', async () => {
  const { studio, clean } = setup({ submit: () => { throw Object.assign(new Error('400'), { maybeBilled: false }); } });
  const job = await ready(studio);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'failed');
  assert.equal(studio.money().spent, 0.04);
  clean();
});

test('the cap stops a video before anything is sent', async () => {
  const low = setup({ cap: 0.5 });
  assert.throws(() => low.studio.create(brief), { status: 402 }, 'not even a picture is drawn');
  low.clean();
  // Enough at the start; one more picture and it no longer is.
  const { studio, sent, clean } = setup({ cap: 0.69 });
  const job = await ready(studio);
  await studio.makeSheet(job.id, 'character').done;
  await studio.writeScript(job.id).done;
  assert.throws(() => studio.generate(job.id, job.script.key), { status: 402 });
  assert.equal(sent.length, 0);
  assert.equal(job.video.status, 'idle');
  clean();
});

test('a new sheet cancels the old script', async () => {
  const { studio, clean } = setup();
  const job = await ready(studio);
  await studio.makeSheet(job.id, 'environment').done;
  assert.equal(job.script.status, 'none');
  clean();
});

test('a refused upload leaves nothing behind', async () => {
  const { studio, dir, clean } = setup();
  assert.throws(() => studio.create({ ...brief, photos: { product: ['data:image/png;base64,aGVsbG8='] } }), { status: 400 });
  assert.throws(() => studio.create({}), { status: 400 });
  assert.throws(() => studio.create({ ...brief, type: '__proto__' }), { status: 400 });
  assert.equal(readdirSync(join(dir, 'jobs')).length, 0);
  clean();
});

test('another website cannot make the app spend', async () => {
  const { studio, clean } = setup();
  const app = createApp({ studio, demo: 'all' });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (headers) => fetch(`${base}/api/jobs`, { method: 'POST', headers, body: JSON.stringify(brief) }).then((r) => r.status);
  assert.equal(await post({ 'Content-Type': 'application/json' }), 403);
  assert.equal(await post({ 'Content-Type': 'application/json', Origin: 'https://evil.test' }), 403);
  assert.equal(await post({ 'Content-Type': 'text/plain', Origin: base }), 403);
  assert.equal(await post({ 'Content-Type': 'application/json', Origin: base }), 201);
  assert.equal((await fetch(`${base}/.env`)).status, 404);
  app.close();
  clean();
});

test('no agent is given a tool', async () => {
  assert.ok(!/\btools\s*:/.test(readFileSync(new URL('../lib/agents.mjs', import.meta.url), 'utf8')), 'the model is never given a tool');
});

// Bug found in the first browser run: two types read a default that did not exist.
test('no video type skeleton has a hole in it', async () => {
  for (const [id, t] of Object.entries(TYPES)) {
    for (const [, , beat] of t.shots(t.defaults)) assert.doesNotMatch(beat, /undefined|null|NaN|\[object/, id);
    for (const k of ['camera', 'setting', 'sfx']) assert.ok(t.defaults[k], `${id} lacks ${k}`);
  }
});

test('a model photo is never sent to the image model', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const drawn = [];
  const media = { async sheet(x) { drawn.push(x.refs.length); return { bytes: png, cost: 0.02 }; } };
  const studio = createStudio({ dir, agents: demoAgents, media });
  const job = studio.create({ ...brief, photos: { product: [jpg], character: [jpg, jpg], environment: [jpg] } });
  await studio.makeSheet(job.id, 'character').done;
  await studio.makeSheet(job.id, 'environment').done;
  assert.deepEqual(drawn, [0, 1]);
  rmSync(dir, { recursive: true, force: true });
});

test('a pasted description alone gets all the way to a script', async () => {
  const { studio, sent, clean } = setup();
  const job = studio.create({ description: 'Silver Amazigh mini hoop, 1.5 cm', photos: { product: [jpg] } });
  await studio.run(job.id);
  assert.equal(job.script.status, 'ready', job.script.error ?? job.brief.error);
  assert.ok(job.script.prompt.includes('@Image1'));
  assert.equal(sent.length, 0, 'no video without approval');
  clean();
});

test('Jev: only an explicit low answer passes a rule', async () => {
  await fc.assert(fc.asyncProperty(fc.dictionary(fc.constantFrom('health', 'invented', 'fake', 'child', 'banned'), fc.oneof(fc.double({ min: 0, max: 1, noNaN: true }).map((noul) => ({ noul })), fc.constant({ type: 'refusal' }))), async (answers) => {
    const jev = createJev('k', async () => new Response(JSON.stringify({ answers })));
    const passed = Object.values(answers).filter((a) => a.noul < 0.5).length;
    assert.equal((await jev.guard('d', 'p')).length, 5 - passed);
  }));
});

test('beats never carry two timestamps or doubled punctuation', async () => {
  const job = { type: 'jewelry', seconds: 8, product: { name: 'ring', language: 'English' }, sheets: {}, photos: { product: [] } };
  const plan = { product_lock: 'silver', scene: 's', camera: 'c', beats: ['0.0-2.7 s: it turns.', '2.7s to 8s: it rests'], spoken_line: '', sound: 'quiet..' };
  const out = assemblePrompt({ job, plan });
  assert.ok(out.includes('0s to 4s: it turns.'), out);
  assert.ok(!/\.\.|: \d+(\.\d+)?-\d/.test(out), out);
});

const lintJob = { type: 'jewelry', seconds: 8, product: { description: 'silver hoop', name: 'silver hoop', size: 'hoop 1.5 cm; chain 50 cm', language: 'English' }, photos: { product: ['p.jpg'] }, sheets: { character: { file: 'c.png' }, environment: { file: 'e.png' } } };
const plan = { scene: 'a workbench by a window', camera: 'phone on a tripod', beats: ['The head turns.', 'A fingertip rises.'], spoken_line: '', sound: 'a soft rustle', not_in_video: ['chain'] };
const good = assemblePrompt({ job: lintJob, plan });
// Every defect a run of this app has produced, as a way to damage a good script.
const DEFECTS = {
  missingValue: (p) => p.replace('SCENE: ', 'SCENE: undefined '),
  doubleDot: (p) => p.replace(' No music.', '. No music.'),
  repeatedSentence: (p) => p.replace(' No music.', ' No music. No music.'),
  ghostImage: (p) => p.replace('SCENE: ', 'SCENE: copy @Image9. '),
  unnamedImage: (p) => p.replaceAll('@Image3', 'the room'),
  oldNaming: (p) => p.replace('SCENE: ', 'SCENE: as in reference image 1, '),
  absentObject: (p) => p.replace('SCENE: ', 'SCENE: the chain is not worn. '),
  advert: (p) => p.replace('unpolished', 'not an advert'),
  doubleTime: (p) => p.replace(/^(0s to [\d.]+s: )/m, '$10.0-2.0 s: '),
  timeGap: (p) => p.replace(/^[1-9][\d.]*s to /m, '99s to '),
  cutOff: (p) => p.slice(0, -10),
  invented: (p) => p.replace(/^(0s to [\d.]+s: )/m, '$1the gold ring. '),
  promise: (p) => p.replace('SCENE: ', 'SCENE: guaranteed. '),
};

test('the assembled script passes its own gate, whatever the writer puts in the text', async () => {
  assert.deepEqual(lint(lintJob, good), []);
  assert.ok(!good.includes('50 cm'), 'a part left out of the video is left out of the size');
  const words = fc.constantFrom('head', 'turns', 'window', 'light', '.', ',', ';', ' ', '..', '2s', '0.0-2.0 s:', '\n');
  const free = fc.array(words, { minLength: 1, maxLength: 12 }).map((w) => `a ${w.join(' ')} end`);
  await fc.assert(fc.property(free, free, (scene, beat) => {
    const out = lint(lintJob, assemblePrompt({ job: lintJob, plan: { ...plan, scene, beats: [beat, 'A fingertip rises.'] } }));
    assert.deepEqual(out.filter((v) => /timed|end of|@Image|missing value/.test(v)), [], out.join());
  }));
});

test('no damaged script can reach video generation', async () => {
  const { studio, sent, clean } = setup();
  const job = studio.create({ description: 'silver hoop', photos: { product: [jpg] } });
  await studio.run(job.id);
  const base = job.script.prompt;
  assert.deepEqual(job.script.violations, []);
  await fc.assert(fc.asyncProperty(fc.subarray(Object.keys(DEFECTS), { minLength: 1, maxLength: 3 }), async (picked) => {
    const bad = picked.reduce((p, k) => DEFECTS[k](p), base);
    fc.pre(bad !== base);
    await studio.writeScript(job.id, bad).done;
    assert.ok(job.script.violations.length, picked.join());
    assert.throws(() => studio.generate(job.id, job.script.key), { status: 409 });
    assert.equal(sent.length, 0);
  }), { numRuns: 80 });
  for (const [name, damage] of Object.entries(DEFECTS)) assert.ok(damage(base) !== base, `${name} never applies`);
  clean();
});

test('a script that says it is clean is checked again at payment', async () => {
  const { studio, sent, clean } = setup();
  const job = studio.create({ description: 'silver hoop', photos: { product: [jpg] } });
  await studio.run(job.id);
  job.script.prompt = job.script.prompt.replace('SCENE: ', 'SCENE: null ');
  job.script.key = approvalKey({ prompt: job.script.prompt, refs: references(job), seconds: job.seconds });
  assert.throws(() => studio.generate(job.id, job.script.key), { status: 409 });
  assert.equal(sent.length, 0);
  clean();
});

test('no product photo, no job', async () => {
  const { studio, clean } = setup();
  assert.throws(() => studio.create({ description: 'silver hoop' }), { status: 400 });
  clean();
});

test('a refused script is retried once with the reasons, and the mistake is kept as a lesson', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const asked = [];
  const agents = { ...demoAgents, async write(x) { asked.push(x.problems); const p = await demoAgents.write(x); return asked.length === 1 ? { ...p, scene: 'the chain is not worn' } : p; } };
  const studio = createStudio({ dir, agents, media: demoMedia });
  const before = studio.lessons().length;
  const job = studio.create({ description: 'silver hoop', photos: { product: [jpg] } });
  await studio.run(job.id);
  assert.equal(asked.length, 2);
  assert.ok(asked[1].length);
  assert.deepEqual(job.script.violations, []);
  assert.ok(studio.lessons().length > before);
  assert.equal(createStudio({ dir, agents, media: demoMedia }).lessons().length, studio.lessons().length, 'lessons survive a restart');
  rmSync(dir, { recursive: true, force: true });
});

test('lessons stay bounded and unique whatever the learner returns', async () => {
  await fc.assert(fc.property(fc.array(fc.array(fc.oneof(fc.string({ maxLength: 400 }), fc.constant(null)), { maxLength: 6 }), { maxLength: 30 }), (batches) => {
    let n = 0;
    const out = batches.reduce((all, rules) => merge(all, rules, () => `l${n++}`), SEED);
    assert.ok(out.length <= MAX_LESSONS);
    assert.ok(out.every((l) => l.rule && l.rule.length <= MAX_LESSON));
    assert.equal(new Set(out.map((l) => l.id)).size, out.length);
  }));
});

test('whatever the orchestrator agent asks, every fixed rule stays and its additions are bounded', async () => {
  const junk = fc.oneof(fc.string({ maxLength: 400 }), fc.constant(null), fc.integer());
  const added = fc.oneof(fc.record({ do: fc.array(junk, { maxLength: 9 }), dont: fc.array(junk, { maxLength: 9 }) }), fc.constant(undefined), junk);
  await fc.assert(fc.property(fc.constantFrom(...Object.keys(CHARTERS)), added, (name, extra) => {
    const out = compile(name, extra);
    assert.ok(out.startsWith(compile(name)), 'the fixed charter comes first, unchanged');
    const n = narrow(extra);
    assert.ok(n.do.length <= MAX_ADDED && n.dont.length <= MAX_ADDED && [...n.do, ...n.dont].every((r) => r.length <= 160));
  }));
});

test('workers run once, after what they need, and never after a failure', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 6 }), fc.array(fc.boolean(), { minLength: 36, maxLength: 36 }), fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }), async (n, edges, fails) => {
    const charters = Object.fromEntries(Array.from({ length: n }, (_, i) => [`w${i}`, { needs: Array.from({ length: i }, (_, j) => j).filter((j) => edges[i * 6 + j]).map((j) => `w${j}`) }]));
    const log = [];
    const work = Object.fromEntries(Object.keys(charters).reverse().map((name, i) => [name, async () => { await null; log.push(name); return !fails[i]; }]));
    const ok = await runDag(work, charters);
    assert.equal(new Set(log).size, log.length);
    for (const name of log) for (const need of charters[name].needs) assert.ok(ok[need] && log.indexOf(need) < log.indexOf(name));
  }));
  for (const c of Object.values(CHARTERS)) for (const need of c.needs) assert.ok(Object.hasOwn(CHARTERS, need), need);
  await runDag(Object.fromEntries(Object.keys(CHARTERS).map((k) => [k, async () => {}])));
});

test('a cleaned sheet prompt never names an absent object', async () => {
  const part = fc.constantFrom('an adult', 'short hair', 'no jewellery', 'without accessories', 'soft light', 'a cinematic look', 'no logos', 'bare earlobes', 'No people');
  await fc.assert(fc.property(fc.array(fc.array(part, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 4 }), (sentences) => {
    const cleaned = cleanSheet(sentences.map((s) => `${s.join(', ')}.`).join(' '));
    assert.deepEqual(lintSheet(cleaned).filter((v) => !/empty/.test(v)), [], cleaned);
  }));
});

test('from a pasted description to the video request: what is sent matches what was approved', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const calls = [];
  const doFetch = async (url, init) => {
    const body = init?.body ? JSON.parse(init.body) : null;
    calls.push({ url, body });
    if (url.endsWith('/api/v1/images')) return new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }], usage: { cost: 0.02 } }));
    if (url.endsWith('/api/v1/videos')) return new Response(JSON.stringify({ id: 'v1', polling_url: '/api/v1/videos/v1' }));
    if (url.endsWith('/api/v1/videos/v1')) return new Response(JSON.stringify({ status: 'completed', unsigned_urls: ['/file'], usage: { cost: 0.32 } }));
    return new Response(Buffer.from('mp4'));
  };
  const agents = { ...demoAgents, async sheet({ kind }) { return { prompt: `A ${kind} sheet, no jewellery, soft light.` }; } };
  const studio = createStudio({ dir, agents, media: openrouter('k', doFetch), pollMs: 1 });
  const job = studio.create({ description: 'silver hoop, 1.5 cm', photos: { product: [jpg] } });
  await studio.run(job.id);
  assert.deepEqual(job.script.violations, [], job.script.error);
  assert.equal(calls.filter((c) => c.url.endsWith('/videos')).length, 0, 'no video before approval');
  for (const c of calls) assert.ok(!/no jewellery/i.test(c.body.prompt), c.body.prompt);
  await studio.generate(job.id, job.script.key).done;
  const sent = calls.find((c) => c.url.endsWith('/api/v1/videos')).body;
  assert.equal(job.video.status, 'done');
  assert.equal(sent.prompt, job.script.prompt);
  assert.equal(sent.duration, job.seconds);
  assert.equal(sent.input_references.length, new Set(sent.prompt.match(/@Image\d+/g)).size);
  assert.ok(sent.input_references[0].image_url.url.startsWith('data:image/jpeg'), '@Image1 is the product photo');
  assert.equal(job.seconds, 4, 'the cheapest clip unless the shop asks for more');
  assert.equal(studio.money().spent, 0.36);
  rmSync(dir, { recursive: true, force: true });
});

test('a sheet never draws the product, whoever asked for it', async () => {
  const words = productWords('Unisex Amazigh pendant mini creole earring in 925 silver');
  assert.deepEqual(words, ['pendant', 'creole', 'earring']);
  const part = fc.constantFrom('an adult', 'hands threading a creole', 'the earring hangs', 'two Pendants', 'soft light', 'a plain table');
  await fc.assert(fc.property(fc.array(part, { minLength: 1, maxLength: 5 }), (parts) => {
    assert.ok(!/creole|earring|pendant/i.test(cleanSheet(`${parts.join(', ')}.`, words)));
  }));
});

test('a photo that does not show the product blocks payment', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-'));
  const agents = { ...demoAgents, async direct() { return { idea: 'i', photo_shows_product: false, unresolved: [] }; } };
  const paid = [];
  const studio = createStudio({ dir, agents, media: { ...demoMedia, async sheet() { paid.push(1); return demoMedia.sheet(); } } });
  const job = studio.create({ description: 'silver hoop', photos: { product: [jpg] } });
  await studio.run(job.id);
  assert.equal(paid.length, 0, 'no sheet is drawn');
  assert.throws(() => studio.makeSheet(job.id, 'environment'), { status: 409 });
  assert.throws(() => studio.generate(job.id, undefined), { status: 409 });
  rmSync(dir, { recursive: true, force: true });
});

test('long writer text is never cut in the middle of a word', async () => {
  const word = fc.constantFrom('light', 'falls', 'from', 'the', 'front.', 'with', 'window');
  await fc.assert(fc.property(fc.array(word, { minLength: 1, maxLength: 200 }), fc.integer({ min: 20, max: 500 }), (words, max) => {
    const all = words.join(' '), out = fit(all, max);
    assert.ok(out.length <= max && all.startsWith(out));
    assert.ok(out === all || all[out.length] === ' ', out);
  }));
});

test('hands are only named for a person when the shot uses them', async () => {
  const job = { type: 'jewelry', seconds: 4, product: { name: 'ring', language: 'English' }, sheets: {}, photos: { product: ['p.jpg'] } };
  const plan = { scene: 'by a window', camera: 'phone', beats: ['The shoulders turn.'], spoken_line: '', sound: 'cloth' };
  assert.ok(!/two hands/.test(core.assemblePrompt({ job, plan })));
  assert.ok(/two hands/.test(core.assemblePrompt({ job, plan: { ...plan, beats: ['A fingertip rises.'] } })));
});

test('a ready-made character is used as is: nothing drawn, nothing paid', async () => {
  const drawn = [];
  const media = { demo: false, async sheet() { drawn.push(1); return { bytes: png, cost: 0.02 }; } };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'ugc-')), agents: demoAgents, media, character: YELLI });
  const job = studio.create({ description: 'silver hoop', photos: { product: [jpg] } });
  await studio.run(job.id);
  assert.equal(job.sheets.character.preset, true);
  assert.equal(job.sheets.character.prompt, YELLI.description);
  await studio.makeSheet(job.id, 'character').done;
  assert.equal(drawn.length, 1); // the place only
  assert.equal(studio.money().spent, 0.02);
});

test('the place sheet never draws a person', async () => {
  const bad = 'A plain room with an oak stool. A seated person wears a charcoal top. A window on the left.';
  assert.ok(lintSheet(bad, [], 2500, true).length);
  const clean = cleanSheet(bad, [], 2500, true);
  assert.deepEqual(lintSheet(clean, [], 2500, true), []);
  assert.match(clean, /oak stool/);
});

test('the chosen shape reaches the script, the approval and the video request', async () => {
  const { studio, sent, clean } = setup();
  const job = studio.create({ ...brief, aspect: '1:1' });
  await studio.makeSheet(job.id, 'character').done;
  await studio.makeSheet(job.id, 'environment').done;
  await studio.writeScript(job.id).done;
  assert.match(job.script.prompt, /^Square 1:1 phone video, 8 seconds/);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(sent[0].aspect, '1:1');
  assert.equal(studio.create({ ...brief, aspect: '5:1' }).aspect, '9:16');
  clean();
});

test('another filming style is a different pattern, a new script, and no video', async () => {
  const { studio, sent, clean } = setup();
  const job = studio.create(brief);
  await studio.run(job.id);
  const seen = [job.direct.pattern];
  for (let i = 0; i < 3; i++) { await studio.restyle(job.id).done; seen.push(job.direct.pattern); assert.equal(job.script.status, 'ready'); }
  assert.equal(new Set(seen.slice(1)).size, 3);
  assert.equal(sent.length, 0);
  clean();
});
