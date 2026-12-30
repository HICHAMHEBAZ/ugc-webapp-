import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const PHOTO = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).toString('base64')}`;

test('a removed video leaves the list, stays removed after a restart, and can be put back', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ugc-hide-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const open = () => createStudio({ dir, agents: demoAgents, media: demoMedia });
  const studio = open();
  const { id } = studio.create({ description: 'A silver ring', photos: { product: [PHOTO] } }, 'Shop A');
  studio.hide(id, true);
  assert.deepEqual(studio.recent('Shop A'), []);
  assert.equal(open().recent('Shop A').length, 0);
  studio.hide(id, false);
  assert.equal(studio.recent('Shop A')[0].id, id);
});
