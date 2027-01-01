// A stand-in for the database functions of supabase/schema.sql, with the same guards.
import assert from 'node:assert/strict';
import { createCloud } from '../../lib/cloud.mjs';

export function fakeSupabase() {
  const docs = new Map();
  // `loseAnswer`: the next write lands but its reply is lost.
  const state = { writes: 0, reads: 0, failAfter: Infinity, clock: 0, loseAnswer: false };
  const json = (body, status = 200) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) });
  const fetchFn = async (url, init) => {
    const name = new URL(url).pathname.split('/').pop(), a = JSON.parse(init.body);
    assert.equal(init.headers.apikey, 'k');
    if (a.secret !== 's') return json({ message: 'wrong database secret' }, 403);
    const id = `${a.p_path}#${a.p_i}`;
    if (name === 'studio_get') return json(docs.has(id) ? [docs.get(id)] : []);
    if (name === 'studio_list') return json([...docs.values()].slice(a.p_offset, a.p_offset + a.p_limit));
    if (name === 'studio_index') return json([...docs.values()].map(({ data, ...row }) => row));
    if (name === 'studio_piece') { state.reads++; return json(docs.get(id)?.data ?? null); }
    assert.equal(name, 'studio_put');
    if (state.writes++ >= state.failAfter) return json({ message: 'down' }, 503);
    const old = docs.get(id);
    if ((a.p_guard === 'new' && old) || (a.p_guard === 'same' && old?.updated_at !== a.p_expect)) return json({ message: 'changed by another copy' }, 409);
    const updated_at = `t${++state.clock}`;
    docs.set(id, { path: a.p_path, i: a.p_i, n: a.p_n, v: a.p_v, data: a.p_data, updated_at });
    if (state.loseAnswer) { state.loseAnswer = false; throw new Error('socket hang up'); }
    return json(updated_at);
  };
  return { docs, state, fetchFn };
}
export const cloudAt = (dir, db) => createCloud({ url: 'https://x.supabase.co', key: 'k', secret: 's', dir, fetchFn: db.fetchFn });
