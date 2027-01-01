import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { createAccess, addKey } from '../lib/access.mjs';
import { createApp, createFront } from '../server.mjs';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { tempDir } from './support/tmp.mjs';

test('before the saved data is back, public pages open and everything else waits for it', async (t) => {
  const { server, open } = createFront();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  for (const url of ['/', '/?from=ad', '/landing.css', '/landing.js', '/tokens.css', '/ex/vitc.jpg']) assert.equal((await fetch(base + url)).status, 200, url);

  const dir = tempDir('front-');
  const file = join(dir, 'keys.json');
  const key = addKey(file, 'One');
  let answered = 0;
  const count = (res) => { answered++; return res; };
  const session = fetch(`${base}/api/session`).then(count);
  const studioPage = fetch(`${base}/studio`, { redirect: 'manual' }).then(count);
  // Sent early, its body must still be whole when the app reads it.
  const enter = fetch(`${base}/api/enter`, { method: 'POST', headers: { Origin: base, 'Content-Type': 'application/json' }, body: JSON.stringify({ key }) }).then(count);
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(answered, 0);

  open(createApp({ studio: createStudio({ dir, agents: demoAgents, media: demoMedia }), demo: 'all', access: createAccess({ file }) }));
  assert.equal((await (await session).json()).ready, true);
  assert.equal((await studioPage).status, 302);
  assert.deepEqual(await (await enter).json(), { name: 'One' });
  assert.equal((await fetch(base + '/')).status, 200);
});
