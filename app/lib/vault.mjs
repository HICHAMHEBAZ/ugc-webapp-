// The hosted copy's secrets, locked with the admin access key so they can travel in the public repository.
// Anyone can download the locked file; only the admin key opens it. The fingerprint in hosted-keys.json
// (plain SHA-256) is not the lock's key: that one comes from scrypt with its own salt.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';

const derive = (key, salt) => scryptSync(String(key ?? '').trim(), salt, 32, { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export function seal(secrets, key) {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', derive(key, salt), iv);
  const data = Buffer.concat([c.update(JSON.stringify(secrets), 'utf8'), c.final()]);
  return JSON.stringify(Object.fromEntries(Object.entries({ salt, iv, tag: c.getAuthTag(), data }).map(([k, v]) => [k, v.toString('base64')])), null, 1);
}

/** The secrets, or null when the key is not the one that locked them or the file was altered. */
export function open(sealed, key) {
  try {
    const { salt, iv, tag, data } = Object.fromEntries(Object.entries(JSON.parse(sealed)).map(([k, v]) => [k, Buffer.from(v, 'base64')]));
    const d = createDecipheriv('aes-256-gcm', derive(key, salt), iv, { authTagLength: 16 });
    d.setAuthTag(tag);
    return JSON.parse(Buffer.concat([d.update(data), d.final()]).toString('utf8'));
  } catch { return null; }
}
