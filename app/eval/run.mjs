// Eval of the text steps with real models: time, cost and what passes the gates. Pictures and video are stand-ins: nothing is drawn or filmed.
// Run: node --env-file=.env eval/run.mjs <label> [how many]     Stops starting products once MAX_EVAL_USD (default 1) is spent.
import { readFileSync, writeFileSync, mkdirSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStudio } from '../lib/studio.mjs';
import { createAgents } from '../lib/agents.mjs';
import { createJev } from '../lib/jev.mjs';
import { newPerson } from '../lib/persona.mjs';

const key = process.env.OPENROUTER_API_KEY;
if (!key) throw new Error('OPENROUTER_API_KEY is not set.');
const label = process.argv[2] ?? 'run', many = Number(process.argv[3] ?? 20), budget = Number(process.env.MAX_EVAL_USD ?? 1);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const photo = `data:image/png;base64,${png.toString('base64')}`;
const rows = JSON.parse(readFileSync(new URL('products.json', import.meta.url))).slice(0, many);
let spent = 0;

async function one([type, language, name, fact, size, price], n) {
  const calls = [], dir = mkdtempSync(join(tmpdir(), 'ugc-eval-'));
  // Every model call is timed and priced where it leaves. The stand-in photo is not sent: it shows nothing to judge.
  const timed = async (url, init) => {
    const body = JSON.parse(init.body), worker = body.response_format?.json_schema?.name ?? 'jev';
    for (const m of body.messages ?? []) if (Array.isArray(m.content)) m.content = m.content.filter((c) => c.type === 'text');
    const at = Date.now();
    const res = await fetch(url, { ...init, body: JSON.stringify(body) });
    const json = await res.clone().json().catch(() => null), usd = json?.usage?.cost ?? 0;
    spent += usd;
    calls.push({ worker, model: body.model, ms: Date.now() - at, usd, status: res.status });
    return res;
  };
  const real = createAgents(key, timed);
  const refused = [];
  const agents = { ...real, lines: (x) => { refused.push(...(x.problems ?? [])); return real.lines(x); }, direct: async (x) => ({ ...(await real.direct({ ...x, images: [] })), photo_shows_product: true }) };
  const media = { sheet: async () => ({ bytes: png, cost: 0 }), submit: async () => { throw new Error('the eval never films'); } };
  const studio = createStudio({ dir, agents, media, jev: createJev(key, timed), persona: newPerson, cap: 1000 });
  const row = { n, type, language, name, calls, refused };
  try {
    const start = Date.now();
    const job = studio.create({ type: 'auto', angles: true, confirmed: true, product: { name, fact, size, price, language }, photos: { product: [photo] } });
    await studio.run(job.id);
    row.anglesMs = Date.now() - start;
    if (job.direct?.status !== 'ready') throw new Error(job.direct?.error ?? job.brief.error ?? `no angles: ${job.direct?.status}`);
    row.angles = job.direct.concepts.map((c) => ({ angle: c.angle, line: c.line, problems: c.problems }));
    const picked = Date.now();
    await studio.pick(job.id, { angles: [0], seconds: 6 }).done;
    row.scriptMs = Date.now() - picked;
    row.script = { status: job.script.status, violations: job.script.violations ?? [], notes: job.script.notes ?? [] };
    row.unresolved = job.direct.unresolved;
  } catch (e) { row.error = e.message; }
  await new Promise((r) => setTimeout(r, 500)); // lessons are written after the script, without being waited for
  rmSync(dir, { recursive: true, force: true });
  return row;
}

const done = [];
let at = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (at < rows.length && spent < budget) { const i = at++; done.push(await one(rows[i], i + 1)); }
}));
done.sort((a, b) => a.n - b.n);

const median = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : 0);
const ok = done.filter((r) => !r.error), angles = ok.flatMap((r) => r.angles);
const workers = {};
for (const c of done.flatMap((r) => r.calls)) (workers[`${c.worker} (${c.model})`] ??= []).push(c);
const summary = {
  label, products: done.length, errors: done.length - ok.length,
  secondsToAngles: median(ok.map((r) => r.anglesMs)) / 1000, secondsToScript: median(ok.map((r) => r.scriptMs)) / 1000,
  usdPerProduct: spent / (done.length || 1), usdTotal: spent,
  anglesWithCleanLine: `${angles.filter((a) => a.line && !a.problems.length).length}/${angles.length}`,
  scriptsReadyToPay: `${ok.filter((r) => r.script.status === 'ready' && !r.script.violations.length).length}/${ok.length}`,
  workers: Object.fromEntries(Object.entries(workers).map(([w, c]) => [w, { calls: c.length, medianSeconds: median(c.map((x) => x.ms)) / 1000, usd: Number(c.reduce((t, x) => t + x.usd, 0).toFixed(5)), failed: c.filter((x) => x.status !== 200).length }])),
};
mkdirSync(new URL('results/', import.meta.url), { recursive: true });
writeFileSync(new URL(`results/${label}.json`, import.meta.url), JSON.stringify({ summary, rows: done }, null, 1));
console.log(JSON.stringify(summary, null, 1));
for (const r of done.filter((x) => x.error)) console.log(r.n, r.name, r.error);
