import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudFrom, SUPABASE_URL } from '../lib/cloud.mjs';

test('DB_SECRET alone reaches the database; without it there is none', async () => {
  assert.equal(cloudFrom({}, '.'), null);
  assert.equal(cloudFrom({ SUPABASE_URL: 'https://x.supabase.co' }, '.'), null);
  const asked = [];
  const fetchFn = async (url, init) => {
    asked.push([url, JSON.parse(init.body)]);
    return { ok: true, json: async () => ({ OPENROUTER_API_KEY: 'v' }) };
  };
  const cloud = cloudFrom({ DB_SECRET: 's' }, '.', fetchFn);
  assert.deepEqual(await cloud.config(), { OPENROUTER_API_KEY: 'v' });
  assert.deepEqual(asked[0], [`${SUPABASE_URL}/rest/v1/rpc/studio_config`, { secret: 's' }]);
});

test('DB_SECRET works when it was pasted with its name, quotes or spaces', async () => {
  for (const pasted of ['s', ' s\n', '"s"', "'s'", 'DB_SECRET=s', 'DB_SECRET = "s" ']) {
    let sent;
    await cloudFrom({ DB_SECRET: pasted }, '.', async (_, init) => { sent = JSON.parse(init.body).secret; return { ok: true, json: async () => ({}) }; }).config();
    assert.equal(sent, 's', pasted);
  }
  for (const empty of ['', '  ', '""', 'DB_SECRET=']) assert.equal(cloudFrom({ DB_SECRET: empty }, '.'), null);
});
