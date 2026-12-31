// Reference sheets: what reaches the sheet agent, the image model and the video prompt.
// Each test states the CORRECT behaviour. Everything here is local: fake agents, fake fetch, fake media.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newPerson, refuseNote } from '../lib/persona.mjs';
import { lintSheet, cleanSheet, productWords, referenceMap } from '../lib/core.mjs';
import { createStudio } from '../lib/studio.mjs';
import { createAgents, demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';

const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 0]).toString('base64')}`;
const last = (list) => list[list.length - 1];
const person = (input) => newPerson({ pick: last, age: () => 30, ...input }).description;

/** The real studio with stand-ins that record what each step was handed. */
async function drive(input, { sheet, direct, persona = newPerson } = {}) {
  const seen = { sheets: [], images: [], writer: null };
  const agents = {
    ...demoAgents,
    async direct(a) { return direct ?? demoAgents.direct(a); },
    async sheet(a) { seen.sheets.push(a); return sheet?.(a) ?? demoAgents.sheet(a); },
    async write(a) { seen.writer = a; return demoAgents.write(a); },
  };
  const media = { ...demoMedia, async sheet(a) { seen.images.push(a); return demoMedia.sheet(a); } };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'sheets-')), agents, media, persona });
  const job = studio.create({ type: 'jewelry', description: 'A silver necklace', product: { name: 'necklace' }, photos: { product: [png] }, ...input });
  await studio.run(job.id);
  return { job, ...seen };
}

/** The real agents with a fake fetch, so the exact messages can be read. */
function messages() {
  const calls = [];
  const agents = createAgents('k', async (url, o) => {
    const b = JSON.parse(o.body), worker = b.response_format.json_schema.name, { schema } = b.response_format.json_schema;
    calls.push({ worker, system: b.messages[0].content, user: last(b.messages[1].content).text });
    const answer = {
      orchestrator: { photo_shows_product: true, insight: 'n', options: [{ idea: 'i', line: 'l', tone: 'excited', preset: schema.properties.options?.items.properties.preset.enum[0] }], use: 'lifts it', place: 'kitchen', place_words: '', unresolved: [] },
      character: { prompt: 'p' },
    }[worker];
    return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: JSON.stringify(answer) } }] }) };
  });
  return { agents, calls };
}

// ---------- the product's name must not delete the room or the person ----------
const ROOM = 'A lived in kitchen with a wooden table by the window. Light falls from the left on a plain wall. A black iron shelf holds two clay bowls.';
const NAMES = ['Kitchen knife', 'Wall clock', 'Table lamp', 'Light blue dress', 'Window cleaner', 'Black kettle', 'Wooden spoon', 'Lampe de table'];

test('the words of a product name do not delete the room from the place sheet', async () => {
  for (const name of NAMES) {
    const { job } = await drive({ description: name, product: { name } }, { sheet: ({ kind }) => (kind === 'environment' ? { prompt: ROOM, layout: 'A room.' } : null) });
    const drawn = job.sheets.environment.prompt ?? `(failed: ${job.sheets.environment.error})`;
    for (const word of ['kitchen', 'window', 'left', 'shelf']) assert.ok(drawn.includes(word), `${name}: "${word}" is gone, drawn: ${drawn}`);
  }
});

test('the product itself is still kept out of the sheet', () => {
  for (const [name, said] of [['Kitchen knife', 'A knife lies on the board.'], ['Table lamp', 'A lamp stands in the corner.']])
    assert.notDeepEqual(lintSheet(said, productWords(name), 2500, true), [], said);
});

// ---------- the empty-place check ----------
const FURNITURE = ['A hand-woven rug by the window.', 'Hand-painted tiles behind the sink.', 'A chest of drawers on the right.', 'A shelf at shoulder height holds two jars.', 'A man-made stone counter.', 'A hand towel hangs from a hook.', 'A mirror leans on the wall.', 'A clay jug on the sill.'];

test('ordinary furniture is not mistaken for a person', async () => {
  await fc.assert(fc.property(fc.subarray(FURNITURE, { minLength: 1 }), (list) => {
    assert.deepEqual(lintSheet(list.join(' '), [], 2500, true), [], list.join(' '));
  }), { numRuns: 100 });
});

test('a person in the place sheet is caught, however they are called', () => {
  for (const who of ['A girl sits at the table.', 'Someone stands by the door.', 'A lady waits near the window.', 'A model leans on the counter.', 'A woman sits on the stool.'])
    assert.notDeepEqual(lintSheet(who, [], 2500, true), [], who);
});

test('things named as absent are caught in their usual wordings, and plain descriptions pass', () => {
  for (const bad of ['No other jewellery.', 'Without any jewellery.', 'Nobody in the room.', 'No jewellery.']) assert.notDeepEqual(lintSheet(bad), [], bad);
  for (const fine of ['A plain rug.', 'A wall with no pattern.', 'Bare earlobes and bare neck.']) assert.deepEqual(lintSheet(fine), [], fine);
});

test('cutting bad clauses leaves the numbers of the other clauses alone', async () => {
  await fc.assert(fc.property(fc.constantFrom('A table 1,5 m wide', 'Une table de 2,5 m', 'One image in 16:9', 'A rug 1.5 m long', 'Cups at 10:30 on a dial'), (clause) => {
    assert.ok(cleanSheet(`${clause}. No people.`, [], 2500, true).includes(clause), cleanSheet(`${clause}. No people.`, [], 2500, true));
  }));
});

// ---------- the shop's wish about who appears ----------
test('the shop\'s main wish decides who is drawn', async () => {
  for (const [direction, expected] of [['A man presents it to the camera', /adult man/], ['un homme le porte', /adult man/], ['بغيت راجل يلبسها', /adult man/], ['a woman wearing a hijab presents it', /hijab/]]) {
    for (let i = 0; i < 6; i++) {
      const { job } = await drive({ direction });
      assert.match(job.sheets.character.prompt, expected, direction);
    }
  }
});

test('the shop\'s main wish reaches the place sheet', async () => {
  const wish = 'filmed on my rooftop terrace';
  const { sheets } = await drive({ direction: wish });
  assert.ok(sheets.some((s) => s.kind === 'environment' && `${s.note} ${s.setting}`.includes(wish)), JSON.stringify(sheets.map((s) => [s.note, s.setting])));
});

test('the orchestrator is told the chosen place and the notes, so its idea can agree with the sheets', async () => {
  const { agents, calls } = messages();
  await agents.direct({ images: [], job: { type: 'jewelry', seconds: 4, aspect: '9:16', direction: '', place: 'kitchen', notes: { character: 'a man with a beard', environment: 'blue tiles' }, choices: {}, product: { name: 'ring', description: 'a ring' } } });
  for (const word of [/kitchen/i, /blue tiles/, /man with a beard/]) assert.match(calls[0].user, word);
});

const FILLER = ['', 'please', 'in my shop', 'smiling', 'by the window', 'بغيت', 'svp'];
test('the usual ways of saying who it is are understood', async () => {
  const men = ['الراجل', 'واحد الراجل', 'with a beard', 'avec une barbe', 'a gentleman', 'my grandfather'];
  const women = ['المرأة', 'لمرا', 'البنت', 'محجبة', 'wearing a hijab', 'une dame', 'my grandmother', 'voilée'];
  await fc.assert(fc.property(fc.constantFrom(...men.map((w) => [w, 'man']), ...women.map((w) => [w, 'woman'])), fc.constantFrom(...FILLER), ([words, sex], filler) => {
    const note = `${filler} ${words}`.trim();
    // Both ends of the random pick, so luck cannot pass it.
    for (const pick of [(l) => l[0], last]) assert.match(newPerson({ note, pick, age: () => 30 }).description, new RegExp(`adult ${sex} `), note);
  }), { numRuns: 300 });
});

test('choosing a hijab gives a woman who wears one', () => {
  for (const pick of [(l) => l[0], last]) {
    const said = newPerson({ choices: { head: 'hijab' }, product: 'leather wallet', pick, age: () => 30 }).description;
    assert.match(said, /adult woman .*hijab/, said);
  }
});

test('an innocent note does not remove the hair or the clothes', async () => {
  const innocent = ['sitting on a chair', 'devant la porte du magasin', 'elle porte le produit', 'near the old building', 'my email address is on the box', 'smiling a lot', 'en boutique'];
  await fc.assert(fc.property(fc.constantFrom(...innocent), (note) => {
    const said = person({ note, choices: { sex: 'woman', head: '' } });
    assert.match(said, /hair|hijab|bob|bun/, said);
    assert.match(said, /Wears /, said);
  }), { numRuns: 100 });
});

test('the description never says bare ears or neck for a covered head', async () => {
  await fc.assert(fc.property(fc.constantFrom('', 'ring', 'mug', 'bag'), (product) => {
    const said = person({ product, choices: { sex: 'woman', head: 'hijab' } });
    assert.doesNotMatch(said, /Bare ears|Bare[^.]*\bneck\b/, said);
  }));
});

test('a note that contradicts a chosen button does not claim to win over it', () => {
  for (const [choices, note] of [[{ sex: 'man' }, 'a woman'], [{ head: 'hair', sex: 'woman' }, 'with a hijab'], [{ outfit: 'traditional' }, 'wearing a white shirt']]) {
    const said = person({ choices, note });
    assert.ok(!(said.includes(note) && /wins over any detail above except age/.test(said)), said);
  }
});

test('a wish that mentions the product or a praising word is not thrown away', async () => {
  for (const [name, note, kept] of [
    ['Collier en argent', 'une femme qui porte le collier', /femme/],
    ['Silver ring', 'a woman wearing the ring, short hair', /woman wearing/],
    ['mug', 'a beautiful woman with curly hair', /curly hair/],
    ['Hand cream', 'a man in a cream sweater', /man in a/],
  ]) {
    const { job } = await drive({ description: name, product: { name }, notes: { character: note } });
    assert.match(job.sheets.character.prompt, kept, `${name} / ${note}`);
  }
});

test('the person sheet prompt has clean punctuation', async () => {
  const { job } = await drive({ notes: { character: 'short curly hair' } });
  assert.doesNotMatch(job.sheets.character.prompt, /(?<!\.)\.\.(?!\.)/);
});

// ---------- the adults-only check ----------
test('how long a shop has existed, a warranty or a colour is not a child', async () => {
  const fine = ['Our 10 year anniversary', '1 year warranty', '2 ans garantie', 'il y a 3 ans que nous ouvrons', 'depuis 5 ans', 'shop open for 12 years', 'a baby blue wall', 'baby pink background', 'no minor scratches on it'];
  await fc.assert(fc.property(fc.constantFrom(...fine), (words) => assert.equal(refuseNote(words), '', words)), { numRuns: 200 });
});

test('a minor is refused in short and school wordings too', () => {
  for (const words of ['a 17 yr old', 'age: 16', 'une lycéenne', 'a high school student', 'une collégienne']) assert.notEqual(refuseNote(words), '', words);
});

// ---------- from the sheets to the writer and the video prompt ----------
test('the layout handed to the writer describes the room only', async () => {
  const { job } = await drive({}, { sheet: ({ kind }) => (kind === 'environment' ? { prompt: 'A plain room.', layout: 'Room 3 m by 3 m. Person seated on a stool, wearing a charcoal top. Camera held 200 cm in front.' } : null) });
  assert.doesNotMatch(job.sheets.environment.layout, /Person|wearing|Camera/);
});

test('a long layout is cut on a whole sentence', async () => {
  const layout = 'A small oak stool stands near the wall. '.repeat(50);
  const { job } = await drive({}, { sheet: ({ kind }) => (kind === 'environment' ? { prompt: 'A plain room.', layout } : null) });
  assert.match(job.sheets.environment.layout, /\.$/, job.sheets.environment.layout.slice(-30));
});

test('picture tags of the place photos do not reach the writer, where @Image1 is the product', async () => {
  const { writer } = await drive({ photos: { product: [png], environment: [png] } }, { sheet: ({ kind }) => (kind === 'environment' ? { prompt: 'Keep exactly the room of @Image1.', layout: 'A room.' } : null) });
  assert.doesNotMatch(writer.job.sheets.environment.prompt, /@Image\d/);
});

test('the writer gets the person, not the instructions for drawing the sheet', async () => {
  const { writer } = await drive({});
  assert.doesNotMatch(writer.job.sheets.character.prompt, /85 mm|iPhone photo|light wall|three panels/);
});

test('a hands-only sheet is not announced as giving a face', () => {
  const said = referenceMap([{ role: 'product' }, { role: 'character' }], 'hands_only');
  assert.doesNotMatch(said, /face/, said);
});

test('the sheet agent is not asked to write a word it is told never to use', async () => {
  const { agents, calls } = messages();
  await agents.sheet({ kind: 'character', who: 'person', typeId: 'jewelry', product: { name: 'ring' }, images: [], note: '' });
  const { system } = calls[0];
  if (/Use [^\n]*\bstudio\b/.test(system)) assert.doesNotMatch(system, /grey studio backdrop/);
});

test('the place picture is asked for as plain photos, with nothing that comes back drawn as a title or an arrow', async () => {
  const { newPlace, PLACES } = await import('../lib/places.mjs');
  for (const place of Object.keys(PLACES)) for (const type of ['talking_creator', 'hands_only']) assert.doesNotMatch(newPlace({ place, type }).prompt, /reference|panel|filming|\d+ ?(cm|m)\b|label|\btext\b/i, place);
});

test('everyone is drawn Mediterranean North African', async () => {
  const { job } = await drive({ product: { name: 'necklace', language: 'Moroccan Darija' } });
  assert.match(job.sheets.character.prompt, /^Invented Mediterranean North African adult/);
});
