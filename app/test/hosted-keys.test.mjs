// A hosted copy comes from git without keys.json, so it can only know the keys listed in hosted-keys.json.
// "That key is not recognised" after publishing means this file is missing, broken or behind keys.json.
import { test } from 'node:test';
import assert from 'node:assert';
import { existsSync, readFileSync } from 'node:fs';
import { parseKeys } from '../lib/access.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const prints = (list) => list.map((k) => `${k.name} ${k.hash}`).sort();

test('hosted-keys.json can be read by the hosted app', () => {
  assert.ok(parseKeys(read('hosted-keys.json')).length > 0);
});

const here = existsSync(new URL('../keys.json', import.meta.url));
test('hosted-keys.json is up to date with keys.json (if not: npm run share-keys, then commit)', { skip: !here && 'no keys.json in this copy' }, () => {
  assert.deepStrictEqual(prints(parseKeys(read('hosted-keys.json'))), prints(parseKeys(read('keys.json'))));
});
