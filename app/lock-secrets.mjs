// npm run lock-secrets    locks data/ai-studio-secrets.txt with the admin key into secrets.locked.json, which goes to git.
// Run it again after changing a secret, then commit and push. ADMIN_KEY overrides the key kept in data/my-keys.txt.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { seal, open } from './lib/vault.mjs';

const text = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const secrets = Object.fromEntries([...text('data/ai-studio-secrets.txt').matchAll(/^([A-Z_]+)=[ \t]*(\S.*?)[ \t\r]*$/gm)].map((m) => [m[1], m[2]]));
const admins = JSON.parse(text('keys.json')).filter((k) => k.videos == null).map((k) => k.hash);
const typed = process.env.ADMIN_KEY?.trim() ? [process.env.ADMIN_KEY.trim()] : text('data/my-keys.txt').match(/ugc-[\w-]{16}/g) ?? [];
const key = typed.find((k) => admins.includes(createHash('sha256').update(k).digest('hex')));
if (!key) throw new Error('No admin key found: set ADMIN_KEY, or keep it in data/my-keys.txt.');
if (!secrets.OPENROUTER_API_KEY) throw new Error('data/ai-studio-secrets.txt has no OPENROUTER_API_KEY.');

const sealed = seal(secrets, key);
if (!open(sealed, key)) throw new Error('The locked file does not open again.');
writeFileSync(new URL('secrets.locked.json', import.meta.url), `${sealed}\n`);
console.log(`Locked: ${Object.keys(secrets).join(', ')}. Commit and push secrets.locked.json, then publish again.`);
