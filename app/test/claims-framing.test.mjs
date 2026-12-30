import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../lib/core.mjs';
import { createAgents } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';

const jewel = (name, description = name, direction = '') => ({ type: 'jewelry', direction, product: { name, description } });
const BOTH = 'This mini-creole can be worn by ear or as a necklace with its chain.';

test('a piece worn two ways is framed the same whatever name the brief gives it', () => {
  for (const name of ['silver pendant on mini creole', 'silver pendant necklace']) {
    assert.equal(core.jewelPiece(jewel(name, BOTH)), 'necklace', name);
  }
});

test('the way the shop asks to see it wins', () => {
  assert.equal(core.jewelPiece(jewel('mini creole', BOTH, 'Show it on the ear')), 'earrings');
  assert.equal(core.jewelPiece(jewel('mini creole', 'mini creole', 'Show it worn as a necklace')), 'necklace');
  assert.equal(core.jewelPiece(jewel('silver hoop earrings', 'hoops', 'Wear it with a white collar shirt')), 'earrings');
});

const talking = (care) => ({ type: 'talking_creator', seconds: 10, aspect: '9:16', sheets: {}, photos: { product: [], character: [], environment: [] }, product: { name: 'serum', description: 'reduces blemishes', language: 'English', care } });
async function asked(care) {
  let sent = '';
  const agents = createAgents('k', async (url, init) => { sent += init.body; throw new Error('stop'); });
  await assert.rejects(async () => agents.write({ job: talking(care), images: [] }));
  return sent;
}

test('a care product talks about its benefits, another product does not', async () => {
  assert.match(await asked(true), /Say the benefits the shop description states/);
  assert.match(await asked(false), /Never say or ask what it does for skin/);
});

test('the checker allows stated benefits only for a care product', async () => {
  const question = async (care) => {
    let sent;
    await createJev('k', async (url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ answers: {} }) }; }).guard('d', 'p', care);
    return sent.questions.health.instructions;
  };
  assert.match(await question(true), /translating a benefit from the description is not a problem/);
  assert.doesNotMatch(await question(false), /not a problem/);
});

test('a care product may be named as the shop names it, but never promises a cure', () => {
  assert.equal(core.riskyWords('an anti-aging cream', 'Anti-aging cream', true), null);
  assert.ok(core.riskyWords('an anti-aging cream', 'Anti-aging cream', false));
  assert.ok(core.riskyWords('it cures acne', 'cures acne', true));
});
