// Three bugs from the agent review: an old price spoken, a visual wish ignored, the product not read when the type is chosen by hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import * as fc from 'fast-check';
import * as core from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { tempDir } from './support/tmp.mjs';

const png = `data:image/png;base64,${Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64')}`;
const make = (t, agents = {}) => {
  const dir = tempDir('review-');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return createStudio({ dir, agents: { ...demoAgents, ...agents }, media: demoMedia, pollMs: 1, maxPolls: 3 });
};
const order = (o = {}) => ({ type: 'talking_creator', angles: true, confirmed: true, product: { name: 'clay cup', language: 'English' }, photos: { product: [png] }, ...o });

test('a corrected price: the old one is never accepted, the new one and other numbers are', () => {
  fc.assert(fc.property(fc.integer({ min: 2, max: 9999 }), fc.integer({ min: 2, max: 9999 }), fc.constantFrom('DH', 'MAD', 'درهم'), (was, now, coin) => {
    fc.pre(was !== now && ![was, now].includes(350));
    const job = { product: { price: `${now} ${coin}`, description: `A 350 ml cup for ${was} ${coin}.`, fact: '', size: '350 ml' } };
    assert.ok(core.stalePrice(`Yours for ${was} ${coin} today`, job));
    assert.ok(core.stalePrice(`Only ${was}, imagine`, job));
    assert.equal(core.stalePrice(`Yours for ${now} ${coin} today`, job), null);
    assert.equal(core.stalePrice('It holds 350 ml of tea', job), null);
  }));
  assert.equal(core.stalePrice('120 DH', { product: { price: '', description: '120 DH' } }), null);
  assert.ok(core.stalePrice('غير ب ١٢٠ درهم', { product: { price: '99 درهم', description: 'الثمن ١٢٠ درهم' } }));
});

test('corrected facts reach every video of a pack', async (t) => {
  const studio = make(t);
  const job = studio.create(order({ product: { name: 'clay cup', language: 'English', price: '120 DH' } }));
  await studio.run(job.id);
  const out = studio.pick(job.id, { angles: [0, 1, 2], seconds: 6 });
  await out.done;
  await studio.setFacts(job.id, { price: '99 DH' }).done;
  assert.deepEqual(out.pack.map((j) => j.product.price), ['99 DH', '99 DH', '99 DH']);
  for (const j of out.pack) assert.equal(j.script.status, 'ready');
});

test('a wish to see something is planned in the angles flow too', async (t) => {
  let planned = 0;
  const studio = make(t, {
    direct: async (x) => ({ ...(await demoAgents.direct(x)), wish_changes_shots: true }),
    scenes: async () => { planned++; return { shots: [] }; },
  });
  const job = studio.create(order({ direction: 'show it being filled' }));
  await studio.run(job.id);
  await studio.pick(job.id, { angles: [0], seconds: 6 }).done;
  assert.equal(planned, 1);
});

test('the product is read also when the kind of video is chosen by hand', async (t) => {
  const studio = make(t, { brief: async () => ({ care: true, parts: 'one cup, one handle', photo_problem: '' }) });
  const job = studio.create(order());
  await studio.run(job.id);
  assert.equal(job.product.care, true);
  assert.equal(job.product.parts, 'one cup, one handle');
});
