// Runs in Google AI Studio's build step on Publish: replaces app/ with the latest main from GitHub.
// Any failure stops the build, so old code is never published by mistake.
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const REPO = 'HICHAMHEBAZ/ugc-webapp-';
const root = fileURLToPath(new URL('.', import.meta.url));
// A git checkout holds someone's own work. Only a copy without history may be overwritten.
if (existsSync(join(root, '.git'))) throw new Error('pull: this is a git checkout, not overwriting app/');

const res = await fetch(`https://codeload.github.com/${REPO}/tar.gz/refs/heads/main`, { signal: AbortSignal.timeout(120_000) });
if (!res.ok) throw new Error(`pull: GitHub answered ${res.status}`);
const archive = Buffer.from(await res.arrayBuffer());
// GitHub's archives carry the commit id in their first header.
const sha = /comment=([0-9a-f]{40})/.exec(gunzipSync(archive).subarray(0, 1024).toString())?.[1] ?? 'unknown';

const dir = mkdtempSync(join(tmpdir(), 'pull-'));
try {
  writeFileSync(join(dir, 'main.tar.gz'), archive);
  execFileSync('tar', ['-xzf', 'main.tar.gz', '--strip-components=1'], { cwd: dir, stdio: 'inherit' });
  if (!existsSync(join(dir, 'app', 'server.mjs'))) throw new Error('pull: no app/server.mjs in the download');
  rmSync(join(root, 'app'), { recursive: true, force: true });
  cpSync(join(dir, 'app'), join(root, 'app'), { recursive: true });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
// /tokens.css is served without a key, so the live commit can be checked after publishing.
appendFileSync(join(root, 'app', 'public', 'tokens.css'), `\n/* published from main ${sha.slice(0, 7)} */\n`);
console.log(`pull: app/ is now main at ${sha}`);
