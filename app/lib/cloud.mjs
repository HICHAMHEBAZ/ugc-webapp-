// Keeps a copy of the data folder in Supabase, because a Cloud Run disk is emptied on every restart.
// No SDK: it calls three database functions (supabase/schema.sql) over REST, and each refuses a caller without DB_SECRET.
// One server instance only: the copy is written from this disk and read back once, at start.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

/** A file is sent in pieces, so a video does not make one huge request. */
export const CHUNK = 900_000;
/** Pieces per page when the copy is read back. */
const PAGE = 5;
const LEDGER = 'spend.json';
// This project's address and publishable key. Both are safe in public: every function asks for DB_SECRET.
export const SUPABASE_URL = 'https://csbdexiahaelzzaawruk.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_eQ_AYheKC-046qKHV7Ie6Q_N2a8wjuf';

export function createCloud({ url, key, secret, dir, fetchFn = fetch }) {
  const base = `${url.replace(/\/+$/, '')}/rest/v1/rpc`;
  const seen = new Map(); // path -> hash of what the database already holds
  let ledgerTime = null; // when the database last changed the spending record, as this copy knows it
  const big = new Map(); // path -> size and time, so videos are not read again every few seconds

  async function call(name, args) {
    const res = await fetchFn(`${base}/${name}`, {
      method: 'POST', signal: AbortSignal.timeout(30_000), headers: { apikey: key, 'content-type': 'application/json' },
      body: JSON.stringify({ secret, ...args }),
    });
    if (!res.ok) throw new Error(`Database ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  // ".tmp" files are half-written by definition.
  const files = () => (existsSync(dir) ? readdirSync(dir, { recursive: true }) : [])
    .map((f) => f.split(sep).join('/')).filter((f) => !f.endsWith('.tmp') && statSync(join(dir, f)).isFile());
  const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 24);

  async function put(path, bytes, v) {
    const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
    // Piece 0 goes last: until it is written, the old version is still the one that is whole.
    for (let i = n - 1; i >= 0; i--) {
      // The spending record is only replaced if nobody else wrote it since: two copies of the app must not both pay.
      const guard = path !== LEDGER ? {} : ledgerTime ? { p_guard: 'same', p_expect: ledgerTime } : { p_guard: 'new' };
      const written = await call('studio_put', { p_path: path, p_i: i, p_n: n, p_v: v, p_data: bytes.subarray(i * CHUNK, (i + 1) * CHUNK).toString('base64'), ...guard })
        .catch(async (e) => {
          // The answer can be lost after the write: if the database holds exactly this record, it is ours. Otherwise nothing could be paid again.
          const held = path === LEDGER ? (await call('studio_get', { p_path: path, p_i: i }).catch(() => []))[0] : null;
          if (held?.v === v) return held.updated_at;
          throw e;
        });
      if (path === LEDGER) ledgerTime = written;
    }
  }

  async function push() {
    // The spending record goes first: nothing is paid unless it is safely written.
    for (const path of files().sort((a, b) => (b === LEDGER) - (a === LEDGER))) {
      const { size, mtimeMs } = statSync(join(dir, path));
      const stamp = `${size}:${mtimeMs}`;
      // Pictures and videos are never rewritten in place, so an unchanged one is not read again.
      if (!path.endsWith('.json') && big.get(path) === stamp) continue;
      const bytes = readFileSync(join(dir, path));
      const v = hashOf(bytes);
      if (seen.get(path) !== v) {
        await put(path, bytes, v);
        seen.set(path, v);
      }
      big.set(path, stamp);
    }
  }

  let running = null, again = false;
  /** Resolves once everything on disk right now is in the database. Calls that overlap share the work. */
  function sync() {
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        do { again = false; await push(); } while (again);
      } finally { running = null; }
    })();
    return running;
  }

  /** Puts the database's copy back on disk. Throws rather than start with half the data. */
  async function restore() {
    const found = new Map();
    for (let offset = 0; ; offset += PAGE) {
      const page = await call('studio_list', { p_offset: offset, p_limit: PAGE });
      for (const row of page) {
        if (row.path === LEDGER) ledgerTime = row.updated_at;
        const parts = found.get(row.path) ?? found.set(row.path, []).get(row.path);
        parts[row.i] = { v: row.v, n: row.n, data: Buffer.from(row.data ?? '', 'base64') };
      }
      if (page.length < PAGE) break;
    }
    for (const [path, parts] of found) {
      // Only plain names inside the data folder, whatever the database says.
      if (path.split('/').some((p) => !/^[\w.-]+$/.test(p) || /^\.+$/.test(p))) continue;
      const head = parts[0];
      const whole = head && parts.slice(0, head.n);
      const bytes = whole && whole.length === head.n && Buffer.concat(whole.map((p) => p?.data ?? Buffer.alloc(0)));
      if ((!bytes || hashOf(bytes) !== head.v) && path === LEDGER) throw new Error('The spending record in the database is incomplete. The app will not start and count from zero.');
      if (!bytes || hashOf(bytes) !== head.v) { console.error('Database copy is incomplete, left out:', path); continue; }
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      writeFileSync(join(dir, path), bytes);
      seen.set(path, head.v);
    }
    return seen.size;
  }

  /** The hosted app's secrets, kept in the database so only DB_SECRET is typed into the host. */
  const config = () => call('studio_config', {});
  const setConfig = (values) => call('studio_config_set', { p_values: values });

  return { sync, restore, config, setConfig };
}

/** Null when the app has no database: it then keeps everything on its own disk, as on a laptop. */
export function cloudFrom(env, dir, fetchFn) {
  // Pasted into a settings page, it can arrive with its name, quotes or spaces around it.
  const secret = env.DB_SECRET?.trim().replace(/^DB_SECRET\s*=\s*/, '').replace(/^(["'])(.*)\1$/, '$2').trim();
  if (!secret) return null;
  return createCloud({ url: env.SUPABASE_URL || SUPABASE_URL, key: env.SUPABASE_KEY || SUPABASE_KEY, secret, dir, fetchFn });
}
