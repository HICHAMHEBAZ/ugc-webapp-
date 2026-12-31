import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { demoAgents } from '../lib/agents.mjs';
import { demoMedia } from '../lib/media.mjs';
import { merge, SEED, MAX_LESSONS, workerOf } from '../lib/lessons.mjs';

const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').toString('base64');
const options = [{ line: 'Discover the ultimate serum today.', how: 'bright' }, { line: 'My nose shines by noon, every single day. You know that look? This one cuts the oil, and it lives right by the sink all day.', how: 'flat, at the mirror' }, { line: 'Shiny again before lunch? Yeah. This one takes down the oil, that is the whole point of this little bottle, nothing fancy at all, really.', how: 'a sigh' }];

async function make({ jev = null, lineAnswer = options } = {}) {
  const asked = [];
  const agents = {
    ...demoAgents,
    async brief() { return { name: 'Serum', fact: 'reduces excess oil', size: '', price: '', language: 'English', type: 'talking_creator', care: true }; },
    async lines(input) { asked.push(input); return { options: structuredClone(lineAnswer) }; },
    async write(input) { return { ...(await demoAgents.write(input)), spoken_line: 'Something else the writer made up.' }; },
  };
  const studio = createStudio({ dir: mkdtempSync(join(tmpdir(), 'lines-')), agents, media: demoMedia, jev });
  const job = studio.create({ type: 'talking_creator', description: 'Serum that reduces excess oil.', photos: { product: [png] }, seconds: 10 });
  await studio.run(job.id);
  const out = studio.get(job.id);
  assert.equal(out.script.status, 'ready', JSON.stringify([out.brief, out.direct?.status, out.sheets, out.script]));
  return { studio, job: out, asked };
}

test('an advert line is refused and the video says a checked line, not the writer\'s own', async () => {
  const { job } = await make();
  assert.ok(job.lines.options[0].problems.length);
  assert.equal(job.lines.chosen, 1);
  assert.match(job.script.prompt, /My nose shines by noon/);
  assert.doesNotMatch(job.script.prompt, /Something else|ultimate/);
});

test('Jev picks among the clean lines and the shop can pick another', async () => {
  const jev = { async pickPattern() { return null; }, async guard() { return []; }, async pickLine(state, lines) { assert.equal(lines.length, 2); return 1; } };
  const { studio, job, asked } = await make({ jev });
  assert.equal(job.lines.chosen, 2);
  assert.equal(job.lines.by, 'Jev');
  assert.throws(() => studio.useLine(job.id, 0));
  await studio.useLine(job.id, 1).done;
  assert.equal(job.lines.by, 'you');
  assert.match(job.script.prompt, /My nose shines/);
  assert.equal(asked.length, 1, 'picking another line pays for no new lines');
});

test('when no line passes, the video writer writes its own', async () => {
  const { job, asked } = await make({ lineAnswer: [options[0]] });
  assert.equal(job.lines.chosen, null);
  assert.equal(asked.length, 2);
  assert.match(job.script.prompt, /Something else/);
});

test('each worker keeps its own lessons and its own limit', () => {
  let n = 0;
  const id = () => `x${n++}`;
  let all = merge(SEED, Array.from({ length: 30 }, (_, i) => `line rule number ${i}`), id, 'line');
  assert.equal(all.filter((l) => workerOf(l) === 'line').length, MAX_LESSONS);
  assert.equal(all.filter((l) => workerOf(l) === 'video').length, SEED.length);
});

test('words that passed the claim check are not judged twice, words that did not are read in the script', async () => {
  const read = [];
  const jev = { async guard(_, prompt) { read.push(prompt); return []; }, async pickLine() { return 0; } };
  const { studio, job } = await make({ jev });
  const said = job.lines.options[job.lines.chosen].line;
  assert.ok(read.slice(0, -1).some((p) => p.includes(said)), 'the line was read alone');
  assert.ok(!read.at(-1).includes(said) && /the approved words/.test(read.at(-1)) && /AMBIENT/.test(read.at(-1)), 'the rest of the script is still read');
  await studio.writeScript(job.id, job.script.prompt.replace(/ Says: "[^"]*"/g, '').replace(/^([\d.]+s to .*)$/m, (l) => `${l} Says: "This little bottle is made of gold."`)).done;
  assert.match(read.at(-1), /made of gold/);
  await studio.setFacts(job.id, { fact: 'Fired twice' }).done;
  assert.ok(read.slice(-3).some((p) => /^The presenter says/.test(p)), 'other facts, so the words are read again');
});
