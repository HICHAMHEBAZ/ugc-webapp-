// npm run key -- "Shop name"
import { fileURLToPath } from 'node:url';
import { addKey } from './lib/access.mjs';

try {
  const key = addKey(fileURLToPath(new URL('keys.json', import.meta.url)), process.argv.slice(2).join(' ').trim());
  console.log(`New access key (shown once, copy it now):\n\n  ${key}\n`);
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
