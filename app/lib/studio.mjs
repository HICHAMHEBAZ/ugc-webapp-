// The orchestrator: plain code that runs the agents, holds job state and guards every paid call.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import * as core from './core.mjs';
import { CHOICES, cleanChoices, choiceWords, refuseNote } from './persona.mjs';
import { TYPES } from './types.mjs';
import { candidatesFor } from './bank.mjs';
import * as learned from './lessons.mjs';
import { narrow } from './charters.mjs';
import { runDag } from './orchestrator.mjs';
import { isDarija, checkDarija } from './darija.mjs';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
const fail = (status, message) => Object.assign(new Error(message), { status });
const id = (n = 6) => randomBytes(n).toString('hex');
const text = (v, max) => String(v ?? '').trim().slice(0, max);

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
  /** Best effort: a failed lesson never fails a job. */
  async function learn(failures, owner) {
    try {
      const { rules } = await agents.learn({ failures, lessons: lessonsOf(owner).map((l) => l.rule) });
      setLessons(owner, learned.merge(lessonsOf(owner), rules, () => id(4)));
    } catch (e) { console.error('learn', e.message); }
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
  };
  const busy = (job) => job.video.status === 'submitting' || job.video.status === 'rendering';

  function store(job, prefix, bytes, ext) {
    const file = `${prefix}-${id(4)}.${ext}`;
    writeFileSync(path(job, file), bytes);
    return file;
  }

  function decode(list, max, name) {
    if (!Array.isArray(list) || list.length > max) throw fail(400, `${name}: at most ${max} photos.`);
    return list.map((url) => {
      const bytes = Buffer.from(String(url).replace(/^data:[^,]*,/, ''), 'base64');
      const ext = core.imageExt(bytes);
      if (!ext || bytes.length > 8_000_000) throw fail(400, `${name}: use JPG, PNG or WebP under 8 MB.`);
      return { bytes, ext };
    });
  }

  function create(input, owner = null) {
    const given = input?.type && input.type !== 'auto' ? input.type : null;
    if (given && !Object.hasOwn(TYPES, given)) throw fail(400, 'Unknown video type.');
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
    const place = Object.hasOwn(CHOICES.place, String(input.place ?? '')) ? input.place : null;
    const say = text(input.say, 140);
    const limit = core.spokenLimit(core.clampSeconds(input.seconds ?? core.DEFAULT_SECONDS));
    if (core.wordCount(say) > limit) throw fail(400, `What they say: at most ${limit} words for this length.`);
    const job = {
      id: id(), createdAt: new Date().toISOString(), owner, type: given, wantedSeconds: input.seconds ?? null, seconds: null, aspect: core.clampAspect(input.aspect),
      product, direction: text(input.direction, 400),
      notes: { character: note, environment: text(input.notes?.environment, 400) },
      choices: cleanChoices(input.presenter), place, reuse: input.reuse === true, say,
      photos: {}, sheets: {}, brief: { status: 'none' }, script: { status: 'none' }, video: { status: 'idle' }, feedback: null,
    };
    mkdirSync(join(jobsDir, job.id));
    for (const [group, list] of Object.entries(photos)) job.photos[group] = list.map((p) => store(job, group, p.bytes, p.ext));
    if (given && product.name) prepare(job, given);
    jobs.set(job.id, job);
    save(job);
    return job;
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
      let picked = job.type, by = 'you';
      if (!picked && jev) { picked = await jev.pickType(job.product.description).catch(() => null); by = 'Jev'; }
      if (!picked) { picked = Object.hasOwn(TYPES, found.type) ? found.type : 'hands_only'; by = 'DeepSeek'; }
      prepare(job, picked);
      job.brief.pickedBy = by;
    } catch (e) {
      job.brief = { status: 'failed', error: e.message };
    }
    save(job);
  }

  /** The orchestrator agent's plan for this product. If it fails, the fixed charter rules still apply. */
  async function direct(job) {
    job.direct = { status: 'working' };
    save(job);
    const gaps = [
      job.photos.product.length === 1 ? 'Only one product photo: its other sides will be guessed.' : '',
      job.product.price ? '' : 'No price given, so none is said.',
      job.product.size ? '' : 'No size given, so the scale may be wrong.',
    ];
    // Jev chooses a pattern from the bank. Without an answer the job goes on with the format's own beats.
    const pattern = jev ? await jev.pickPattern(job.product.description || job.product.name, candidatesFor(job.type)).catch(() => null) : null;
    let plan = {};
    try {
      const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
      plan = await agents.direct({ job, images, pattern });
    } catch (e) {
      gaps.unshift(`The orchestrator did not answer (${e.message}), so only the fixed rules apply.`);
    }
    job.direct = {
      status: 'ready', idea: text(plan.idea, 300), pattern, patternBy: pattern ? 'Jev' : null, tried: pattern ? [pattern] : [],
      // A sheet shows who and where only, so a sheet rule that names the product is dropped.
      rules: Object.fromEntries(['character', 'environment', 'writer'].map((k) => {
        const r = narrow(plan[k]), words = k === 'writer' ? [] : core.productWords(job.product.name);
        return [k, { do: r.do.filter((x) => !core.lintSheet(x, words).length), dont: r.dont.filter((x) => !core.lintSheet(x, words).some((v) => /product/.test(v))) }];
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
    if (job.brief.status !== 'ready') await readBrief(job);
    if (job.brief.status !== 'ready') return;
    const sheetWork = (kinds ?? Object.keys(job.sheets).filter((k) => job.sheets[k].status !== 'ready')).filter((k) => !job.sheets[k]?.preset).map((k) => [k, async () => { await makeSheet(jobId, k).done; return job.sheets[k].status === 'ready'; }]);
    await runDag({
      // An unusable photo stops everything here, before any image is paid for.
      orchestrator: async () => { if (job.direct?.status !== 'ready') await direct(job); return !job.direct.photoUnusable; },
      ...Object.fromEntries(sheetWork),
      writer: async () => { if (!sheetsReady(job)) return false; await writeScript(jobId).done; },
    });
  }

  /** One sheet: the sheet agent writes the prompt, Seedream draws it. */
  function makeSheet(jobId, kind) {
    const job = get(jobId);
    const sheet = job.sheets[kind];
    if (!sheet) throw fail(400, 'This video type has no such sheet.');
    if (job.direct?.photoUnusable) throw fail(409, 'The photo does not show the product. Start again with a clear photo of it.');
    if (sheet.preset) return { job, done: Promise.resolve() };
    if (sheet.status === 'working') throw fail(409, 'That sheet is already being made.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (job.script.status === 'working') throw fail(409, 'Wait for the script to finish.');
    const photos = job.photos[kind];
    // A model photo is read by the agent only. Seedream never receives it, so the real face cannot be copied.
    const drawFrom = kind === 'environment' ? photos : [];
    const spendId = id();
    const price = media.demo ? 0 : core.sheetPrice(drawFrom.length);
    try { setLedger(core.reserve(ledger, spendId, price, cap)); }
    catch (e) { Object.assign(sheet, { status: 'failed', error: e.message }); save(job); throw e; }
    job.draws = (job.draws ?? 0) + 1;
    Object.assign(sheet, { status: 'working', error: null, saved: false });
    job.script = { status: 'none' }; // the script was written for the old sheets
    save(job);
    const done = (async () => {
      let sent = false;
      try {
        // A place photo says where by itself; otherwise the chosen place leads the shop's words.
        const chosen = kind === 'character' ? choiceWords(job.choices, job.type) : !photos.length && job.place ? `${CHOICES.place[job.place]}` : '';
        const ask = (problems) => agents.sheet({
          kind, who: TYPES[job.type].who, note: [chosen, job.notes[kind]].filter(Boolean).join('. '), typeId: job.type, product: job.product,
          idea: job.direct?.idea, added: job.direct?.rules?.[kind], problems,
          images: photos.map((f, i) => image(job, f, kind === 'environment' ? `Place photo ${i + 1}` : `Model photo ${i + 1}, style guide only`)),
        });
        // Checked before the image is paid for: one retry, then the bad clauses are cut.
        const words = core.productWords(job.product.name);
        const alone = kind === 'environment', max = alone ? 2500 : 1500;
        let prompt, layout;
        // A new invented person each time, written by code. A model photo still goes to the agent, as a style guide.
        if (persona && !alone && !photos.length) {
          ({ prompt } = persona({ who: TYPES[job.type].who, type: job.type, choices: job.choices, note: core.cleanSheet(job.notes.character, core.productWords(job.product.name), 400), product: `${job.product.name} ${job.product.description}` }));
        } else {
          ({ prompt, layout } = await ask([]));
          const problems = core.lintSheet(prompt, words, max, alone);
          if (problems.length) ({ prompt, layout } = await ask(problems));
          if (core.lintSheet(prompt, words, max, alone).length) prompt = core.cleanSheet(prompt, words, max, alone);
          const left = core.lintSheet(prompt, words, max, alone);
          if (left.length) throw new Error(`The sheet prompt was refused: ${left.join(' ')}`);
        }
        // The reservation must outlive a restart before anything is paid for.
        await durable();
        sent = true;
        const out = await media.sheet({ prompt, refs: drawFrom.map((f) => dataUrl(job, f)) });
        const ext = core.imageExt(out.bytes) ?? (media.demo ? 'svg' : null);
        setLedger(core.settle(ledger, spendId, 'spent', out.cost));
        if (!ext) throw new Error('The image came back in a format that cannot be used.');
        Object.assign(sheet, { status: 'ready', file: store(job, kind, out.bytes, ext), prompt, layout: text(layout, 1500) });
      } catch (e) {
        const entry = ledger.find((x) => x.id === spendId);
        if (entry?.status === 'reserved') setLedger(core.settle(ledger, spendId, sent && e.maybeBilled ? 'spent' : 'released'));
        Object.assign(sheet, { status: 'failed', error: e.message });
      }
      save(job);
    })();
    return { job, done };
  }

  const sheetsReady = (job) => job.brief.status === 'ready' && Object.values(job.sheets).every((s) => s.status === 'ready');

  async function check(job, prompt) {
    const hard = core.lint(job, prompt);
    const word = core.riskyWords(prompt, core.ownWords(job));
    if (job.direct?.photoUnusable) hard.push('The photo does not show the product. Start again with a clear photo of it.');
    if (word) hard.push(`"${word}" is a promise you need proof for.`);
    const facts = job.product.description || JSON.stringify(job.product);
    return [...hard, ...(jev ? await jev.guard(facts, prompt) : (await agents.guard({ job, prompt })).violations)];
  }

  const scriptOf = (job, prompt, violations) => ({
    status: 'ready', prompt, violations,
    key: core.approvalKey({ prompt, refs: core.references(job), seconds: job.seconds, aspect: job.aspect }),
    checkedBy: jev ? 'Jev' : media.demo ? 'Demo check' : 'DeepSeek',
    price: media.demo ? 0 : core.videoPrice(job.seconds),
  });

  function writeScript(jobId, edited, before) {
    const job = get(jobId);
    if (!sheetsReady(job)) throw fail(409, 'Make the sheets first.');
    if (job.script.status === 'working' || busy(job)) throw fail(409, 'Already working.');
    const prompt = edited === undefined ? undefined : text(edited, core.MAX_PROMPT);
    if (prompt === '') throw fail(400, 'The prompt is empty.');
    const previous = job.script;
    job.writes = (job.writes ?? 0) + 1;
    job.script = { status: 'working', prompt: prompt ?? previous.prompt };
    save(job);
    const done = (async () => {
      try {
        if (before) await before();
        let final = prompt, violations = [], notes = [], darija = [];
        if (final !== undefined) {
          violations = await check(job, final);
          // Saving the same words again fixes nothing.
          if (final === previous.prompt) darija = previous.darija ?? [];
        }
        else {
          const images = core.references(job).map((r, i) => image(job, r.file, `@Image${i + 1} (${r.role})`))
            .filter((im) => im.mime !== 'image/svg+xml');
          // The agent gets one retry with the refusal reasons; after that a person decides.
          for (let attempt = 0; attempt < 3 && (attempt === 0 || violations.length || notes.length); attempt++) {
            let plan;
            // A rewrite that fails keeps the draft in hand, with whatever is still flagged on it.
            try { plan = await agents.write({ job, images, lessons: lessonsOf(job.owner).map((l) => l.rule), problems: [...violations, ...notes] }); }
            catch (e) { if (final === undefined) throw e; break; }
            final = core.assemblePrompt({ job, plan });
            violations = await check(job, final);
            if (violations.length) await learn(violations, job.owner);
            // Thin detail or a line too long to say is worth a rewrite; neither blocks the script.
            const limit = core.spokenLimit(job.seconds);
            const rushed = TYPES[job.type].spoken && !job.say && core.wordCount(plan.spoken_line) > limit ? [`spoken_line has more than ${limit} words. Shorten it.`] : [];
            // The writer's own line must be real Darija. The shop's typed sentence is theirs and is left as written.
            darija = TYPES[job.type].spoken && !job.say && isDarija(job.product.language) ? checkDarija(plan.spoken_line, core.ownWords(job)) : [];
            notes = [...rushed, ...darija, ...(agents.wantsDetail ? core.thin(plan) : [])];
          }
        }
        job.script = { ...scriptOf(job, final, [...violations, ...darija]), darija };
      } catch (e) {
        job.script = { status: 'failed', prompt: prompt ?? previous.prompt, error: e.message };
      }
      save(job);
    })();
    return { job, done };
  }

  /** Another filming style from the bank, then a new script. Text only: no picture or video is paid for. */
  function restyle(jobId) {
    const job = get(jobId);
    if (job.direct?.status !== 'ready') throw fail(409, 'Write the script first.');
    const all = candidatesFor(job.type), tried = job.direct.tried ?? [];
    let left = all.filter((e) => !tried.includes(e.id));
    const fresh = !left.length; // every style was seen: go round again, without the current one
    if (fresh) left = all.filter((e) => e.id !== job.direct.pattern);
    if (!left.length) throw fail(409, 'There is no other style for this kind of video.');
    return writeScript(jobId, undefined, async () => {
      const chosen = jev ? await jev.pickPattern(job.product.description || job.product.name, left).catch(() => null) : null;
      const pattern = chosen ?? left[0].id;
      Object.assign(job.direct, { pattern, patternBy: chosen ? 'Jev' : 'order', tried: [...(fresh ? [] : tried), pattern], idea: '' });
    });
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

  /** The only place a video is paid for. `key` is what the user saw and approved. */
  function generate(jobId, key) {
    const job = get(jobId);
    const s = job.script;
    if (s.status !== 'ready') throw fail(409, 'Write the script first.');
    if (!sheetsReady(job)) throw fail(409, 'Wait for the pictures to finish.');
    // Checked again here: nothing stored on disk can talk its way past the rules.
    if (s.violations.length || core.lint(job, s.prompt).length || core.riskyWords(s.prompt, core.ownWords(job))) throw fail(409, 'Fix the flagged points first.');
    const refs = core.references(job);
    if (!media.demo && refs.some((r) => r.file.endsWith('.svg'))) throw fail(409, 'A sheet is still a placeholder. Press Redo on it first.');
    if (!key || key !== s.key || key !== core.approvalKey({ prompt: s.prompt, refs, seconds: job.seconds, aspect: job.aspect })) throw fail(409, 'The script changed. Review it and approve again.');
    if (core.next(job.video.status, 'submit') === null) throw fail(409, `The video is ${job.video.status}.`);
    const spendId = id();
    setLedger(core.reserve(ledger, spendId, s.price, cap));
    step(job, 'submit'); // set before the first await, so a double click cannot send twice
    job.video = { status: job.video.status, spendId, seconds: job.seconds };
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

  // Load saved jobs. Anything that was in flight when the app stopped is made safe, never resent.
  for (const name of readdirSync(jobsDir)) {
    let job = null;
    try { job = readJson(join(jobsDir, name, 'job.json'), null); }
    catch (e) { console.error('Saved job left out, its file is damaged:', name, e.message); }
    if (!job) continue;
    jobs.set(job.id, job);
    if (job.brief.status === 'working') job.brief = { status: 'failed', error: 'The app stopped while reading.' };
    if (job.direct?.status === 'working') job.direct = { status: 'stopped' };
    for (const s of Object.values(job.sheets)) if (s.status === 'working') Object.assign(s, { status: 'failed', error: 'The app stopped while making this.' });
    if (job.script.status === 'working') job.script = { status: 'failed', prompt: job.script.prompt, error: 'The app stopped while writing.' };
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
    create, run, makeSheet, writeScript, restyle, generate, resolve, feedback, get,
    recent: (owner) => [...jobs.values()].filter((j) => owner === undefined || !j.owner || j.owner === owner)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12),
    money: () => ({ spent: core.spent(ledger), cap }),
    /** Pictures drawn and scripts written for one key, over all its videos. */
    used: (owner) => [...jobs.values()].filter((j) => j.owner === owner).reduce((t, j) => ({ draws: t.draws + (j.draws ?? 0), writes: t.writes + (j.writes ?? 0) }), { draws: 0, writes: 0 }),
    file: (jobId, name) => path(get(jobId), name),
  };
}
