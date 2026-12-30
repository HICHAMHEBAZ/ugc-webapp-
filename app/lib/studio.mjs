// The orchestrator: plain code that runs the agents, holds job state and guards every paid call.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import * as core from './core.mjs';
import { CHOICES, cleanChoices, choiceWords, refuseNote, showsChild } from './persona.mjs';
import { TYPES } from './types.mjs';
import { BANK, candidatesFor } from './bank.mjs';
import * as learned from './lessons.mjs';
import { narrow } from './charters.mjs';
import { runDag } from './orchestrator.mjs';
import { isDarija, checkDarija, spell } from './darija.mjs';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
const fail = (status, message) => Object.assign(new Error(message), { status });
const id = (n = 6) => randomBytes(n).toString('hex');
// Only text and numbers count: a request body can hold an object that throws when turned into a string.
const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().slice(0, max);
// Styles that film another part of the body than the piece is worn on.
const WRONG_FOR = {
  necklace: ['gem-wrist-rotate', 'gem-folded-ring', 'gem-hair-tuck', 'gem-profile-look'],
  ring: ['gem-hand-to-collar', 'gem-hair-tuck', 'gem-profile-look'],
  earrings: ['gem-wrist-rotate', 'gem-folded-ring', 'gem-hand-to-collar'],
  bracelet: ['gem-folded-ring', 'gem-hair-tuck', 'gem-profile-look', 'gem-hand-to-collar'],
};
const NO_CUTS = /\bcuts?\b(?!\s+(?:of|out)\b)|\bcutting\b(?!\s+board)|\b(?:one|a single) (?:continuous|unbroken|single)?\s*(?:take|shot)\b|\bchang\w+ (?:the )?(?:camera )?angle\b/i;
const FRAMES = /\bframe[ds]?\b|\bframing\b|chin to|upper chest|close-?up/i;

/** What a code may use for each of its videos: pictures drawn, and scripts written. */
export const TRIES = { draws: 8, writes: 20 };

export function createStudio({ dir, agents, media, jev = null, cap = 5, character = null, persona = null, pollMs = 5000, maxPolls = 240, durable = async () => {} }) {
  const jobsDir = join(dir, 'jobs');
  mkdirSync(jobsDir, { recursive: true });
  const writeJson = (file, value) => { writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1)); renameSync(`${file}.tmp`, file); };
  const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
  const ledgerFile = join(dir, 'spend.json');
  let ledger = readJson(ledgerFile, []);
  const setLedger = (l) => { ledger = l; writeJson(ledgerFile, l); };
  const jobs = new Map();
  // Each key has its own list: what one shop rejects must not steer another shop's scripts.
  const ownerTag = (owner) => createHash('sha256').update(String(owner)).digest('hex').slice(0, 16);
  const lessonsFile = (owner) => join(dir, owner ? `lessons-${ownerTag(owner)}.json` : 'lessons.json');
  const lists = new Map();
  const lessonsOf = (owner = null) => lists.get(owner) ?? readJson(lessonsFile(owner), learned.SEED);
  const setLessons = (owner, l) => { lists.set(owner, l); writeJson(lessonsFile(owner), l); };
  const taught = new Set(), teaching = new Map();
  /**
   * Best effort: a failed lesson never fails a job, and no script waits for one. The same mistake is taught once, or it
   * floods the list: it is marked before the call, and one owner's lessons run one after another so each sees the last.
   */
  function learn(mistakes, owner, worker = 'video') {
    const tag = (f) => `${owner} ${worker} ${f}`;
    const failures = [...new Set(mistakes)].filter((f) => !taught.has(tag(f)));
    if (!failures.length) return;
    for (const f of failures) taught.add(tag(f));
    teaching.set(owner, (teaching.get(owner) ?? Promise.resolve()).then(() => teach(failures, owner, worker)).catch((e) => {
      for (const f of failures) taught.delete(tag(f));
      console.error('learn', e.message);
    }));
  }
  async function teach(failures, owner, worker) {
    const { rules } = await agents.learn({ failures, lessons: lessonsOf(owner).filter((l) => learned.workerOf(l) === worker).map((l) => l.rule) });
    setLessons(owner, learned.merge(lessonsOf(owner), rules, () => id(4), worker));
  }

  // Lines of videos the shop liked. They steer the wording of that shop's next lines and nobody else's.
  const approvedFile = (owner) => join(dir, owner ? `approved-lines-${ownerTag(owner)}.json` : 'approved-lines.json');
  const sameLanguage = (a, b) => (isDarija(a) ? isDarija(b) : String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase());
  const approvedFor = (job) => readJson(approvedFile(job.owner), []).filter((l) => sameLanguage(l.language, job.product.language)).map((l) => l.line);
  function rateLine(job, good) {
    // What the finished video says, not the script in hand, which may be newer.
    const line = job.video.said, language = job.product.language;
    if (!line) return;
    const all = readJson(approvedFile(job.owner), []), others = all.filter((l) => l.line !== line);
    if (!good && others.length === all.length) return;
    const mine = [...others.filter((l) => sameLanguage(l.language, language)), ...(good ? [{ line, language }] : [])].slice(-12);
    writeJson(approvedFile(job.owner), [...others.filter((l) => !sameLanguage(l.language, language)), ...mine]);
  }

  // The person a shop wants to see again: one for faces and one for hands, per key.
  const peopleDir = join(dir, 'people');
  mkdirSync(peopleDir, { recursive: true });
  const personFile = (owner, who, ext = 'json') => join(peopleDir, `${ownerTag(owner ?? '')}-${who}.${ext}`);
  const savedPerson = (owner, who) => readJson(personFile(owner, who), null);
  const save = (job) => writeJson(join(jobsDir, job.id, 'job.json'), job);
  const path = (job, file) => join(jobsDir, job.id, file);
  const dataUrl = (job, file) => `data:${MIME[file.split('.').pop()]};base64,${readFileSync(path(job, file)).toString('base64')}`;
  const image = (job, file, label) => ({ label, mime: MIME[file.split('.').pop()], data: readFileSync(path(job, file)).toString('base64') });
  const get = (jobId) => jobs.get(jobId) ?? (() => { throw fail(404, 'No such job.'); })();
  const step = (job, event) => {
    const to = core.next(job.video.status, event);
    if (!to) throw fail(409, `The video is ${job.video.status}; that action is not possible now.`);
    job.video.status = to;
    // No video came out of it, so the code gets its use back, also when the app was restarted in between.
    // An unknown outcome keeps it until "Check again" says it failed or the person gives up on it.
    const code = job.video.code;
    if (code && (to === 'failed' || event === 'acknowledge')) { delete job.video.code; save(job); codes?.back(code); }
  };
  // The access keys, when the server has them: their limits, and how to give a video back.
  let codes = null;
  const busy = (job) => job.video.status === 'submitting' || job.video.status === 'rendering';

  function store(job, prefix, bytes, ext) {
    const file = `${prefix}-${id(4)}.${ext}`;
    writeFileSync(path(job, file), bytes);
    return file;
  }

  function decode(list, max, name) {
    if (!Array.isArray(list) || list.length > max) throw fail(400, `${name}: at most ${max} photos.`);
    return list.map((url) => {
      const bytes = Buffer.from(text(url, Infinity).replace(/^data:[^,]*,/, ''), 'base64');
      const ext = core.imageExt(bytes);
      if (!ext || bytes.length > 8_000_000) throw fail(400, `${name}: use JPG, PNG or WebP under 8 MB.`);
      return { bytes, ext };
    });
  }

  function create(input, owner = null) {
    if (input?.seconds != null && !['number', 'string'].includes(typeof input.seconds)) throw fail(400, 'Choose a length in seconds.');
    const given = input?.type && input.type !== 'auto' ? input.type : null;
    if (given && (typeof given !== 'string' || !Object.hasOwn(TYPES, given))) throw fail(400, 'Unknown video type.');
    const product = {
      description: text(input?.description, 3000), name: text(input?.product?.name, 160), fact: text(input?.product?.fact, 300),
      size: text(input?.product?.size, 60), price: text(input?.product?.price, 40), language: text(input?.product?.language, 60),
    };
    if (!product.description && !product.name) throw fail(400, 'Paste the product description.');
    if (!input.photos?.product?.length) throw fail(400, 'Add a photo of the product: the video copies it from the photo.');
    const photos = {
      product: decode(input.photos?.product ?? [], core.MAX_PRODUCT_PHOTOS, 'Product'),
      character: decode(input.photos?.character ?? [], core.MAX_SIDE_PHOTOS, 'Model'),
      environment: decode(input.photos?.environment ?? [], core.MAX_SIDE_PHOTOS, 'Place'),
    };
    const note = text(input.notes?.character, 400);
    for (const words of [note, text(input.notes?.environment, 400), text(input.direction, 400)]) if (refuseNote(words)) throw fail(400, refuseNote(words));
    const place = typeof input.place === 'string' && Object.hasOwn(CHOICES.place, input.place) ? input.place : null;
    const say = text(input.say, core.MAX_SPOKEN);
    const limit = core.spokenLimit(core.clampSeconds(input.seconds ?? core.DEFAULT_SECONDS));
    if (core.wordCount(say) > limit) throw fail(400, `What they say: at most ${limit} words for this length.`);
    if (core.badText(say)) throw fail(400, 'What they say: remove the double punctuation or the repeated sentence.');
    const job = {
      id: id(), createdAt: new Date().toISOString(), owner, type: given, wantedSeconds: input.seconds ?? null, seconds: null, aspect: core.clampAspect(input.aspect),
      product, direction: text(input.direction, 400),
      notes: { character: note, environment: text(input.notes?.environment, 400) },
      choices: cleanChoices(input.presenter), place, camera: Object.hasOwn(core.CAMERA, input.camera) ? input.camera : 'auto', reuse: input.reuse === true, say,
      photos: {}, sheets: {}, brief: { status: 'none' }, script: { status: 'none' }, video: { status: 'idle' }, feedback: null,
    };
    // Refused before anything is saved. The kind of video may not be known yet: then only the place is counted here, and run() counts again.
    const person = given && TYPES[given].who !== 'none' && !character && !(job.reuse && savedPerson(owner, TYPES[given].who));
    affordable({ ...job, photos, seconds: core.clampSeconds(job.wantedSeconds ?? core.DEFAULT_SECONDS) }, person ? ['character', 'environment'] : ['environment']);
    mkdirSync(join(jobsDir, job.id));
    for (const [group, list] of Object.entries(photos)) job.photos[group] = list.map((p) => store(job, group, p.bytes, p.ext));
    if (given && product.name) prepare(job, given);
    jobs.set(job.id, job);
    save(job);
    return job;
  }

  const sheetPrice = (job, kind) => (media.demo ? 0 : core.sheetPrice(kind === 'environment' ? job.photos.environment.length : 0));
  const filmPrice = (job) => (media.demo ? 0 : core.videoPrice(job.seconds));
  /** Pictures with no money left for their video are money lost, so both must fit before the first is drawn. */
  function affordable(job, kinds) {
    const need = kinds.reduce((t, k) => t + sheetPrice(job, k), filmPrice(job)), used = core.spent(ledger);
    if (Math.round((used + need) * 100) / 100 > cap) throw fail(402, `Spending cap: this video needs about $${need.toFixed(2)} and $${used} of $${cap} is used. Raise MAX_SPEND_USD in .env.`);
  }

  function prepare(job, typeId) {
    const type = TYPES[typeId];
    job.type = typeId;
    job.seconds = core.clampSeconds(job.wantedSeconds ?? core.DEFAULT_SECONDS);
    job.product.language ||= 'English';
    job.sheets = { ...(type.who === 'none' ? {} : { character: { status: 'none' } }), environment: { status: 'none' } };
    if (character && job.sheets.character) {
      // A ready-made character: nothing to draw or pay for.
      job.sheets.character = { status: 'ready', preset: true, file: store(job, 'character', readFileSync(character.file), 'jpg'), prompt: character.description };
    }
    const kept = job.reuse && job.sheets.character?.status === 'none' ? savedPerson(job.owner, type.who) : null;
    if (kept) job.sheets.character = { status: 'ready', saved: true, file: store(job, 'character', readFileSync(personFile(job.owner, type.who, kept.ext)), kept.ext), prompt: kept.prompt };
    job.brief = { status: 'ready' };
    job.direct = { status: 'none' };
  }

  /** Reads the description, picks the video type (Jev when there is a key), and fills what the shop did not say. */
  async function readBrief(job) {
    job.brief = { status: 'working' };
    save(job);
    try {
      const images = job.photos.product.map((f, i) => image(job, f, `Product photo ${i + 1}`));
      const found = await agents.brief({ description: job.product.description, images });
      for (const k of ['name', 'fact', 'size', 'price', 'language']) job.product[k] ||= text(found[k], 300);
      job.product.name ||= core.fit(job.product.description, 60);
      job.product.care = found.care === true;
      let picked = job.type, by = 'you';
      if (!picked && jev) { picked = await jev.pickType(job.product.description).catch(() => null); by = 'Jev'; }
      if (!picked) { picked = Object.hasOwn(TYPES, found.type) ? found.type : 'hands_only'; by = 'DeepSeek'; }
      prepare(job, picked);
      job.brief.pickedBy = by;
      job.brief.photoProblem = text(found.photo_problem, 160);
    } catch (e) {
      job.brief = { status: 'failed', error: e.message };
    }
    save(job);
  }

  /** What Jev is told about the video, the same at the first choice and at every "Try another". */
  const videoState = (job) => [
    job.product.description || job.product.name,
    job.direction ? `The shop asks: ${job.direction}` : '',
    job.place ? `Place: ${CHOICES.place[job.place]}` : '',
    job.notes.environment ? `About the place: ${job.notes.environment}` : '',
    [choiceWords(job.choices, job.type), job.notes.character].filter(Boolean).join('. '),
    `The video lasts ${job.seconds} seconds${core.isMultiShot(job.seconds) ? `, ${core.SHOTS} shots joined by cuts` : ', one unbroken take'}.`,
  ].filter(Boolean).join('\n');

  const BACK_VIEW = 'wear-half-turn';
  /** The bank's styles for this job: a style for the wrist is no use to a necklace. */
  function patternsFor(job) {
    const all = candidatesFor(job.type), wrong = WRONG_FOR[core.jewelPiece(job)] ?? [];
    // The back of a garment can only be shown when a second photo says what it looks like.
    const fitting = all.filter((e) => !wrong.includes(e.id) && (e.id !== BACK_VIEW || job.photos.product.length > 1));
    return fitting.length >= 2 ? fitting : all;
  }

  const NO_PRICE = 'No price given, so none is said.', NO_SIZE = 'No size given, so the scale may be wrong.';
  const missing = (product) => [product.price ? '' : NO_PRICE, product.size ? '' : NO_SIZE].filter(Boolean);

  /** The orchestrator agent's plan for this product. If it fails, the fixed charter rules still apply. */
  async function direct(job) {
    job.direct = { status: 'working' };
    save(job);
    const gaps = [
      job.brief.photoProblem ? `Product photo: ${job.brief.photoProblem}` : '',
      job.photos.product.length === 1 ? 'Only one product photo: its other sides will be guessed.' : '',
      ...missing(job.product),
    ];
    delete job.lines;
    let plan = {};
    try {
      const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
      plan = await agents.direct({ job, images, lessons: lessonsFor(job, 'strategy') });
      // A strategy with no human truth is only a list of features: asked for once more.
      if (agents.lines && !text(plan.insight, 300)) plan = await agents.direct({ job, images, lessons: lessonsFor(job, 'strategy'), problems: ['insight was empty. Name what the buyer feels and would not say out loud.'] });
    } catch (e) {
      gaps.unshift(`The orchestrator did not answer (${e.message}), so only the fixed rules apply.`);
    }
    // A concept that makes a promise is dropped before anyone can choose it.
    const proposed = Array.isArray(plan.concepts) ? plan.concepts : [], refused = [];
    const concepts = proposed
      .map((c) => ({ idea: text(c?.idea, 300), hook: text(c?.hook, 200), setting: text(c?.setting, 300), tone: text(c?.tone, 200) }))
      .filter((c, i, all) => c.idea && (c.hook || !all.some((o) => o.hook)))
      .filter((c) => {
        const word = core.riskyWords(`${c.idea} ${c.hook} ${c.tone}`, core.ownWords(job), core.isCare(job));
        const reason = word ? `"${word}" is a promise you need proof for.` : refuseNote(`${c.idea}. ${c.hook}. ${c.tone}`);
        if (reason) refused.push(`An idea was refused: ${reason}`);
        return !reason;
      });
    learn(refused, job.owner, 'strategy');
    if (proposed.length && !concepts.length) gaps.unshift('Every idea proposed made a promise or showed a child, so the video follows the usual action of its format.');
    const state = videoState(job);
    const picked = jev?.pickConcept ? await jev.pickConcept(state, concepts).catch(() => null) : null;
    const chosen = concepts[picked ?? 0] ?? { idea: text(plan.idea, 300), hook: '', setting: '', tone: '' };
    // The pattern is chosen after the concept, so that the two agree. Without an answer the format's own beats are used.
    const pattern = jev ? await jev.pickPattern(`${state}\nThe idea to film: ${chosen.idea}`, patternsFor(job)).catch(() => null) : null;
    job.direct = {
      status: 'ready', ...chosen, concepts,
      insight: text(plan.insight, 300), purpose: Object.fromEntries(['who', 'action', 'proof_shot'].map((k) => [k, text(plan.purpose?.[k], 200)])), ideaBy: picked === null ? null : 'Jev', pattern, patternBy: pattern ? 'Jev' : null, tried: pattern ? [pattern] : [],
      // A sheet shows who and where only, so a sheet rule that names the product is dropped.
      rules: Object.fromEntries(['character', 'environment', 'writer'].map((k) => {
        const r = narrow(plan[k]), words = k === 'writer' ? [] : core.productWords(job.product.name);
        // A sheet is not the video's frame, and a video with cuts cannot be told not to cut.
        const allowed = (x) => (k === 'writer' ? !(core.isMultiShot(job.seconds) && NO_CUTS.test(x)) : !FRAMES.test(x));
        return [k, { do: r.do.filter((x) => allowed(x) && !core.lintSheet(x, words).length), dont: r.dont.filter((x) => allowed(x) && !core.lintSheet(x, words).some((v) => /product/.test(v))) }];
      })),
      photoUnusable: plan.photo_shows_product === false,
      unresolved: [...gaps, ...(Array.isArray(plan.unresolved) ? plan.unresolved.slice(0, 5) : [])].map((g) => text(g, 160)).filter(Boolean),
    };
    save(job);
  }

  /** Everything that comes before the paid video, run in the order the charters ask for. */
  async function run(jobId, kinds) {
    const job = get(jobId);
    if (job.brief.status === 'working' || job.direct?.status === 'working') throw fail(409, 'Already working.');
    if (job.brief.status === 'failed') job.writes = (job.writes ?? 0) + 1; // reading again counts as a try
    if (job.brief.status !== 'ready') await readBrief(job);
    if (job.brief.status !== 'ready') return;
    const drawn = (kinds ?? Object.keys(job.sheets).filter((k) => job.sheets[k].status !== 'ready')).filter((k) => !job.sheets[k]?.preset);
    // A picture that cannot be drawn says why on its own card; it does not take the rest of the work down with it.
    const refused = (k, e) => { const s = job.sheets[k]; if (!s) throw e; if (s.status !== 'working') Object.assign(s, { status: s.file ? 'ready' : 'failed', error: e.message }); save(job); return false; };
    try { if (drawn.length) affordable(job, drawn); }
    catch (e) {
      if (job.direct?.status !== 'ready') job.direct = { status: 'stopped' };
      for (const k of drawn) refused(k, e);
      return;
    }
    const sheetWork = drawn.map((k) => [k, async () => {
      try { await makeSheet(jobId, k).done; } catch (e) { return refused(k, e); }
      return job.sheets[k].status === 'ready' && !job.sheets[k].error;
    }]);
    await runDag({
      // An unusable photo stops everything here, before any image is paid for.
      orchestrator: async () => { if (job.direct?.status !== 'ready') await direct(job); return !job.direct.photoUnusable; },
      // The words need the idea only, so they are written while the pictures are drawn. Without them the writer asks again.
      lines: async () => { await linesFor(job).catch((e) => console.error('lines', e.message)); },
      ...Object.fromEntries(sheetWork),
      writer: async () => { if (!sheetsReady(job)) return false; await writeScript(jobId).done; },
    });
  }

  // Counted from the moment a job is made: its pictures are drawn later, and quick requests must not all slip through.
  const planned = (job) => Math.max(job.draws ?? 0, job.brief.status === 'ready' ? Object.values(job.sheets).filter((s) => !s.saved && !s.preset).length : 2);
  const usedBy = (owner) => [...jobs.values()].filter((j) => j.owner === owner).reduce((t, j) => ({ draws: t.draws + planned(j), writes: t.writes + (j.writes ?? 0) }), { draws: 0, writes: 0 });

  /** Throws when this picture may not be drawn now. */
  function mayDraw(job, kind) {
    const sheet = job.sheets[kind];
    if (!sheet) throw fail(400, 'This video type has no such sheet.');
    if (job.direct?.photoUnusable) throw fail(409, 'The photo does not show the product. Start again with a clear photo of it.');
    if (sheet.status === 'working') throw fail(409, 'That sheet is already being made.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (job.script.status === 'working') throw fail(409, 'Wait for the script to finish.');
    const videos = codes?.limit(job.owner);
    if (videos !== undefined && usedBy(job.owner).draws - planned(job) + Math.max(planned(job), (job.draws ?? 0) + 1) > videos * TRIES.draws) throw fail(403, 'This code has used all its tries.');
  }

  /** One sheet: the sheet agent writes the prompt, Seedream draws it. */
  function makeSheet(jobId, kind) {
    const job = get(jobId);
    const sheet = job.sheets[kind];
    if (sheet?.preset) return { job, done: Promise.resolve() };
    mayDraw(job, kind);
    const photos = job.photos[kind];
    // A model photo is read by the agent only. Seedream never receives it, so the real face cannot be copied.
    const drawFrom = kind === 'environment' ? photos : [];
    const spendId = id();
    setLedger(core.reserve(ledger, spendId, sheetPrice(job, kind), cap));
    job.draws = (job.draws ?? 0) + 1;
    Object.assign(sheet, { status: 'working', error: null });
    // The script was written for the old sheets. It comes back if no new one arrives.
    if (job.script.status === 'ready') job.earlier = { script: job.script, files: files(job) };
    job.script = { status: 'none' };
    save(job);
    const done = (async () => {
      let sent = false;
      try {
        // A place photo says where by itself; otherwise the chosen place leads the shop's words.
        const chosen = kind === 'character' ? choiceWords(job.choices, job.type) : !photos.length && job.place ? `${CHOICES.place[job.place]}` : '';
        const setting = kind === 'environment' && !photos.length && !job.place ? job.direct?.setting || TYPES[job.type].defaults.setting : '';
        const ask = (problems) => agents.sheet({
          kind, who: TYPES[job.type].who, note: [chosen, job.notes[kind], kind === 'environment' && job.direction ? `For the whole video the shop asks (use what concerns the place): ${job.direction}` : ''].filter(Boolean).join('. '), typeId: job.type, product: job.product,
          idea: job.direct?.idea, added: job.direct?.rules?.[kind], problems,
          setting,
          images: photos.map((f, i) => image(job, f, kind === 'environment' ? `Place photo ${i + 1}` : `Model photo ${i + 1}, style guide only`)),
        });
        // Checked before the image is paid for: one retry, then the bad clauses are cut.
        const words = core.productWords(job.product.name);
        const alone = kind === 'environment', max = alone ? 2500 : 1500;
        let prompt, layout, description;
        // A new invented person each time, written by code. A model photo still goes to the agent, as a style guide.
        if (persona && !alone && !photos.length) {
          ({ prompt, description } = persona({ who: TYPES[job.type].who, type: job.type, choices: job.choices, note: core.softNote(job.notes.character), wish: job.direction, product: `${job.product.name} ${job.product.description}` }));
        } else {
          ({ prompt, layout } = await ask([]));
          const problems = [...core.lintSheet(prompt, words, max, alone), ...(showsChild(prompt) ? ['Describe adults only, 20 or older.'] : [])];
          if (problems.length) ({ prompt, layout } = await ask(problems));
          if (core.lintSheet(prompt, words, max, alone).length) prompt = core.cleanSheet(prompt, words, max, alone);
          const left = core.lintSheet(prompt, words, max, alone);
          if (left.length) throw new Error(`The sheet prompt was refused: ${left.join(' ')}`);
          // Added after the checks: a product called "iPhone case" must not refuse the app's own words.
          description = prompt;
          prompt = `${prompt.trim().replace(/(?<![.!?])$/, '.')} ${core.PHOTO_LOOK}`;
        }
        if (showsChild(prompt)) throw new Error('The sheet prompt was refused: it shows a child, and only adults are drawn.');
        // The reservation must outlive a restart before anything is paid for.
        await durable();
        sent = true;
        const out = await media.sheet({ prompt, refs: drawFrom.map((f) => dataUrl(job, f)) });
        const ext = core.imageExt(out.bytes) ?? (media.demo ? 'svg' : null);
        setLedger(core.settle(ledger, spendId, 'spent', out.cost));
        if (!ext) throw new Error('The image came back in a format that cannot be used.');
        // The writer reads these: it gets the person rather than the drawing instructions, and no tags of the place photos.
        const untagged = (v) => String(v ?? '').replace(/@Image\d+/g, 'the place photo');
        Object.assign(sheet, { status: 'ready', saved: false, file: store(job, kind, out.bytes, ext), prompt: untagged(description ?? prompt), layout: core.roomOnly(untagged(layout)), setting });
      } catch (e) {
        const entry = ledger.find((x) => x.id === spendId);
        if (entry?.status === 'reserved') setLedger(core.settle(ledger, spendId, sent && e.maybeBilled ? 'spent' : 'released'));
        // The picture in hand was paid for: it stays.
        Object.assign(sheet, { status: sheet.file ? 'ready' : 'failed', error: e.message });
        bringBack(job);
      }
      save(job);
    })();
    return { job, done };
  }

  const files = (job) => core.references(job).map((r) => r.file).join();
  /** The script set aside for a redraw, when the pictures are still the ones it was written for. */
  function bringBack(job) {
    if (job.script.status === 'none' && sheetsReady(job) && job.earlier?.files === files(job)) { job.script = job.earlier.script; delete job.earlier; }
  }

  const sheetsReady = (job) => job.brief.status === 'ready' && Object.values(job.sheets).every((s) => s.status === 'ready');

  // An older lesson that forbids every health or beauty word would silence a care product.
  const lessonsFor = (job, worker = 'video') => lessonsOf(job.owner).filter((l) => learned.workerOf(l) === worker).map((l) => l.rule).filter((r) => !(core.isCare(job) && /\b(health|beauty)\b/i.test(r)));

  const UNCHECKED = 'The claim check did not answer, so this script cannot be paid for yet. Press "Check it again".';
  /** Jev, once more if it does not answer, then the checker agent. With no answer at all nothing passes. */
  async function claims(job, facts, prompt) {
    for (let i = 0; jev && i < 2; i++) {
      try { return { found: await jev.guard(facts, prompt, core.isCare(job)), by: 'Jev' }; }
      catch (e) { console.error('claim check', e.message); }
    }
    try { return { found: (await agents.guard({ job, prompt })).violations, by: media.demo ? 'Demo check' : 'DeepSeek' }; }
    catch (e) { console.error('claim check', e.message); return { found: [], by: null, silent: true }; }
  }

  /** Everything the shop itself stated, so that a price or an offer from its wish is not called invented. */
  const shopText = (job) => [
    job.product.description || JSON.stringify(job.product),
    job.direction ? `The shop also states: ${job.direction}` : '',
    job.confirmed && job.product.fact ? `Main fact: ${job.product.fact}` : '',
    job.product.price ? `Price: ${job.product.price}` : '',
    job.product.size ? `Size: ${job.product.size}` : '',
  ].filter(Boolean).join('\n');

  async function check(job, prompt, typed = false) {
    const hard = core.lint(job, prompt);
    const word = core.riskyWords(prompt, core.ownWords(job), core.isCare(job));
    if (job.direct?.photoUnusable) hard.push('The photo does not show the product. Start again with a clear photo of it.');
    if (word) hard.push(`"${word}" is a promise you need proof for.`);
    if (typed) {
      if (core.wordCount(core.spokenIn(prompt)) > core.spokenLimit(job.seconds)) hard.push(`The sentence is too long to say in ${job.seconds} seconds: at most ${core.spokenLimit(job.seconds)} words.`);
      if (showsChild(prompt, job.product.name)) hard.push('Only adults may be in the video: take the child out of the script.');
    }
    const { found, by, silent = false } = await claims(job, shopText(job), prompt);
    return { violations: [...hard, ...found], by, silent };
  }

  const keyFor = (job, prompt) => core.approvalKey({ prompt, refs: core.references(job), seconds: job.seconds, aspect: job.aspect, take: job.take });
  const scriptOf = (job, prompt, { violations, by, silent }) => ({
    status: 'ready', prompt, violations: silent ? [...violations, UNCHECKED] : violations,
    key: keyFor(job, prompt), checkedBy: by, unchecked: silent, price: filmPrice(job),
  });

  // Words no person says to a friend.
  const AD_SPEAK = /\b(introducing|discover|unleash|elevate|ultimate|premium|revolution\w*|game[- ]changer|say goodbye|say hello|look no further|transform your|must[- ]have|order now)\b|اكتشف|اكتشفي|قولي وداعا|ثورة/i;

  async function lineProblems(job, line) {
    const out = [], limit = core.spokenLimit(job.seconds);
    if (!line) return ['A line is empty.'];
    if (core.wordCount(line) > limit) out.push(`A line has more than ${limit} words.`);
    if (core.badText(line)) out.push('A line has broken punctuation or repeats a sentence.');
    if (AD_SPEAK.test(line)) out.push('A line sounds like an advert: say it the way a person talks.');
    const word = core.riskyWords(line, core.ownWords(job), core.isCare(job));
    if (word) out.push(`"${word}" is a promise you need proof for.`);
    const invented = core.madeUp(line, shopText(job));
    if (invented) out.push(invented);
    if (isDarija(job.product.language)) out.push(...checkDarija(line, job.product.name));
    // The claim check reads the words alone, before anything is written around them. If it is silent, the whole script is still checked.
    if (!out.length && jev) out.push(...(await claims(job, shopText(job), `The presenter says: "${line}"`)).found);
    return out;
  }

  const tooShort = (job, line) => core.wordCount(line) < core.spokenMin(job.seconds);

  const writing = new Map();
  /** The job's lines, written once however many ask for them at the same time. */
  function linesFor(job) {
    if (!TYPES[job.type].spoken || job.say || !agents.lines || job.lines) return Promise.resolve();
    if (!writing.has(job.id)) writing.set(job.id, writeLines(job).finally(() => writing.delete(job.id)));
    return writing.get(job.id);
  }

  /** Three options from the line writer, checked, and one picked. None passing leaves the line to the video writer. */
  async function writeLines(job) {
    let options = [], refused = [];
    // Asked again when nothing passes, or when everything that passes leaves the clip half silent.
    for (let attempt = 0; attempt < 2 && !options.some((o) => !o.problems.length && !tooShort(job, o.line)); attempt++) {
      let found;
      try { found = await agents.lines({ job, lessons: lessonsFor(job, 'line'), problems: refused, approved: approvedFor(job) }); }
      catch (e) { console.error('lines', e.message); break; }
      const answered = await Promise.all((found.options ?? []).slice(0, 3).map(async (o) => {
        const written = text(o?.line, core.MAX_SPOKEN).replace(/["{}\[\]]/g, '');
        const line = isDarija(job.product.language) ? spell(written) : written;
        return { line, how: text(o?.how, 150), problems: await lineProblems(job, line) };
      }));
      const problems = [...new Set(answered.flatMap((o) => o.problems))];
      if (problems.length) learn(problems, job.owner, 'line');
      // A second answer with nothing usable must not throw away a short line that passed.
      if (!options.some((o) => !o.problems.length) || answered.some((o) => !o.problems.length)) options = answered;
      // Each refused line comes back with its own reasons: one shared list told a line that was too long to say more.
      const least = core.spokenMin(job.seconds), most = core.spokenLimit(job.seconds);
      refused = answered.filter((o) => o.problems.length || tooShort(job, o.line)).map((o) => {
        const n = core.wordCount(o.line), length = n > most ? [`Cut it to ${least}-${most} words.`] : n < least ? [`Say more: ${least}-${most} words.`] : [];
        return `"${o.line}" (${n} words): ${[...o.problems.filter((p) => !p.startsWith('A line has more than')), ...length].join(' ')}`;
      });
      if (!refused.length) refused = ['No line was given. Write 3 options.'];
    }
    const passed = options.filter((o) => !o.problems.length);
    const full = passed.filter((o) => !tooShort(job, o.line));
    const clean = full.length ? full : passed;
    const picked = clean.length > 1 && jev?.pickLine ? await jev.pickLine(`${videoState(job)}\nThe idea to film: ${job.direct?.idea ?? ''}`, clean).catch(() => null) : null;
    job.lines = { options, chosen: clean.length ? options.indexOf(clean[picked ?? 0]) : null, by: picked === null ? 'order' : 'Jev' };
    save(job);
  }

  /** The shop picks another of the checked lines: the script is written again around it. */
  function useLine(jobId, index) {
    const job = get(jobId);
    const option = job.lines?.options?.[index];
    if (!option || option.problems.length) throw fail(400, 'That line cannot be used.');
    const before = structuredClone(job.lines);
    Object.assign(job.lines, { chosen: index, by: 'you' });
    const undo = () => { job.lines = before; save(job); };
    try { return { job, done: writeScript(jobId).done.then(() => { if (job.script.error) undo(); }) }; }
    catch (e) { undo(); throw e; }
  }

  /** `note` is what the shop wants changed in the script in hand. */
  function writeScript(jobId, edited, before, note = '') {
    const job = get(jobId);
    if (!sheetsReady(job)) throw fail(409, 'Make the sheets first.');
    if (job.script.status === 'working' || busy(job)) throw fail(409, 'Already working.');
    const prompt = edited === undefined ? undefined : text(edited, core.MAX_PROMPT);
    if (prompt === '') throw fail(400, 'The prompt is empty.');
    const previous = job.script, filmed = job.filming;
    job.writes = (job.writes ?? 0) + 1;
    job.script = { status: 'working', prompt: prompt ?? previous.prompt };
    save(job);
    const done = (async () => {
      try {
        if (before) await before();
        let final = prompt, checked, darija = [];
        if (final !== undefined) {
          checked = await check(job, final, true);
          // A sentence left as it was keeps its flag. One the shop typed is theirs.
          if (core.spokenIn(final) === core.spokenIn(previous.prompt)) darija = previous.darija ?? [];
        }
        else {
          const spoken = TYPES[job.type].spoken && !job.say;
          await linesFor(job);
          job.line = spoken ? job.lines?.options[job.lines.chosen] ?? null : null;
          job.filming = core.cameraMode(job.camera, BANK.find((e) => e.id === job.direct?.pattern)?.camera ?? TYPES[job.type].defaults.camera);
          const asked = note ? [`The shop read the draft and asks for this change: ${note}`] : [];
          const images = core.references(job).map((r, i) => image(job, r.file, `@Image${i + 1} (${r.role})`))
            .filter((im) => im.mime !== 'image/svg+xml');
          // The agent gets one retry with the refusal reasons; after that a person decides.
          // A rewrite replaces the draft in hand only if it is better: fewer things that block it, or as many and fewer notes.
          let best;
          const blocks = (d) => d.violations.length + d.darija.length;
          for (let attempt = 0; attempt < 3 && (!best || blocks(best) || best.notes.length); attempt++) {
            let plan;
            // A rewrite that fails keeps the draft in hand, with whatever is still flagged on it.
            try { plan = await agents.write({ job, images, lessons: lessonsFor(job), problems: [...asked, ...(best ? [...best.violations, ...best.darija, ...best.notes] : [])], previous: best?.plan ?? (note ? previous.plan ?? { script: previous.prompt } : undefined), approved: approvedFor(job) }); }
            catch (e) { if (!best) throw e; break; }
            if (job.line) plan.spoken_line = job.line.line;
            else if (isDarija(job.product.language)) plan.spoken_line = spell(plan.spoken_line ?? '');
            const draft = { plan, prompt: core.assemblePrompt({ job, plan }) };
            Object.assign(draft, await check(job, draft.prompt));
            if (draft.violations.length) learn(draft.violations, job.owner);
            // Thin detail or a line too long to say is worth a rewrite; neither blocks the script.
            const limit = core.spokenLimit(job.seconds);
            const own = TYPES[job.type].spoken && !job.say && !job.line;
            const rushed = own && core.wordCount(plan.spoken_line) > limit ? [`spoken_line has more than ${limit} words. Shorten it.`]
              : own && agents.wantsDetail && tooShort(job, plan.spoken_line) ? [`spoken_line needs at least ${core.spokenMin(job.seconds)} words: the person talks the whole clip.`] : [];
            // The writer's own line must be real Darija. The shop's typed sentence is theirs and is left as written.
            draft.darija = TYPES[job.type].spoken && !job.say && isDarija(job.product.language) ? checkDarija(plan.spoken_line, job.product.name) : [];
            const invented = own ? core.madeUp(plan.spoken_line ?? '', shopText(job)) : null;
            draft.notes = [...rushed, ...(invented ? [invented] : []), ...core.hiddenNotes(plan), ...(agents.wantsDetail ? core.thin(plan, TYPES[job.type].who) : [])];
            // An unchecked draft never replaces a checked one, and no rewrite brings the check back.
            if (draft.silent) { best ??= draft; break; }
            if (!best || blocks(draft) < blocks(best) || (blocks(draft) === blocks(best) && draft.notes.length < best.notes.length)) best = draft;
          }
          if (best.silent && previous.status === 'ready') throw new Error('The claim check did not answer.');
          ({ prompt: final, darija } = best);
          checked = best;
        }
        job.script = { ...scriptOf(job, final, { ...checked, violations: [...checked.violations, ...darija] }), darija, ...(checked.plan ? { plan: checked.plan } : {}) };
      } catch (e) {
        // The script in hand still fits its pictures, so it stays.
        job.filming = filmed;
        job.script = previous.status === 'ready' ? { ...previous, error: e.message } : { status: 'failed', prompt: prompt ?? previous.prompt, error: e.message };
      }
      save(job);
    })();
    return { job, done };
  }

  /** Another filming style from the bank, then a new script. Text only: no picture or video is paid for. */
  function restyle(jobId) {
    const job = get(jobId);
    if (job.direct?.status !== 'ready') throw fail(409, 'Write the script first.');
    const all = patternsFor(job), tried = job.direct.tried ?? [];
    let left = all.filter((e) => !tried.includes(e.id));
    const fresh = !left.length; // every style was seen: go round again, without the current one
    if (fresh) left = all.filter((e) => e.id !== job.direct.pattern);
    if (!left.length) throw fail(409, 'There is no other style for this kind of video.');
    // The idea, its words and its place stay: only the way it is filmed changes.
    return rewriteWith(job, async () => {
      const chosen = jev ? await jev.pickPattern(`${videoState(job)}\nThe idea to film: ${job.direct.idea}`, left).catch(() => null) : null;
      const pattern = chosen ?? left[0].id;
      Object.assign(job.direct, { pattern, patternBy: chosen ? 'Jev' : 'order', tried: [...(fresh ? [] : tried), pattern] });
    });
  }

  /** Changes something, then writes a new script. No new script, so the old script's choices stay the job's choices. */
  function rewriteWith(job, change) {
    const { direct, lines, product, confirmed } = structuredClone({ direct: job.direct, lines: job.lines, product: job.product, confirmed: job.confirmed });
    const written = writeScript(job.id, undefined, change);
    return { job, done: written.done.then(() => { if (job.script.error) { Object.assign(job, { direct, lines, product, confirmed }); save(job); } }) };
  }
  /** The words belong to the idea and the facts: when those change they are written again. */
  async function dropLines(job) {
    await writing.get(job.id)?.catch(() => {});
    delete job.lines;
  }

  /** The shop takes another of the ideas. Text only: the place picture stays until the shop redraws it. */
  function useIdea(jobId, index) {
    const job = get(jobId), concept = Number.isInteger(index) ? job.direct?.concepts?.[index] : null;
    if (!concept) throw fail(400, 'That idea cannot be used.');
    return rewriteWith(job, async () => {
      await dropLines(job);
      Object.assign(job.direct, concept, { ideaBy: 'you' });
      // The filming style is chosen for the idea, as it was the first time.
      const pattern = jev ? await jev.pickPattern(`${videoState(job)}\nThe idea to film: ${concept.idea}`, patternsFor(job)).catch(() => null) : null;
      if (pattern) Object.assign(job.direct, { pattern, patternBy: 'Jev', tried: [...new Set([...(job.direct.tried ?? []), pattern])] });
    });
  }

  const FACTS = { name: 160, fact: 300, size: 300, price: 80, language: 60 };
  /** The shop corrects what was read from its description, and the words and the script are written again from it. */
  function setFacts(jobId, input) {
    const job = get(jobId);
    const facts = Object.fromEntries(Object.entries(FACTS).filter(([k]) => typeof input?.[k] === 'string').map(([k, max]) => [k, text(input[k], max)]));
    if (facts.name === '') throw fail(400, 'Give the product a name.');
    if (facts.language === '') throw fail(400, 'Say which language is spoken.');
    return rewriteWith(job, async () => {
      await dropLines(job);
      Object.assign(job.product, facts);
      job.confirmed = true;
      if (job.direct) job.direct.unresolved = [...missing(job.product), ...(job.direct.unresolved ?? []).filter((g) => g !== NO_PRICE && g !== NO_SIZE)];
    });
  }

  /** The same video with one change, written by the shop in its own words. */
  function rewrite(jobId, note) {
    const asked = text(note, 500);
    if (!asked) throw fail(400, 'Write what should change.');
    if (refuseNote(asked)) throw fail(400, refuseNote(asked));
    return writeScript(jobId, undefined, undefined, asked);
  }

  async function watch(job) {
    for (let i = 0; i < maxPolls && job.video.status === 'rendering'; i++) {
      await new Promise((r) => setTimeout(r, i ? pollMs : Math.min(pollMs, 1000)));
      try {
        const res = await media.poll(job.video.pollingUrl);
        if (res.status === 'completed') {
          const bytes = await media.download(res.unsigned_urls[0]);
          job.video.file = store(job, 'video', bytes, media.demo ? 'svg' : 'mp4');
          setLedger(core.settle(ledger, job.video.spendId, 'spent', res.usage?.cost));
          step(job, 'completed');
        } else if (['failed', 'cancelled', 'expired'].includes(res.status)) {
          const cost = res.usage?.cost;
          setLedger(core.settle(ledger, job.video.spendId, cost ? 'spent' : 'released', cost));
          job.video.error = typeof res.error === 'string' ? res.error : res.error?.message ?? `The provider reports: ${res.status}.`;
          step(job, 'errored');
        }
        save(job);
      } catch (e) {
        job.video.note = `Still waiting (${e.message})`;
      }
    }
    if (job.video.status === 'rendering') {
      step(job, 'gaveup');
      job.video.error = 'The provider did not finish in time. It may still finish and bill. Use "Check again" before making a new one.';
      save(job);
    }
  }

  /** The only place a video is paid for. `key` is what the user saw and approved, `code` the access key that pays with one of its videos. */
  function generate(jobId, key, code = null) {
    const job = get(jobId);
    const s = job.script;
    if (s.status !== 'ready') throw fail(409, 'Write the script first.');
    if (!sheetsReady(job)) throw fail(409, 'Wait for the pictures to finish.');
    // Checked again here: nothing stored on disk can talk its way past the rules.
    if (s.violations.length || core.lint(job, s.prompt).length || core.riskyWords(s.prompt, core.ownWords(job), core.isCare(job))) throw fail(409, 'Fix the flagged points first.');
    const refs = core.references(job);
    if (!media.demo && refs.some((r) => r.file.endsWith('.svg'))) throw fail(409, 'A sheet is still a placeholder. Press Redo on it first.');
    if (core.next(job.video.status, 'submit') === null) throw fail(409, `The video is ${job.video.status}.`);
    if (!key || key !== s.key || key !== keyFor(job, s.prompt)) throw fail(409, 'The script changed or this approval was already used. Review it and approve again.');
    const spendId = id();
    setLedger(core.reserve(ledger, spendId, filmPrice(job), cap));
    step(job, 'submit'); // set before the first await, so a double click cannot send twice
    // The take in hand was paid for: it is kept beside the new one. The approval is used up.
    if (job.video.file) (job.takes ??= []).push({ file: job.video.file, seconds: job.video.seconds, feedback: job.feedback });
    job.take = (job.take ?? 0) + 1;
    s.key = keyFor(job, s.prompt);
    job.video = { status: job.video.status, spendId, seconds: job.seconds, said: core.spokenIn(s.prompt), ...(code ? { code } : {}) };
    job.feedback = null;
    save(job);
    const done = (async () => {
      try {
        await durable();
        const sent = await media.submit({ prompt: s.prompt, seconds: job.seconds, aspect: core.clampAspect(job.aspect), refs: refs.map((r) => dataUrl(job, r.file)) });
        Object.assign(job.video, sent);
        step(job, 'accepted');
        save(job);
        await durable().catch((e) => console.error('database', e.message));
        await watch(job);
      } catch (e) {
        if (job.video.status !== 'submitting') throw e;
        step(job, e.maybeBilled ? 'lost' : 'rejected');
        setLedger(core.settle(ledger, spendId, e.maybeBilled ? 'spent' : 'released'));
        job.video.error = e.maybeBilled ? `${e.message} It may have been billed: check your OpenRouter activity before trying again.` : e.message;
        save(job);
      }
    })();
    return { job, done };
  }

  /** The person's way out of "unknown". */
  function resolve(jobId, action) {
    const job = get(jobId);
    if (action === 'resume' && !job.video.pollingUrl) throw fail(409, 'There is nothing to check: no job id was received.');
    if (action !== 'resume' && action !== 'acknowledge') throw fail(400, 'Unknown action.');
    step(job, action);
    job.video.error = null;
    save(job);
    return { job, done: action === 'resume' ? watch(job) : Promise.resolve() };
  }

  function feedback(jobId, verdict, note) {
    const job = get(jobId);
    if (job.video.status !== 'done') throw fail(409, 'There is no finished video yet.');
    job.feedback = { verdict: verdict === 'good' ? 'good' : 'bad', note: text(note, 500), at: new Date().toISOString() };
    save(job);
    rateLine(job, job.feedback.verdict === 'good');
    if (job.feedback.verdict === 'bad' && job.feedback.note) learn([`The shop rejected the video: ${job.feedback.note}`], job.owner);
    return job;
  }

  /** Saves the presenter of this video for the next ones. Costs nothing: the picture exists. */
  function keep(jobId) {
    const job = get(jobId);
    const sheet = job.sheets.character;
    if (sheet?.status !== 'ready' || sheet.preset) throw fail(409, 'There is no presenter picture to save.');
    const who = TYPES[job.type].who, ext = sheet.file.split('.').pop();
    writeFileSync(personFile(job.owner, who, ext), readFileSync(path(job, sheet.file)));
    writeJson(personFile(job.owner, who), { ext, prompt: sheet.prompt });
    sheet.saved = true;
    save(job);
    return job;
  }

  /** Takes a video off the list or puts it back. Nothing is erased, and what it used still counts. */
  function hide(jobId, hidden) {
    const job = get(jobId);
    if (hidden && busy(job)) throw fail(409, 'Wait until the video is finished.');
    if (hidden) job.hidden = true; else delete job.hidden;
    save(job);
    return job;
  }

  // Load saved jobs. Anything that was in flight when the app stopped is made safe, never resent.
  for (const name of readdirSync(jobsDir)) {
    let job = null;
    try { job = readJson(join(jobsDir, name, 'job.json'), null); }
    catch (e) { console.error('Saved job left out, its file is damaged:', name, e.message); }
    if (!job) continue;
    jobs.set(job.id, job);
    if (job.brief.status === 'working') job.brief = { status: 'failed', error: 'The app stopped while reading.' };
    if (job.direct?.status === 'working') job.direct = { status: 'stopped' };
    for (const s of Object.values(job.sheets)) if (s.status === 'working') Object.assign(s, { status: s.file ? 'ready' : 'failed', error: 'The app stopped while making this.' });
    if (job.script.status === 'working') job.script = { status: 'failed', prompt: job.script.prompt, error: 'The app stopped while writing.' };
    bringBack(job);
    if (job.script.status === 'none' && job.direct && sheetsReady(job)) job.script = { status: 'failed', error: 'The app stopped before writing.' };
    // Jobs from before takes were counted: an approval that was already paid with must not pay again.
    if (job.take === undefined && job.video.status !== 'idle') { job.take = 1; if (job.script.status === 'ready') job.script.key = keyFor(job, job.script.prompt); }
    if (job.video.status === 'submitting') {
      step(job, 'restart');
      job.video.error = 'The app stopped while sending. It may have been billed: check your OpenRouter activity first.';
    } else if (job.video.status === 'rendering') watch(job);
    save(job);
  }

  return {
    lessons: (owner) => lessonsOf(owner),
    forget: (lessonId, owner = null) => setLessons(owner, lessonsOf(owner).filter((l) => l.id !== lessonId)),
    kept: (owner) => ({ person: Boolean(savedPerson(owner, 'person')), hands: Boolean(savedPerson(owner, 'hands')) }),
    keep,
    hide,
    create, run, makeSheet, writeScript, useLine, useIdea, setFacts, rewrite, restyle, generate, resolve, feedback, get,
    recent: (owner) => [...jobs.values()].filter((j) => !j.hidden && (owner === undefined || !j.owner || j.owner === owner))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30),
    money: () => ({ spent: core.spent(ledger), cap }),
    /** Pictures drawn or planned and scripts written for one key, over all its videos. */
    used: usedBy,
    /** Throws, before anything starts, when a picture is not allowed or its video could not be paid for. */
    mayDraw: (jobId, kind) => { const job = get(jobId); mayDraw(job, kind); affordable(job, [kind]); },
    useCodes: (access) => { codes = access; },
    file: (jobId, name) => path(get(jobId), name),
  };
}
