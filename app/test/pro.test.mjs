// The Pro tab: a brief is written and approved before any picture or video can be paid for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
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
const order = (o = {}) => ({ pro: true, type: 'talking_creator', seconds: 6, angle: 'start with the morning', description: 'A clay cup. It holds 30 cl.', product: { name: 'clay cup', language: 'English' }, photos: { product: [png] }, ...o });
const paid = { ...demoMedia, demo: false, sheet: async () => ({ bytes, cost: 0.02 }), download: async () => Buffer.from('video') };
function setup({ agents = {} } = {}) {
  const dir = tempDir('pro-');
  const open = () => createStudio({ dir, agents: { ...demoAgents, ...agents }, media: paid, pollMs: 1, maxPolls: 3 });
  return { dir, open, studio: open() };
}
const spent = (dir) => (existsSync(join(dir, 'spend.json')) ? JSON.parse(readFileSync(join(dir, 'spend.json'), 'utf8')).length : 0);
async function made(opts, input) {
  const s = setup(opts);
  const job = s.studio.create(order(input));
  await s.studio.run(job.id);
  return { ...s, job };
}

test('a brief is written and nothing is paid until it is approved', async () => {
  const { studio, job, dir } = await made();
  assert.equal(job.direct.status, 'review');
  assert.deepEqual(job.direct.problems, []);
  assert.equal(job.pro.brief.beats.length, 3);
  assert.equal(job.pro.brief.idea, 'start with the morning');
  assert.equal(spent(dir), 0);
  assert.throws(() => studio.mayDraw(job.id, 'environment'), /Approve the brief/);
  assert.throws(() => studio.writeScript(job.id), /sheets/);
  assert.equal(spent(dir), 0);
});

test('an approved brief reaches the video prompt shot by shot, and can be filmed', async () => {
  for (const seconds of [6, 10, 20]) {
    const { studio, job } = await made({}, { seconds });
    const brief = structuredClone(job.pro.brief);
    brief.beats[1].action = 'Turns the product in @Image1 once';
    brief.beats[0].feel = 'warm and close';
    await (await studio.approveBrief(job.id, { brief })).done;
    assert.equal(job.script.status, 'ready', job.script.error);
    assert.deepEqual(job.script.violations, []);
    const shots = job.script.prompt.split('\n').filter((l) => /^[\d.]+s to /.test(l));
    assert.equal(shots.length, core.shotCount(seconds));
    assert.match(shots[0], /Voice: warm and close\./);
    assert.match(shots[1], /Turns the product in @Image1 once/);
    shots.forEach((l, i) => assert.ok(l.includes(`Says: "${brief.beats[i].says}`.replace(/\.$/, '')), l));
    await studio.generate(job.id, job.script.key).done;
    assert.equal(job.video.status, 'done');
  }
});

test('approving again keeps the pictures and voids the earlier approval', async () => {
  const { studio, job, dir } = await made();
  await (await studio.approveBrief(job.id, {})).done;
  const paidOnce = spent(dir), key = job.script.key;
  const brief = structuredClone(job.pro.brief);
  brief.beats[2].framing = 'A wide view of the table';
  await (await studio.approveBrief(job.id, { brief })).done;
  assert.equal(spent(dir), paidOnce);
  assert.notEqual(job.script.key, key);
  assert.throws(() => studio.generate(job.id, key), /approval/);
});

test('words that promise, show a child or run too long stay in the brief and cost nothing', async () => {
  for (const [field, words] of [['action', 'A child lifts the product'], ['says', 'this '.repeat(30)], ['feel', 'guaranteed to heal']]) {
    const { studio, job, dir } = await made();
    const brief = structuredClone(job.pro.brief);
    brief.beats[0][field] = words;
    await (await studio.approveBrief(job.id, { brief })).done;
    assert.equal(job.pro.approved, false, field);
    assert.ok(job.direct.problems.length, field);
    assert.equal(spent(dir), 0, field);
  }
});

test('only a fact quoted from the description is kept, and a brief survives a failed caster and a restart', async () => {
  const facts = [{ says: 'holds 30 cl', quote: 'It holds 30 cl.' }, { says: 'hand made', quote: 'Made by hand' }];
  const { job, open } = await made({ agents: {
    brief: async () => ({ name: 'clay cup', fact: '', size: '', price: '', language: 'English', type: 'jewelry', facts }),
    pro: async (input) => { if (input.step === 'cast') throw new Error('no cast'); return demoAgents.pro(input); },
  } });
  assert.deepEqual(job.pro.facts.map((f) => f.says), ['holds 30 cl']);
  assert.equal(job.direct.status, 'review');
  const again = open();
  assert.equal(again.get(job.id).direct.status, 'review');
  await (await again.approveBrief(job.id, {})).done;
  assert.equal(again.get(job.id).script.status, 'ready');
});

test('over the web the Pro tab is for the key without a video limit', async (t) => {
  const { studio, dir } = setup();
  const file = join(dir, 'keys.json');
  const admin = addKey(file, 'Admin'), shop = addKey(file, 'Shop', 2);
  const access = createAccess({ file });
  studio.useCodes(access);
  const app = createApp({ studio, demo: 'all', access });
  await new Promise((r) => app.listen(0, '127.0.0.1', r));
  t.after(() => app.close());
  const base = `http://127.0.0.1:${app.address().port}`;
  const post = (url, body, cookie = '') => fetch(base + url, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) });
  const sign = async (key) => (await post('/api/enter', { key })).headers.get('set-cookie').split(';')[0];
  const [a, s] = [await sign(admin), await sign(shop)];
  const config = async (cookie) => (await fetch(`${base}/api/config`, { headers: { Cookie: cookie } })).json();
  assert.equal((await config(a)).pro, true);
  assert.equal((await config(s)).pro, false);
  assert.equal((await post('/api/jobs', order(), s)).status, 403);
  const own = await (await post('/api/jobs', { ...order(), pro: false, angles: true }, s)).json();
  assert.equal((await post(`/api/jobs/${own.job.id}/plan`, {}, s)).status, 403);
  assert.equal((await post(`/api/jobs/${own.job.id}/brief`, {}, s)).status, 403);
  assert.equal((await post('/api/jobs', order(), a)).status, 201);
});
