// Random sequences of what a shop, the services and a restart can do, with every invariant checked after each step.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { rmSync } from 'node:fs';
import * as core from '../lib/core.mjs';
import { createStudio, TRIES } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { tempDir } from './support/tmp.mjs';

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]);
const photo = `data:image/png;base64,${png.toString('base64')}`;
const order = (say) => ({ type: 'talking_creator', angles: true, confirmed: true, say, product: { name: 'clay cup', language: 'English' }, photos: { product: [photo] } });
const VIDEOS = 3, CAP = 4;

const outcome = fc.constantFrom('ok', 'ok', 'ok', 'refused', 'lost', 'failed');
const op = fc.oneof(
  fc.record({ k: fc.constant('create'), say: fc.constantFrom('', '', 'My tea stays warm in this clay cup.') }),
  fc.record({ k: fc.constant('pick'), j: fc.nat(9), angles: fc.uniqueArray(fc.nat(2), { minLength: 1, maxLength: 3 }), seconds: fc.constantFrom(6, 10, 20) }),
  fc.record({ k: fc.constant('say'), j: fc.nat(9), text: fc.constantFrom('Look at this clay cup, it keeps your tea warm for you.', 'Warm tea in a clay cup, every single morning for you.') }),
  fc.record({ k: fc.constant('film'), j: fc.nat(9), stale: fc.boolean(), twice: fc.boolean(), out: outcome }),
  fc.record({ k: fc.constant('resolve'), j: fc.nat(9), how: fc.constantFrom('acknowledge', 'resume') }),
  fc.record({ k: fc.constant('again'), j: fc.nat(9) }),
  fc.record({ k: fc.constant('more'), j: fc.nat(9) }),
  fc.record({ k: fc.constant('restart') }),
);

async function play(ops) {
  const dir = tempDir('model-');
  let out = 'ok', sent = [];
  const media = {
    sheet: async () => ({ bytes: png, cost: 0.02 }),
    submit: async (x) => {
      sent.push(x.prompt);
      if (out === 'refused') throw new Error('refused');
      if (out === 'lost') throw Object.assign(new Error('no answer'), { maybeBilled: true });
      return { remoteId: '1', pollingUrl: '/v' };
    },
    poll: async () => (out === 'failed' ? { status: 'failed' } : { status: 'completed', unsigned_urls: ['u'] }),
    download: async () => Buffer.from('v'),
  };
  const made = new Map(); // id -> the words given at the start
  const open = () => {
    const s = createStudio({ dir, agents: demoAgents, media, pollMs: 1, maxPolls: 2, cap: CAP });
    s.useCodes({ limit: () => VIDEOS });
    return s;
  };
  let studio = open();
  const all = () => [...made.keys()].map((id) => studio.get(id));
  const paid = new Set(); // every approval that reached the video service
  const settle = () => new Promise((r) => setTimeout(r, 15));
  try {
    for (const o of ops) {
      const id = [...made.keys()][o.j % (made.size || 1)];
      const before = sent.length;
      let key = null;
      try {
        if (o.k === 'create') { const job = studio.create(order(o.say), 'C'); made.set(job.id, o.say); await studio.run(job.id); }
        else if (o.k === 'restart') studio = open();
        else if (!id) continue;
        else if (o.k === 'pick') { const r = studio.pick(id, { angles: o.angles, seconds: o.seconds }); for (const j of r.pack) if (!made.has(j.id)) made.set(j.id, made.get(id)); await r.done; }
        else if (o.k === 'say') await studio.useWords(id, { text: o.text }).done;
        else if (o.k === 'film') {
          out = o.out;
          key = o.stale ? 'old' : studio.get(id).script.key;
          const first = studio.generate(id, key);
          if (o.twice) assert.throws(() => studio.generate(id, key), 'the same approval paid twice');
          await first.done;
        }
        else if (o.k === 'resolve') await studio.resolve(id, o.how).done;
        else if (o.k === 'again') await studio.tryAgain(id).done;
        else if (o.k === 'more') { const r = studio.more(id); made.set(r.job.id, ''); await r.done; }
      } catch (e) {
        if (e.code === 'ERR_ASSERTION' || !e.status) throw e; // a refusal carries a status; anything else is a crash
      }
      await settle();
      const step = JSON.stringify(o);
      if (sent.length > before) {
        assert.equal(sent.length, before + 1, `one approval, one request: ${step}`);
        assert.equal(o.k, 'film', `only filming pays for a video: ${step}`);
        assert.ok(key !== 'old' && !paid.has(`${id} ${key}`), `an approval was reused: ${step}`);
        paid.add(`${id} ${key}`);
      }
      const jobs = all();
      for (const j of jobs) {
        assert.notEqual(j.script.status, 'working', `a script is stuck after ${step}`);
        assert.ok(!['submitting', 'rendering'].includes(j.video.status), `a video is stuck after ${step}`);
        if (j.sayFirst !== undefined) assert.equal(j.sayFirst, made.get(j.id), `the words given at the start were lost after ${step}`);
        else if (made.get(j.id)) assert.equal(j.say, made.get(j.id), `the words given at the start changed after ${step}`);
      }
      const total = (f) => jobs.reduce((n, j) => n + (j[f] ?? 0), 0);
      assert.ok(total('draws') <= VIDEOS * TRIES.draws, `too many pictures after ${step}`);
      assert.ok(total('writes') <= VIDEOS * TRIES.writes, `too many scripts after ${step}`);
      assert.ok(studio.money().spent <= CAP, `over the cap after ${step}`);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test('no sequence of actions, failures and restarts breaks money, limits or the words', async () => {
  await fc.assert(fc.asyncProperty(fc.array(op, { minLength: 4, maxLength: 18 }), play), { numRuns: Number(process.env.MODEL_RUNS ?? 40) });
});

test('the ledger stays under the cap when the service charges what it quoted', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 200 }), { maxLength: 40 }), (cents) => {
    let l = [];
    cents.forEach((c, i) => { try { l = core.settle(core.reserve(l, i, c / 100, CAP), i, 'spent', c / 100); } catch (e) { assert.equal(e.status, 402); } });
    assert.ok(core.spent(l) <= CAP);
  }));
});
