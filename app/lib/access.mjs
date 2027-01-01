// Access keys: one per person. Only hashes are kept on disk; sessions live in memory, so a restart signs everyone out.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const hash = (key) => createHash('sha256').update(key).digest('hex');
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
const fail = (status, message) => Object.assign(new Error(message), { status });
/** The ACCESS_KEYS secret of a hosted app: the text of keys.json (names and hashes, never the keys themselves). */
export function parseKeys(text) {
  if (!text?.trim()) return [];
  let list;
  try { list = JSON.parse(text); } catch { list = null; }
  if (!Array.isArray(list) || !list.every((k) => k?.name && /^[a-f0-9]{64}$/.test(k.hash))) {
    throw new Error('ACCESS_KEYS must be the whole text of keys.json, from [ to ]. It holds hashes, not the keys you type in.');
  }
  return list;
}

/**
 * The keys a hosted app knows: the list from git, plus the ACCESS_KEYS secret when there is one.
 * A wrong ACCESS_KEYS is reported and left out: it must not stop the app or shut out the admin's key.
 */
export function hostedKeys(secret, shared, warn = console.error) {
  const own = parseKeys(shared);
  let added = [];
  try { added = parseKeys(secret); } catch (e) { warn(`ACCESS_KEYS was ignored. ${e.message}`); }
  return [...added, ...own.filter((k) => !added.some((a) => a.hash === k.hash))];
}

const COOKIE = 'studio';
const MAX_WRONG = 10, WINDOW = 60_000;

/**
 * Makes a key, stores its hash and returns the key itself, which cannot be shown again.
 * `videos` is how many paid videos the key may make, zero included; without it there is no limit (the admin's key).
 */
export function addKey(file, name, videos) {
  const list = read(file);
  if (!name) throw new Error('Give the key a name, for example the shop.');
  if (list.some((k) => k.name === name)) throw new Error(`There is already a key named "${name}".`);
  const key = `ugc-${randomBytes(12).toString('base64url')}`;
  writeFileSync(file, JSON.stringify([...list, { name, hash: hash(key), ...(videos == null ? {} : { videos, used: 0 }) }], null, 1));
  return key;
}

/**
 * `listed` holds the hosted app's keys (hostedKeys), their use counted in `usedFile`. `extra` holds keys that exist only while
 * the app runs (the demo key). The file is read on every use, so removing a key works at once.
 */
export function createAccess({ file, listed = [], usedFile, extra = [], hosted = false, now = Date.now }) {
  const sessions = new Map();
  let wrong = [];
  const keys = () => [...(file ? read(file) : []), ...listed, ...extra.map((e) => ({ name: e.name, hash: hash(e.key) }))];
  const token = (req) => new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{48})`).exec(req.headers.cookie ?? '')?.[1];
  // A hosted app may be shown inside a frame on another site (AI Studio does), where a Strict cookie is not sent back.
  const rules = hosted ? 'Secure; SameSite=None; Partitioned' : 'SameSite=Strict';
  const cookie = (value, age) => `${COOKIE}=${value}; HttpOnly; ${rules}; Path=/; Max-Age=${age}`;

  function change(name, by) {
    const list = file ? read(file) : [];
    let k = list.find((e) => e.name === name), target = file, data = list;
    if (!k) {
      const secret = listed.find((e) => e.name === name);
      if (secret?.videos == null) return;
      data = usedFile && existsSync(usedFile) ? JSON.parse(readFileSync(usedFile, 'utf8')) : {};
      target = usedFile;
      k = data[secret.hash] ??= { videos: secret.videos, used: secret.used ?? 0 };
      k.videos = secret.videos;
    }
    if (k.videos == null) return;
    k.used ??= 0;
    if (by > 0 && k.used >= k.videos) throw fail(403, 'This code has already made its video.');
    k.used = Math.max(0, k.used + by);
    writeFileSync(target, JSON.stringify(data, null, 1));
  }

  return {
    hasKeys: () => keys().length > 0,
    who(req) {
      const s = sessions.get(token(req));
      return s && keys().some((k) => k.hash === s.hash) ? s.name : null;
    },
    enter(key) {
      wrong = wrong.filter((t) => now() - t < WINDOW);
      // Also found when it was copied with its label or in quotes.
      const typed = String(key ?? '').trim(), given = [typed, ...(typed.match(/ugc-[\w-]{16}(?![\w-])/g) ?? [])].map(hash);
      const found = keys().find((k) => given.includes(k.hash));
      // A right key always gets in: keys are too long to guess, and a stranger must not lock the owner out.
      if (!found) {
        if (wrong.length >= MAX_WRONG) throw fail(429, 'Too many wrong keys. Wait a minute and try again.');
        wrong.push(now());
        throw fail(401, 'That key is not recognised. Check it and try again.');
      }
      const t = randomBytes(24).toString('hex');
      sessions.set(t, { name: found.name, hash: found.hash });
      return { name: found.name, cookie: cookie(t, 60 * 60 * 24 * 7) };
    },
    /** The admin is a signed-in key with no video limit. Unknown is not admin. */
    admin(req) {
      const s = sessions.get(token(req)), k = s && keys().find((e) => e.hash === s.hash);
      return Boolean(k) && k.videos == null;
    },
    /** How many videos a limited key may make, or undefined for no limit. */
    limit: (name) => ((file ? read(file) : []).find((e) => e.name === name) ?? listed.find((e) => e.name === name))?.videos ?? undefined,
    /** Uses up one video of a limited key and returns how to give it back. Saved on disk, so a restart does not reset it. */
    take(name) {
      change(name, 1);
      return () => change(name, -1);
    },
    /** Gives one video back to a key, also long after it was taken. */
    back: (name) => change(name, -1),
    leave(req) {
      sessions.delete(token(req));
      return cookie('', 0);
    },
  };
}
