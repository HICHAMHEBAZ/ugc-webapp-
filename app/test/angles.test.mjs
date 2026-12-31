// The angles flow: the pictures are drawn, the shop picks an angle, and only then are the words written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { createAccess, addKey } from '../lib/access.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { createApp } from '../server.mjs';
import * as core from '../lib/core.mjs';
import { tempDir } from './support/tmp.mjs';

const bytes = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const png = `data:image/png;base64,${bytes.toString('base64')}`;
const order = (o = {}) => ({ type: 'talking_creator', angles: true, confirmed: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [png] }, ...o });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f) => { for (let i = 0; i < 400; i++) { if (f()) return; await wait(5); } assert.fail('never happened'); };
/** Pictures that cost money, so the ledger shows who paid for what. */
const paid = (gate) => {
  const drawn = [];
  return { drawn, media: { ...demoMedia, demo: false, sheet: async () => { drawn.push(1); await gate?.(); return { bytes, cost: 0.02 }; }, download: async () => Buffer.from('video') } };
};
function setup(t, { agents = {}, media = demoMedia, cap } = {}) {
  const dir = tempDir('angles-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const open = () => createStudio({ dir, agents: { ...demoAgents, ...agents }, media, pollMs: 1, maxPolls: 3, ...(cap ? { cap } : {}) });
  return { dir, open, studio: open() };
}
async function made(t, opts, input) {
  const s = setup(t, opts);
  const job = s.studio.create(order(input));
  await s.studio.run(job.id);
  return { ...s, job };
}
const ledger = (dir) => JSON.parse(readFileSync(join(dir, 'spend.json'), 'utf8'));
const written = (jobs) => until(() => jobs.every((j) => j.script.status === 'ready'));

test('an angles job draws its pictures and rests: three angles with their lines, no script', async (t) => {
  for (const language of ['English', 'Moroccan Darija']) {
    const { job } = await made(t, {}, { product: { name: 'clay cup', language } });
    assert.equal(job.seconds, 6);
    assert.equal(job.cuts, undefined);
    assert.equal(job.script.status, 'none');
    assert.equal(job.sheets.environment.status, 'ready');
    assert.deepEqual(job.direct.concepts.map((c) => [c.angle, c.title, c.problems]), [['problem', 'The problem it solves', []], ['moment', 'The everyday moment', []], ['question', 'The question buyers ask', []]]);
    assert.ok(job.direct.concepts.every((c) => c.line && core.wordCount(c.line) <= core.spokenLimit(6)));
  }
});

test('picking one angle writes its script with its line, and it can be filmed', async (t) => {
  const { studio, job } = await made(t);
  const out = studio.pick(job.id, { angles: [1], seconds: 6 });
  await out.done;
  assert.deepEqual(out.pack, []);
  assert.equal(job.script.status, 'ready', job.script.error);
  assert.deepEqual(job.script.violations, []);
  assert.equal(core.spokenIn(job.script.prompt), job.direct.concepts[1].line);
  assert.equal(job.direct.idea, job.direct.concepts[1].idea);
  assert.equal(job.writes, 1);
  await studio.generate(job.id, job.script.key).done;
  assert.equal(job.video.status, 'done');
});

test('three angles make a pack with their own scripts and approvals, and no picture is paid twice', async (t) => {
  const { media, drawn } = paid();
  const { studio, job, dir } = await made(t, { media });
  const spent = ledger(dir).length, pictures = drawn.length, used = studio.used(null).draws;
  const out = studio.pick(job.id, { angles: [0, 1, 2], seconds: 6 });
  await out.done;
  await written(out.pack);
  assert.equal(out.pack.length, 3);
  assert.deepEqual(out.pack.map((j) => j.pack), [1, 2, 3].map((at) => ({ id: job.id, at, of: 3 })));
  assert.deepEqual(studio.pack(job).map((j) => j.id), out.pack.map((j) => j.id));
  assert.equal(new Set(out.pack.map((j) => j.script.key)).size, 3);
  assert.deepEqual(out.pack.map((j) => core.spokenIn(j.script.prompt)), job.direct.concepts.map((c) => c.line));
  assert.equal(ledger(dir).length, spent);
  assert.equal(drawn.length, pictures);
  assert.equal(studio.used(null).draws, used);
  const other = out.pack[1];
  assert.equal(other.sheets.environment.shared, true);
  assert.ok(readFileSync(studio.file(other.id, other.sheets.environment.file)).length);
  assert.ok(readFileSync(studio.file(other.id, other.photos.product[0])).length);
  assert.throws(() => studio.mayDraw(other.id, 'environment'), { status: 409 });
  assert.throws(() => studio.generate(other.id, job.script.key), { status: 409 });
  await studio.generate(other.id, other.script.key).done;
  assert.equal(other.video.status, 'done');
  assert.equal(ledger(dir).length, spent + 1);

  // One angle again: the pack is dropped and the written videos stay as their own.
  const again = studio.pick(job.id, { angles: [2], seconds: 6 });
  await again.done;
  assert.equal(job.pack, undefined);
  assert.equal(other.pack, undefined);
  assert.deepEqual(studio.pack(job), []);
  assert.equal(studio.recent().length, 3);
});

test('a pick while the pictures are drawn is written once when they are ready, and the last pick wins', async (t) => {
  let go;
  const gate = new Promise((r) => { go = r; }), writes = [];
  const { media } = paid(() => gate);
  const { studio } = setup(t, { media, agents: { write: async (x) => { writes.push(x.job.id); return demoAgents.write(x); } } });
  const job = studio.create(order());
  const running = studio.run(job.id);
  await until(() => job.direct?.status === 'ready');
  studio.pick(job.id, { angles: [0, 1, 2], seconds: 6 });
  const out = studio.pick(job.id, { angles: [2, 0], seconds: 6 });
  assert.equal(job.script.status, 'none');
  assert.deepEqual(writes, []);
  assert.equal(out.pack.length, 2);
  go();
  await running;
  await written(out.pack);
  assert.deepEqual(writes.sort(), out.pack.map((j) => j.id).sort());
  assert.equal(core.spokenIn(job.script.prompt), job.direct.concepts[2].line);
  assert.equal(studio.recent().length, 2, 'the sibling that was not needed is off the list');
});

test('two quick picks write once', async (t) => {
  const { studio, job } = await made(t);
  const out = studio.pick(job.id, { angles: [0], seconds: 6 });
  assert.throws(() => studio.pick(job.id, { angles: [1], seconds: 6 }), { status: 409 });
  await out.done;
  assert.equal(job.writes, 1);
});

test('another length writes the line again, keeping the picked opening, and needs a new approval', async (t) => {
  const asked = [];
  const words = (n) => `Look ${Array.from({ length: n - 1 }, (_, i) => `w${'abcdefghij'[i % 10]}${'abcdefghij'[Math.floor(i / 10)]}`).join(' ')}.`;
  const lines = async ({ job }) => { asked.push([job.seconds, job.opening]); return { options: [{ line: words(core.spokenMin(job.seconds)), tone: 'excited' }] }; };
  const { studio, job } = await made(t, { agents: { lines } });
  await studio.pick(job.id, { angles: [0], seconds: 6 }).done;
  const short = job.script.key, opening = job.direct.concepts[0].line;
  assert.deepEqual(asked, []);
  await studio.pick(job.id, { angles: [0], seconds: 20 }).done;
  assert.equal(job.seconds, 20);
  assert.deepEqual(asked, [[20, opening]]);
  assert.equal(core.spokenIn(job.script.prompt), words(core.spokenMin(20)));
  assert.notEqual(job.script.key, short);
  assert.throws(() => studio.generate(job.id, short), { status: 409 });
});

test('bad picks are refused', async (t) => {
  const { studio, job } = await made(t);
  for (const bad of [{}, { angles: [], seconds: 6 }, { angles: [3], seconds: 6 }, { angles: [0, 0], seconds: 6 }, { angles: ['0'], seconds: 6 }, { angles: [0], seconds: 8 }, { angles: [0, 1, 2, 3], seconds: 6 }]) assert.throws(() => studio.pick(job.id, bad), { status: 400 });
  const old = studio.create({ description: 'A clay cup.', photos: { product: [png] } });
  assert.throws(() => studio.pick(old.id, { angles: [0], seconds: 6 }), { status: 400 });
});

test('a line that fails gets one try from the line writer, else it says why', async (t) => {
  const direct = async (x) => { const out = await demoAgents.direct(x); out.options[0].line = 'This cures everything.'; out.options[1].line = 'Too short.'; return out; };
  const good = (await demoAgents.direct({ job: { angles: true, seconds: 6, type: 'talking_creator', product: { language: 'English' }, sheets: {} } })).options[2].line;
  let tries = 0;
  const { job } = await made(t, { agents: { direct, lines: async () => ({ options: [{ line: tries++ ? 'No.' : good, tone: 'excited' }] }) } });
  const c = job.direct.concepts;
  assert.equal(tries, 2);
  assert.equal(c.filter((x) => x.line === good).length, 2);
  assert.equal(c.filter((x) => x.problems.length).length, 1);
});

test('a director that fails still leaves angles to pick', async (t) => {
  const { studio, job } = await made(t, { agents: { direct: async () => { throw new Error('down'); } } });
  assert.equal(job.direct.concepts.length, 3);
  await studio.pick(job.id, { angles: [0], seconds: 6 }).done;
  assert.equal(job.script.status, 'ready', job.script.error);
});

test('after a restart a job at rest stays at rest, and one picked while drawing carries on after Try again', async (t) => {
  const rest = await made(t);
  const again = rest.open().get(rest.job.id);
  assert.equal(again.script.status, 'none');

  let hold = true;
  const never = new Promise(() => {});
  const { media } = paid(() => (hold ? never : null));
  const s = setup(t, { media });
  const job = s.studio.create(order());
  s.studio.run(job.id);
  await until(() => job.direct?.status === 'ready');
  const picked = s.studio.pick(job.id, { angles: [0, 1], seconds: 6 });
  hold = false;
  const studio = s.open(), head = studio.get(job.id), other = studio.get(picked.pack[1].id);
  assert.equal(head.sheets.environment.status, 'failed');
  assert.deepEqual([head.script.status, other.script.status], ['none', 'none']);
  assert.deepEqual(head.picked, { angles: [0, 1], seconds: 6 });
  await studio.tryAgain(other.id).done;
  await written([head, other]);
  assert.deepEqual(studio.pack(head).map((j) => core.spokenIn(j.script.prompt)), head.direct.concepts.slice(0, 2).map((c) => c.line));
});

test('a redraw after a pick writes the script again, for every video of the pack', async (t) => {
  const { studio, job } = await made(t);
  const out = studio.pick(job.id, { angles: [0, 1], seconds: 6 });
  await out.done;
  const before = job.sheets.environment.file, writes = job.writes;
  await studio.run(job.id, ['environment']);
  await written(out.pack);
  assert.notEqual(job.sheets.environment.file, before);
  assert.equal(out.pack[1].sheets.environment.file, job.sheets.environment.file);
  assert.equal(job.writes, writes + 1);
  for (const j of out.pack) assert.equal(j.script.files, core.references(j).map((r) => r.file).join());
});

test('more like this makes a new job with the same pictures and fresh openings', async (t) => {
  const asked = [];
  const { studio, job } = await made(t, { agents: { direct: async (x) => { asked.push(x.job.like); return demoAgents.direct(x); } } });
  assert.throws(() => studio.more(job.id), { status: 409 });
  await studio.pick(job.id, { angles: [1], seconds: 10 }).done;
  await studio.generate(job.id, job.script.key).done;
  const out = studio.more(job.id);
  await out.done;
  assert.equal(job.feedback.verdict, 'good');
  assert.notEqual(out.job.id, job.id);
  assert.deepEqual(asked[1], { title: 'The everyday moment', idea: job.direct.idea, line: job.video.said });
  assert.deepEqual([out.job.angles, out.job.seconds, out.job.script.status, out.job.direct.concepts.length, out.job.pack], [true, 6, 'none', 3, undefined]);
  assert.equal(out.job.sheets.environment.file, job.sheets.environment.file);
});

test('finishing is saved and clipped, and the post text holds only what the shop said', async (t) => {
  let calls = 0;
  const posts = async ({ problems }) => { calls++; return { caption: `A clay cup for your tea. It costs 500 DH. ${problems.length ? 'Order on WhatsApp.' : 'This cures colds.'}`, hashtags: ['cup', '#clay tea', '#50off', '#home'] }; };
  const { studio, job } = await made(t, { agents: { post: posts } });
  assert.throws(() => studio.finish(job.id, {}), { status: 409 });
  assert.throws(() => studio.post(job.id), { status: 409 });
  await studio.pick(job.id, { angles: [0], seconds: 6 }).done;
  await studio.generate(job.id, job.script.key).done;
  studio.finish(job.id, { captions: true, look: 'neon', text: 'x'.repeat(900), price: 'p'.repeat(99), cta: 'c'.repeat(99), end: 'yes' });
  assert.deepEqual([job.finish.captions, job.finish.look, job.finish.text.length, job.finish.price.length, job.finish.cta.length, job.finish.end], [true, 'bold', 600, 40, 60, false]);
  studio.finish(job.id, { cta: '' });
  const writes = job.writes, out = studio.post(job.id);
  assert.equal(job.post.status, 'working');
  await out.done;
  assert.equal(calls, 2);
  assert.equal(job.writes, writes + 1);
  assert.deepEqual(job.post, { status: 'ready', caption: 'A clay cup for your tea.', hashtags: ['#cup', '#claytea', '#home'], error: null });
  studio.finish(job.id, { cta: 'Order on WhatsApp' });
  await studio.post(job.id).done;
  assert.equal(job.post.caption, 'A clay cup for your tea. Order on WhatsApp.');
});

test('over the web: the pack is listed for its owner only, and a one-video code picks one angle', async (t) => {
  const { studio, dir } = setup(t);
  const file = join(dir, 'keys.json');
  const one = addKey(file, 'One', 1), two = addKey(file, 'Two');
  const app = createApp({ studio, demo: 'all', access: createAccess({ file }) });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (url, body, cookie = '') => fetch(base + url, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const get = async (url, cookie) => { const r = await fetch(base + url, { headers: { Cookie: cookie } }); return { status: r.status, ...(await r.json()) }; };
  const sign = async (key) => (await post('/api/enter', { key })).headers.get('set-cookie').split(';')[0];
  const a = await sign(one), b = await sign(two);
  const config = await get('/api/config', a);
  assert.equal(config.angles.offer, 'The offer');
  assert.deepEqual(config.packPrice, { 6: 1.44, 10: 2.4, 20: 4.8 });

  const { job } = await (await post('/api/jobs', order(), a)).json();
  await until(() => studio.get(job.id).sheets.environment?.status === 'ready');
  const refused = await post(`/api/jobs/${job.id}/pick`, { angles: [0, 1, 2], seconds: 6 }, a);
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).error, 'This code makes one video, so pick one angle.');
  for (const action of ['pick', 'more', 'finish', 'post']) assert.equal((await post(`/api/jobs/${job.id}/${action}`, { angles: [0], seconds: 6 }, b)).status, 404, action);
  const ok = await post(`/api/jobs/${job.id}/pick`, { angles: [0], seconds: 6 }, a);
  assert.equal(ok.status, 202);
  assert.deepEqual((await ok.json()).pack, []);
  assert.deepEqual((await get(`/api/jobs/${job.id}`, a)).pack, []);

  const theirs = (await (await post('/api/jobs', order(), b)).json()).job;
  await until(() => studio.get(theirs.id).sheets.environment?.status === 'ready');
  const three = await (await post(`/api/jobs/${theirs.id}/pick`, { angles: [0, 1, 2], seconds: 6 }, b)).json();
  assert.equal(three.pack.length, 3);
  assert.equal((await get(`/api/jobs/${three.pack[2].id}`, b)).pack.length, 3);
  assert.equal((await get(`/api/jobs/${three.pack[2].id}`, a)).status, 404);
});

test('what the card says is kept: no description needed, and the words of buyers and the video are cleaned', async (t) => {
  const { studio, job } = await made(t, {}, { product: { name: 'clay cup', price: '40 DH', fact: 'holds heat' }, voices: ['Ali: tea goes cold 5 times', 7, {}], reference: 'Three shots.' });
  assert.deepEqual([job.confirmed, job.voices, job.reference, job.product.price], [true, ['tea goes cold times'], 'Three shots.', '40 DH']);
  assert.throws(() => studio.create(order({ reference: 'a child drinks from it' })), { status: 400 });
});
