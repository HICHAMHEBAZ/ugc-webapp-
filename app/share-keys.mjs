// npm run share-keys    copies names and fingerprints (never the keys) to hosted-keys.json, which goes to git for the hosted app.
import { readFileSync, writeFileSync } from 'node:fs';

const list = JSON.parse(readFileSync(new URL('keys.json', import.meta.url), 'utf8')).map((k) => (k.videos != null ? { ...k, used: 0 } : k));
writeFileSync(new URL('hosted-keys.json', import.meta.url), `${JSON.stringify(list, null, 1)}\n`);
console.log(`${list.length} keys written to hosted-keys.json. Commit and push it, then publish again.`);
