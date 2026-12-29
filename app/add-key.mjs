// npm run key -- "Shop name"      one key with no limit
// npm run codes                   the admin key and five codes that make one video each
import { fileURLToPath } from 'node:url';
import { addKey } from './lib/access.mjs';

const file = fileURLToPath(new URL('keys.json', import.meta.url));
try {
  if (process.argv[2] === '--codes') {
    console.log('Shown once, copy them now.\n');
    console.log(`Admin (no limit):  ${addKey(file, 'Admin')}`);
    for (let i = 1; i <= 5; i++) console.log(`Code ${i} (1 video):   ${addKey(file, `Code ${i}`, 1)}`);
  } else {
    console.log(`New access key (shown once, copy it now):\n\n  ${addKey(file, process.argv.slice(2).join(' ').trim())}\n`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
