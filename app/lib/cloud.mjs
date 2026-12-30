// Keeps a copy of the data folder in Firestore, because a Cloud Run disk is emptied on every restart.
// No SDK: it signs in as one server account and uses the REST API, so the database rules decide who may read.
// One server instance only: the copy is written from this disk and read back once, at start.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

/** A Firestore document holds at most 1 MiB, so a video is kept in pieces. */
export const CHUNK = 900_000;
const COLLECTION = 'studio';
const LEDGER = 'spend.json';

export function createCloud({ apiKey, projectId, databaseId = '(default)', email, password, dir, fetchFn = fetch }) {
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${databaseId}/documents/${COLLECTION}`;
  const seen = new Map(); // path -> hash of what the database already holds
  let ledgerTime = null; // when the database last changed the spending record, as this copy knows it
  const big = new Map(); // path -> size and time, so videos are not read again every few seconds
  let session = null;

  async function token() {
    if (session && Date.now() < session.until) return session.token;
    const res = await fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`, {
      method: 'POST', signal: AbortSignal.timeout(30_000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(`Database sign-in failed: ${body.error?.message ?? res.status}`);
    session = { token: body.idToken, until: Date.now() + (Number(body.expiresIn) - 60) * 1000 };
    return session.token;
  }

  async function call(url, init = {}) {
    const res = await fetchFn(url, { ...init, signal: AbortSignal.timeout(30_000), headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' } });
    if (!res.ok) throw new Error(`Database ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  // ".tmp" files are half-written by definition.
  const files = () => (existsSync(dir) ? readdirSync(dir, { recursive: true }) : [])
    .map((f) => f.split(sep).join('/')).filter((f) => !f.endsWith('.tmp') && statSync(join(dir, f)).isFile());
  const hashOf = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 24);

  async function put(path, bytes, v) {
    const key = createHash('sha256').update(path).digest('hex').slice(0, 32);
    const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
    // Piece 0 goes last: until it is written, the old version is still the one that is whole.
    for (let i = n - 1; i >= 0; i--) {
      // The spending record is only replaced if nobody else wrote it since: two copies of the app must not both pay.
      const guard = path !== LEDGER ? '' : ledgerTime ? `?currentDocument.updateTime=${encodeURIComponent(ledgerTime)}` : '?currentDocument.exists=false';
      const written = await call(`${base}/${key}.${i}${guard}`, { method: 'PATCH', body: JSON.stringify({ fields: {
        path: { stringValue: path }, i: { integerValue: String(i) }, n: { integerValue: String(n) }, v: { stringValue: v },
        data: { bytesValue: bytes.subarray(i * CHUNK, (i + 1) * CHUNK).toString('base64') },
      } }) }).catch(async (e) => {
        // The answer can be lost after the write: if the database holds exactly this record, it is ours. Otherwise nothing could be paid again.
        const held = path === LEDGER ? await call(`${base}/${key}.${i}`).catch(() => null) : null;
        if (held?.updateTime && held.fields?.v?.stringValue === v) return held;
        throw e;
      });
      if (path === LEDGER) ledgerTime = written.updateTime;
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
    let pageToken = '';
    do {
      const page = await call(`${base}?pageSize=20${pageToken && `&pageToken=${encodeURIComponent(pageToken)}`}`);
      for (const { fields: f, updateTime } of page.documents ?? []) {
        const path = f.path.stringValue;
        if (path === LEDGER) ledgerTime = updateTime;
        const parts = found.get(path) ?? found.set(path, []).get(path);
        parts[Number(f.i.integerValue)] = { v: f.v.stringValue, n: Number(f.n.integerValue), data: Buffer.from(f.data.bytesValue ?? '', 'base64') };
      }
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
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

  return { sync, restore };
}

/** Null when the app has no database: it then keeps everything on its own disk, as on a laptop. */
export function cloudFrom(env, configFile, dir) {
  const email = env.DB_EMAIL, password = env.DB_PASSWORD;
  if (!email || !password) return null;
  // AI Studio writes this file when it sets up the database.
  const file = existsSync(configFile) ? JSON.parse(readFileSync(configFile, 'utf8')) : {};
  const apiKey = env.FIREBASE_API_KEY || file.apiKey, projectId = env.FIREBASE_PROJECT_ID || file.projectId;
  if (!apiKey || !projectId) throw new Error('DB_EMAIL is set but the Firebase project is not. Add firebase-applet-config.json or FIREBASE_API_KEY and FIREBASE_PROJECT_ID.');
  return createCloud({ apiKey, projectId, databaseId: env.FIRESTORE_DATABASE_ID || file.firestoreDatabaseId || undefined, email, password, dir });
}
