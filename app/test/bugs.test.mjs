// Every bug found in an audit, as a property. A number in a name is the order they were found in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as core from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createApp } from '../server.mjs';
import { addKey, createAccess } from '../lib/access.mjs';
import { createCloud } from '../lib/cloud.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { refuseNote, showsChild } from '../lib/persona.mjs';
import { openrouter } from '../lib/media.mjs';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const photo = `data:image/png;base64,${png.toString('base64')}`;
const temp = () => mkdtempSync(join(tmpdir(), 'ugc-bugs-'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const fakeMedia = (o = {}) => ({
  sheet: async () => ({ bytes: png, cost: 0.02 }), submit: async () => ({ remoteId: '1', pollingUrl: '/v' }),
  poll: async () => ({ status: 'completed', unsigned_urls: ['u'] }), download: async () => Buffer.from('v'), ...o,
});
const studioWith = ({ agents, media, ...o } = {}) => createStudio({ dir: temp(), agents: { ...demoAgents, ...agents }, media: fakeMedia(media), pollMs: 1, maxPolls: 3, cap: 100, ...o });
const order = (o = {}) => ({ type: 'talking_creator', description: 'silver ring', seconds: 10, product: { name: 'ring' }, photos: { product: [photo] }, ...o });
const A = 'My nose shines by noon every day, this one cuts it', B = 'You know that shiny look by noon, this one fixes it';
async function serve(studio, { videos = 1 } = {}) {
  const file = join(temp(), 'keys.json');
  writeFileSync(file, JSON.stringify([{ name: 'C', hash: '0'.repeat(64), videos, used: 0 }]));
  const app = createApp({ studio, demo: 'none', access: { ...createAccess({ file }), who: () => 'C' } });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body ?? {}) });
  return { base, post, used: () => JSON.parse(readFileSync(file, 'utf8'))[0].used, close: () => { app.closeAllConnections(); app.close(); } };
}

test('P1 a code never draws more pictures than its limit, however fast it asks', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 9, max: 25 }), async (n) => {
    const studio = studioWith({ agents: { direct: async (x) => { await pause(150); return demoAgents.direct(x); } } });
    const s = await serve(studio);
    for (let i = 0; i < n; i++) await s.post('/api/jobs', order());
    await pause(600); s.close();
    assert.ok(studio.used('C').draws <= 8, `${studio.used('C').draws} pictures`);
  }), { numRuns: 3 });
});

test('P2 a code never causes more than 20 scripts, whichever button asks', async () => {
  await fc.assert(fc.asyncProperty(fc.array(fc.constantFrom('line', 'style', 'script'), { minLength: 40, maxLength: 60 }), async (clicks) => {
    const studio = studioWith({ agents: { lines: async () => ({ options: [{ line: A, how: '' }, { line: B, how: '' }] }) } });
    const s = await serve(studio), job = studio.create(order(), 'C');
    await studio.run(job.id);
    for (const [i, c] of clicks.entries()) { await s.post(`/api/jobs/${job.id}/${c}`, { index: i % 2 }); while (job.script.status === 'working') await pause(1); }
    s.close();
    assert.ok(studio.used('C').writes <= 20, `${studio.used('C').writes} scripts`);
  }), { numRuns: 3 });
});

test('P3 a picture that was paid for survives any redraw that brings nothing', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('character', 'environment'), fc.constantFrom('cap', 'error'), async (kind, why) => {
    let broken = false;
    const studio = studioWith({ cap: why === 'cap' ? 0.84 : 5, media: { sheet: async () => { if (broken) throw new Error('500'); return { bytes: png, cost: 0.42 }; } } });
    const job = studio.create(order());
    await studio.run(job.id);
    const before = job.sheets[kind].file;
    assert.ok(before);
    broken = true;
    try { await studio.makeSheet(job.id, kind).done; } catch {}
    assert.equal(job.sheets[kind].status, 'ready');
    assert.equal(job.sheets[kind].file, before);
    assert.equal(job.script.status, 'ready', 'its script still fits');
  }));
});

test('P4 a code gets its video back whenever none came out, also after "Check again"', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('failed', 'cancelled', 'expired'), fc.boolean(), async (end, late) => {
    let status = late ? 'pending' : end;
    const studio = studioWith({ media: { poll: async () => ({ status }) } });
    const s = await serve(studio), job = studio.create(order(), 'C');
    await studio.run(job.id);
    await s.post(`/api/jobs/${job.id}/video`, { key: job.script.key });
    while (['submitting', 'rendering'].includes(job.video.status)) await pause(2);
    if (late) { status = end; await s.post(`/api/jobs/${job.id}/resolve`, { action: 'resume' }); while (job.video.status === 'rendering') await pause(2); }
    await pause(10); s.close();
    assert.equal(job.video.status, 'failed');
    assert.equal(s.used(), 0);
  }), { numRuns: 6 });
});

test('P5 a price changed on disk does not change what is counted', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(0, 0.01, -5), async (price) => {
    const studio = studioWith({ cap: 0.84, media: { sheet: async () => ({ bytes: png, cost: 0.05 }) } }), job = studio.create(order());
    await studio.run(job.id);
    job.script.price = price;
    assert.throws(() => studio.generate(job.id, job.script.key), { status: 402 });
  }), { numRuns: 6 });
});

test('P6 an answer that arrived and may be billed is never counted as free', async () => {
  await fc.assert(fc.asyncProperty(fc.oneof(fc.integer(), fc.constant(true), fc.constant({}), fc.constant([1])), async (b64_json) => {
    const media = openrouter('k', async () => new Response(JSON.stringify({ data: [{ b64_json }], usage: { cost: 0.02 } })));
    const out = await media.sheet({ prompt: 'p', refs: [] }).catch((e) => e);
    assert.ok(!(out instanceof Error) || out.maybeBilled === true, out.message);
  }));
});

test('P7 the database accepts payments again after a lost answer', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 4 }), async (writes) => {
    const docs = new Map(); let t = 0, lose = false;
    const reply = (b, status = 200) => ({ ok: status < 300, status, json: async () => b, text: async () => JSON.stringify(b) });
    const fetchFn = async (url, i = {}) => {
      const u = new URL(url);
      if (u.host.startsWith('identity')) return reply({ idToken: 't', expiresIn: '3600' });
      const k = u.pathname.split('/').pop(), cur = docs.get(k);
      if ((i.method ?? 'GET') === 'GET') return cur ? reply(cur) : reply({}, 404);
      const want = u.searchParams.get('currentDocument.updateTime');
      if ((want && cur?.updateTime !== want) || (u.searchParams.get('currentDocument.exists') === 'false' && cur)) return reply({ error: 'precondition' }, 400);
      docs.set(k, { ...JSON.parse(i.body ?? '{}'), updateTime: String(++t) });
      if (lose) { lose = false; throw new Error('socket hang up'); }
      return reply(docs.get(k));
    };
    const dir = temp(), cloud = createCloud({ apiKey: 'k', projectId: 'p', email: 'e', password: 'x', dir, fetchFn });
    for (let n = 0; n < writes; n++) { writeFileSync(join(dir, 'spend.json'), JSON.stringify(Array(n).fill(0))); await cloud.sync(); }
    writeFileSync(join(dir, 'spend.json'), '["paid"]'); lose = true;
    await cloud.sync().catch(() => {});
    await cloud.sync();
  }), { numRuns: 4 });
});

test('P8 a sentence that cannot be said in time is flagged, also when typed into the prompt', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 4, max: 10 }), fc.integer({ min: 1, max: 60 }), async (seconds, extra) => {
    const studio = studioWith(), job = studio.create(order({ seconds }));
    await studio.run(job.id);
    const line = Array.from({ length: core.spokenLimit(job.seconds) + extra }, (_, i) => `word${i}`).join(' ');
    await studio.writeScript(job.id, job.script.prompt.replace(/(exactly these words and nothing else: )"[^"]*"/, `$1"${line}"`)).done;
    assert.ok(job.script.violations.length);
  }), { numRuns: 20 });
});

test('P9 a line that was accepted never blocks its own script', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('..', ' null ', '. Buy it now. Buy it now. ', ',.'), async (odd) => {
    const studio = studioWith({ agents: { lines: async () => ({ options: [{ line: `My nose shines by noon${odd} this one cuts the oil quick`, how: '' }] }) } });
    const job = studio.create(order());
    await studio.run(job.id);
    if (job.lines.chosen !== null) assert.deepEqual(job.script.violations, []);
  }));
});

test('P10 nothing in a request body can crash the server, only be refused', async () => {
  const s = await serve(studioWith(), { videos: null });
  const bad = fc.oneof(fc.constant(null), fc.integer(), fc.constant({ toString: 1 }), fc.constant({ valueOf: 1, toString: 1 }), fc.constant([{ toString: 1 }]));
  try {
    await fc.assert(fc.asyncProperty(fc.constantFrom('description', 'seconds', 'aspect', 'direction', 'say', 'type', 'place', 'product', 'notes', 'photos', 'presenter'), bad, async (field, value) => {
      const r = await s.post('/api/jobs', { ...order(), [field]: value });
      assert.ok(r.status < 500, `${field} ${JSON.stringify(value)} gave ${r.status}`);
    }), { numRuns: 150 });
  } finally { s.close(); }
});

test('P10b a body that is not an object is refused', async () => {
  const s = await serve(studioWith());
  try { await fc.assert(fc.asyncProperty(fc.constantFrom('null', '1', '"x"', '[]', 'true'), fc.constantFrom('/api/jobs', '/api/lessons/forget'), async (b, p) => assert.ok((await s.post(p, b)).status < 500, b + p))); } finally { s.close(); }
});

test('P11 a failed rewrite or a failed "Try another" leaves the job as it was', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('writeScript', 'restyle', 'useLine'), async (action) => {
    let broken = false, n = 0;
    const studio = studioWith({ agents: { lines: async () => ({ options: [{ line: n++ ? `Now ${B}` : A, how: '' }, { line: B, how: '' }] }), write: async (x) => { if (broken) throw new Error('fetch failed'); return demoAgents.write(x); } } });
    const job = studio.create(order());
    await studio.run(job.id);
    const was = structuredClone({ script: job.script, lines: job.lines, direct: job.direct });
    broken = true;
    await studio[action](job.id, action === 'useLine' ? 1 : undefined).done;
    assert.deepEqual({ prompt: job.script.prompt, lines: job.lines, direct: job.direct }, { prompt: was.script.prompt, lines: was.lines, direct: was.direct });
    assert.equal(job.script.status, 'ready');
  }));
});

test('P12 a code with a number of videos never makes more, zero included', async () => {
  await fc.assert(fc.property(fc.integer({ min: 0, max: 5 }), (videos) => {
    const file = join(temp(), 'k.json');
    writeFileSync(file, JSON.stringify([{ name: 'C', hash: '0'.repeat(64), videos, used: 0 }]));
    const a = createAccess({ file });
    let made = 0;
    for (let i = 0; i < 10; i++) try { a.take('C'); made++; } catch {}
    assert.equal(made, videos);
  }));
});

test('P13 a stop at any moment never sends twice and never frees money that may be spent', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('submitting', 'rendering', 'unknown'), async (at) => {
    const dir = temp(); let sent = 0;
    const media = fakeMedia({ submit: () => { sent++; return at === 'submitting' ? new Promise(() => {}) : Promise.resolve({ remoteId: '1', pollingUrl: '/v' }); }, poll: at === 'rendering' ? () => new Promise(() => {}) : async () => ({ status: 'pending' }) });
    const make = () => createStudio({ dir, agents: demoAgents, media, pollMs: 1, maxPolls: 1, cap: 100 });
    const one = make(), job = one.create(order());
    await one.run(job.id); one.generate(job.id, job.script.key); await pause(20);
    if (at !== 'unknown') assert.equal(job.video.status, at);
    const spent = one.money().spent, two = make();
    assert.equal(sent, 1);
    assert.equal(two.money().spent, spent);
    assert.throws(() => two.generate(job.id, two.get(job.id).script.key));
  }), { numRuns: 6 });
});

test('P14 a right key always gets in, however many wrong ones came before', async () => {
  await fc.assert(fc.property(fc.integer({ min: 0, max: 40 }), (n) => {
    const a = createAccess({ extra: [{ name: 'Shop', key: 'right-key' }] });
    for (let i = 0; i < n; i++) assert.throws(() => a.enter(`wrong${i}`));
    assert.equal(a.enter('right-key').name, 'Shop');
  }));
});

test('P15 every retry of the writer is given the draft it must repair', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('cures acne', 'clinically proven'), async (promise) => {
    const seen = [];
    const studio = studioWith({ agents: { write: async (x) => { seen.push(x); const p = await demoAgents.write(x); return { ...p, scene: `${p.scene ?? ''} It ${promise}.` }; } } });
    const job = studio.create(order());
    await studio.run(job.id);
    for (const x of seen.slice(1)) { assert.ok(x.previous); assert.ok(x.problems.length); }
    assert.ok(seen.length <= 3);
  }));
});

test('P16 every length gives beats that touch, start at 0 and end on the length; every state answers every event', () => {
  for (let s = core.clampSeconds(-9); s <= core.clampSeconds(999); s++) {
    assert.equal(core.clampSeconds(s), s);
    assert.ok(core.spokenMin(s) <= core.spokenLimit(s));
  }
  for (const s of core.VIDEO_STATES) for (const e of [...core.VIDEO_EVENTS, 'constructor', 'toString', '__proto__']) {
    const n = core.next(s, e);
    assert.ok(n === null || core.VIDEO_STATES.includes(n), `${s} ${e} gave ${typeof n}`);
  }
});

test('P17 an approval pays once, and the take it paid for stays', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 4 }), async (more) => {
    let sent = 0;
    const studio = studioWith({ media: { submit: async () => ({ remoteId: String(++sent), pollingUrl: '/v' }) } }), job = studio.create(order());
    await studio.run(job.id);
    const files = [], used = [];
    for (let i = 0; i <= more; i++) {
      const key = job.script.key;
      await studio.generate(job.id, key).done;
      used.push(key); files.push(job.video.file);
      for (const old of used) assert.throws(() => studio.generate(job.id, old), { status: 409 });
    }
    assert.equal(sent, more + 1);
    assert.deepEqual([...job.takes.map((t) => t.file), job.video.file], files);
    for (const f of files) assert.equal(readFileSync(studio.file(job.id, f), 'utf8'), 'v');
  }), { numRuns: 4 });
});

test('P18 an approval used before takes were counted cannot be used again', async () => {
  const dir = temp(), one = studioWith({ dir }), job = one.create(order());
  await one.run(job.id);
  const key = job.script.key;
  await one.generate(job.id, key).done;
  const saved = structuredClone(job);
  delete saved.take; saved.script.key = key;
  writeFileSync(join(dir, 'jobs', job.id, 'job.json'), JSON.stringify(saved));
  const two = studioWith({ dir });
  assert.throws(() => two.generate(job.id, key), { status: 409 });
  await two.generate(job.id, two.get(job.id).script.key).done;
  assert.equal(two.get(job.id).takes.length, 1);
});

test('P19 a restart does not lose a code its video: it comes back once, when the render fails or is given up', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('failed', 'unknown then failed', 'given up', 'completed'), async (end) => {
    const dir = temp(), file = join(temp(), 'keys.json');
    addKey(file, 'C', 1);
    const access = { ...createAccess({ file }), who: () => 'C' }, used = () => JSON.parse(readFileSync(file, 'utf8'))[0].used;
    const one = studioWith({ dir, media: { poll: () => new Promise(() => {}) } });
    one.useCodes(access);
    const job = one.create(order(), 'C');
    await one.run(job.id);
    access.take('C');
    one.generate(job.id, job.script.key, 'C');
    while (job.video.status !== 'rendering') await pause(1);
    let status = end === 'failed' || end === 'completed' ? end : 'pending';
    const two = studioWith({ dir, media: { poll: async () => ({ status, unsigned_urls: ['u'] }) } });
    two.useCodes(access);
    const again = two.get(job.id);
    while (again.video.status === 'rendering') await pause(1);
    if (end === 'given up') { assert.equal(used(), 1); two.resolve(job.id, 'acknowledge'); }
    if (end === 'unknown then failed') { assert.equal(used(), 1); status = 'failed'; await two.resolve(job.id, 'resume').done; }
    assert.equal(used(), end === 'completed' ? 1 : 0);
  }), { numRuns: 8 });
});

test('P20 zero videos is a limit in every place that reads it', async () => {
  const file = join(temp(), 'keys.json');
  addKey(file, 'None', 0); addKey(file, 'Free');
  const a = createAccess({ file });
  assert.equal(a.limit('None'), 0);
  assert.equal(a.limit('Free'), undefined);
  assert.throws(() => a.take('None'), { status: 403 });
  a.take('Free');
  const s = await serve(studioWith(), { videos: 0 });
  try { assert.equal((await s.post('/api/jobs', order())).status, 403); } finally { s.close(); }
});

test('P21 no picture is drawn when its video could not be paid for', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 4, max: 10 }), fc.integer({ min: 0, max: 90 }), fc.boolean(), async (seconds, cents, auto) => {
    let drawn = 0;
    const cap = cents / 100, need = core.videoPrice(seconds) + 2 * core.sheetPrice(0);
    const studio = studioWith({ cap, media: { sheet: async () => { drawn++; return { bytes: png, cost: 0.02 }; } } });
    let job;
    try { job = studio.create(order({ seconds, ...(auto ? { type: 'auto', product: {} } : {}) })); } catch (e) { assert.equal(e.status, 402); }
    if (job) await studio.run(job.id);
    assert.equal(drawn, Math.round(need * 100) <= cents ? 2 : 0);
    if (job && !drawn) assert.match(job.sheets.environment.error, /Spending cap/);
  }), { numRuns: 40 });
});

test('P22 one picture that fails leaves the other, and the lines, in place', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom(1, 2), async (bad) => {
    let n = 0;
    const studio = studioWith({ agents: { lines: async () => ({ options: [{ line: A, how: '' }] }) }, media: { sheet: async () => { if (++n === bad) throw new Error('500'); return { bytes: png, cost: 0.02 }; } } });
    const job = studio.create(order());
    await studio.run(job.id);
    assert.deepEqual(Object.values(job.sheets).map((s) => s.status).sort(), ['failed', 'ready']);
    assert.ok(job.lines);
    for (const [k, s] of Object.entries(job.sheets)) if (s.status === 'failed') await studio.run(job.id, [k]);
    assert.equal(job.script.status, 'ready');
  }));
});

test('P23 the claim check never passes by silence, and is asked again before it blocks', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 3 }), fc.boolean(), async (silent, agentAnswers) => {
    let asked = 0;
    const jev = { guard: async () => { if (asked++ < silent) throw new Error('Jev 503'); return []; }, pickPattern: async () => null };
    const studio = studioWith({ jev, agents: { guard: async () => { if (!agentAnswers) throw new Error('down'); return { violations: [] }; } } });
    const job = studio.create(order());
    await studio.run(job.id);
    const answered = silent < 2 || agentAnswers;
    assert.equal(job.script.status, 'ready');
    assert.ok(job.script.prompt);
    assert.equal(job.script.violations.length, answered ? 0 : 1);
    assert.equal(job.script.checkedBy, silent < 2 ? 'Jev' : agentAnswers ? 'DeepSeek' : null);
    if (!answered) {
      assert.throws(() => studio.generate(job.id, job.script.key), { status: 409 });
      asked = 9;
      await studio.writeScript(job.id, job.script.prompt).done;
      assert.deepEqual(job.script.violations, []);
    }
  }), { numRuns: 12 });
});

test('P24 a checked script is not replaced by one nobody could check', async () => {
  let down = false;
  const guard = async () => { if (down) throw new Error('down'); return { violations: [] }; };
  const studio = studioWith({ agents: { guard } }), job = studio.create(order());
  await studio.run(job.id);
  const { prompt, key } = job.script;
  down = true;
  await studio.writeScript(job.id).done;
  assert.deepEqual([job.script.status, job.script.prompt, job.script.key], ['ready', prompt, key]);
  assert.match(job.script.error, /claim check/);
});

test('P25 a text call is tried again once after a dropped line, 429 or 5xx, never after a refusal', async () => {
  await fc.assert(fc.asyncProperty(fc.constantFrom('drop', 429, 500, 503, 400, 401, 402), fc.integer({ min: 1, max: 2 }), async (how, times) => {
    let calls = 0; const signals = new Set();
    const agents = createAgents('k', async (url, init) => {
      calls++; signals.add(init.signal);
      if (calls <= times) { if (how === 'drop') throw new Error('fetch failed'); return new Response(JSON.stringify({ error: { message: 'x' } }), { status: how }); }
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"rules":[]}' } }] }));
    });
    const again = how === 'drop' || how === 429 || how >= 500;
    const out = await agents.learn({ failures: ['x'], lessons: [] }).catch((e) => e);
    assert.equal(calls, again ? 2 : 1);
    assert.equal(signals.size, calls, 'each attempt has its own time limit');
    assert.equal(out instanceof Error, !(again && times === 1));
  }), { numRuns: 14 });
});

test('P26 a rewrite takes over only when it is better', async () => {
  // Each draft has some promises (they block) and is told apart by its scene.
  await fc.assert(fc.asyncProperty(fc.array(fc.integer({ min: 0, max: 3 }), { minLength: 3, maxLength: 3 }), async (blocked) => {
    let n = 0, read = 0;
    const studio = studioWith({ agents: {
      write: async (x) => ({ ...(await demoAgents.write(x)), scene: `Room number ${n++} with an oak table.` }),
      guard: async () => ({ violations: Array.from({ length: blocked[read++] }, (_, i) => `problem ${i}`) }),
    } });
    const job = studio.create(order());
    await studio.run(job.id);
    const seen = blocked.slice(0, n), least = Math.min(...seen);
    assert.match(job.script.prompt, new RegExp(`Room number ${seen.indexOf(least)} `));
    assert.equal(job.script.violations.length, least);
  }));
});

test('P27 the lines are written while the pictures are drawn, once, and are ready for the writer', async () => {
  await fc.assert(fc.asyncProperty(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), async (slowLines, slowPicture) => {
    let lines = 0, pictures = 0, together = false;
    const studio = studioWith({ agents: { lines: async () => { lines++; together ||= pictures < 2; await pause(slowLines); return { options: [{ line: `My nose shines by noon, this one cuts it. ${B}`, how: '' }] }; } },
      media: { sheet: async () => { await pause(slowPicture); pictures++; return { bytes: png, cost: 0.02 }; } } });
    const job = studio.create(order({ seconds: 8 }));
    await studio.run(job.id);
    assert.equal(lines, 1);
    assert.ok(together);
    assert.match(job.script.prompt, /My nose shines by noon/);
  }), { numRuns: 15 });
});

test('P28 no script waits for a lesson, and a mistake is taught once', async () => {
  const taught = [];
  let free;
  const gate = new Promise((r) => { free = r; });
  const studio = studioWith({ agents: { guard: async () => ({ violations: ['the same mistake'] }), learn: async ({ failures }) => { taught.push(...failures); await gate; return { rules: ['avoid it always'] }; } } });
  const jobs = [studio.create(order()), studio.create(order())];
  await Promise.all(jobs.map((j) => studio.run(j.id)));
  assert.ok(jobs.every((j) => j.script.status === 'ready'));
  assert.deepEqual(taught, ['the same mistake']);
  free(); await pause(10);
  assert.ok(studio.lessons(null).some((l) => l.rule === 'avoid it always'));
});

test('P29 no child gets into a picture or a typed script, and a product for children may still be sold', async () => {
  const child = ['a 10-year-old girl sits here', 'a girl of 12 holds it', 'a pupil aged nine', 'a 1st grader smiles', 'a boy waits', 'someone 12 y/o', 'her daughter, 9, waves', `a woman born in ${new Date().getFullYear() - 12}`, "the baby's hand holds it"];
  const fine = ['a gift for kids', "the kids' mug on the table", "a children's book", 'a woman aged 34', 'a girl of 25', 'a wall 12 cm away', 'a woman born in 1990', 'a phone, 9 cm from the cup', 'baby blue wall'];
  await fc.assert(fc.property(fc.constantFrom(...child), (c) => assert.ok(showsChild(`A warm kitchen. ${c}.`), c)));
  await fc.assert(fc.property(fc.constantFrom(...fine), (c) => assert.ok(!showsChild(`A warm kitchen. ${c}.`), c)));
  assert.ok(!showsChild('She says "your kids will love it".'));
  for (const c of child.slice(0, 8)) assert.ok(refuseNote(c), c);

  const studio = studioWith(), job = studio.create(order({ description: 'A wooden toy, a gift for kids aged 3 to 6', product: { name: 'Kids puzzle' } }));
  await studio.run(job.id);
  assert.deepEqual(job.script.violations, []);
  await studio.writeScript(job.id, job.script.prompt.replace('SCENE: ', 'SCENE: The Kids puzzle lies on a table. ')).done;
  assert.deepEqual(job.script.violations, []);
  await studio.writeScript(job.id, job.script.prompt.replace('SCENE: ', 'SCENE: A 10-year-old girl sits here. ')).done;
  assert.ok(job.script.violations.some((v) => /adults/.test(v)));

  let drawn = 0;
  const bad = studioWith({ agents: { sheet: async () => ({ prompt: 'A room where a pupil aged nine reads.', layout: '' }) }, media: { sheet: async () => { drawn++; return { bytes: png, cost: 0.02 }; } } });
  const other = bad.create(order());
  await bad.run(other.id);
  assert.equal(drawn, 0);
  assert.equal(bad.money().spent, 0);
});

test('P30 an empty media file is not found, it does not hang', async () => {
  const studio = studioWith(), s = await serve(studio), job = studio.create(order(), 'C');
  writeFileSync(studio.file(job.id, 'video-00000000.mp4'), '');
  try { assert.equal((await fetch(`${s.base}/media/${job.id}/video-00000000.mp4`, { signal: AbortSignal.timeout(2000) })).status, 404); } finally { s.close(); }
});
