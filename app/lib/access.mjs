// Access keys: one per person. Only hashes are kept on disk; sessions live in memory, so a restart signs everyone out.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const hash = (key) => createHash('sha256').update(key).digest('hex');
const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []);
const fail = (status, message) => Object.assign(new Error(message), { status });
const COOKIE = 'studio';
const MAX_WRONG = 10, WINDOW = 60_000;

/** Makes a key, stores its hash and returns the key itself, which cannot be shown again. */
export function addKey(file, name) {
  const list = read(file);
  if (!name) throw new Error('Give the key a name, for example the shop.');
  if (list.some((k) => k.name === name)) throw new Error(`There is already a key named "${name}".`);
  const key = `ugc-${randomBytes(12).toString('base64url')}`;
  writeFileSync(file, JSON.stringify([...list, { name, hash: hash(key) }], null, 1));
  return key;
}

/** `extra` holds keys that exist only while the app runs (the demo key). The file is read on every use, so removing a key works at once. */
export function createAccess({ file, extra = [], now = Date.now }) {
  const sessions = new Map();
  let wrong = [];
  const keys = () => [...(file ? read(file) : []), ...extra.map((e) => ({ name: e.name, hash: hash(e.key) }))];
  const token = (req) => new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{48})`).exec(req.headers.cookie ?? '')?.[1];
  const cookie = (value, age) => `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`;

  return {
    hasKeys: () => keys().length > 0,
    who(req) {
      const s = sessions.get(token(req));
      return s && keys().some((k) => k.hash === s.hash) ? s.name : null;
    },
    enter(key) {
      wrong = wrong.filter((t) => now() - t < WINDOW);
      if (wrong.length >= MAX_WRONG) throw fail(429, 'Too many wrong keys. Wait a minute and try again.');
      const given = hash(String(key ?? '').trim());
      const found = keys().find((k) => k.hash === given);
      if (!found) { wrong.push(now()); throw fail(401, 'That key is not recognised. Check it and try again.'); }
      const t = randomBytes(24).toString('hex');
      sessions.set(t, { name: found.name, hash: found.hash });
      return { name: found.name, cookie: cookie(t, 60 * 60 * 24 * 7) };
    },
    leave(req) {
      sessions.delete(token(req));
      return cookie('', 0);
    },
  };
}
