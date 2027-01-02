// The orchestrator: plain code that runs the agents, holds job state and guards every paid call.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import * as core from './core.mjs';
import { CHOICES, cleanChoices, choiceWords, refuseNote, showsChild } from './persona.mjs';
import { TYPES } from './types.mjs';
import { TONES } from './filming.mjs';
import { agree, shotNotes, ON_SCREEN } from './skeleton.mjs';
import { AREAS, cleanUsage, usageCard, usageOf, wrongShots, WRONG, MISUSE } from './usage.mjs';
import { ANGLES, ANGLE_WRITERS, anglesFor } from './charters.mjs';
import { fail, text, decode, voiceList } from './input.mjs';
import { readDraft } from './intake.mjs';
import { PLACES, newPlace } from './places.mjs';
import * as learned from './lessons.mjs';
import { runDag } from './orchestrator.mjs';
import { reviewOf } from './charters.mjs';
import { marksFor, unvoiced } from './harakat.mjs';
import { ideaOf } from './story.mjs';
import { writeBrief, writeAngles, angleProblem, cleanBrief, briefProblems, applyBrief, lineOf, heardIn } from './pro.mjs';
import { isDarija, checkDarija, careWords, spell, breathe, tidyEnd } from './darija.mjs';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml' };
const id = (n = 6) => randomBytes(n).toString('hex');

/** What a code may use for each of its videos: pictures drawn, and scripts written. */
export const TRIES = { draws: 8, writes: 20 };
/** How many things one key may drop on the first screen in an hour: each is a model call nobody is billed for. */
export const READS = 40;
export const LOOK_IDS = ['bold', 'clean', 'box'];

// Ideas that need no director: an angles screen always has something to pick.
// The plain ideas of each length, offered when its writer does not answer.
const FALLBACK = {
  short: [['question', 'The question a buyer asks about the product.'], ['detail', 'One close detail of the product.'], ['choice', 'A choice between this product and going without it.']],
  medium: [['problem', 'The everyday problem the product is for.'], ['honest', 'The product as it is, close up.'], ['use', 'The product used the normal way.']],
  long: [['moment', 'One everyday moment with the product.'], ['gift', 'Who the product would be given to.'], ['doubt', 'The doubt a buyer has before buying.']],
};
// Words that send the viewer somewhere. A post says them only when the shop chose them.
const ORDER = /whats\s?app|واتساب|link in (?:our |the )?bio|البيو|cash on delivery|الدفع عند الاستلام|paiement à la livraison|order now|\bDM\b|commande[zr]|طلب[يو]?(?!\p{L})/iu;

export function createStudio({ dir, agents, media, jev = null, cap = 5, character = null, persona = null, harakat = process.env.HARAKAT !== '0', pollMs = 5000, maxPolls = 240, durable = async () => {}, web = {}, log = () => {} }) {
  const jobsDir = join(dir, 'jobs');
  mkdirSync(jobsDir, { recursive: true });
  const writeJson = (file, value) => { writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 1)); renameSync(`${file}.tmp`, file); };
  const readJson = (file, fallback) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : fallback);
  const ledgerFile = join(dir, 'spend.json');
  let ledger = readJson(ledgerFile, []);
  const setLedger = (l) => { ledger = l; writeJson(ledgerFile, l); };
  const jobs = new Map();
  // One line per main step and failure. Only ids, counts and codes: never words, names or keys.
  const trace = (event, job, extra = {}) => log(['studio', event, ...(job ? [`job=${job.id}`] : []), ...Object.entries(extra).map(([k, v]) => `${k}=${v}`)].join(' '));
  const codeOf = (e) => e?.status ?? /answered (\d{3})/.exec(e?.message)?.[1] ?? (e?.maybeBilled ? 'maybe-billed' : 'error');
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
  const save = (job) => writeJson(join(jobsDir, job.id, 'job.json'), jobs.get(job.id) ?? job);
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

  const reads = new Map();
  /** The draft card made from whatever the shop dropped. */
  function read(input, owner = null) {
    const now = Date.now(), recent = (reads.get(owner) ?? []).filter((t) => now - t < 3_600_000);
    if (recent.length >= READS) throw fail(429, 'Too many reads in a row. Wait a little and try again.');
    reads.set(owner, [...recent, now]);
    return readDraft(input, { agents, web }).then(
      (draft) => { trace('read'); return draft; },
      (e) => { trace('read_failed', null, { code: codeOf(e) }); throw e; });
  }

  // The product is read while the shop still looks at its card, so the wait after the button starts at the ideas.
  // An answer is used only for the very same words and photos; anything changed since is read again.
  const ahead = new Map(), AHEAD_MS = 30 * 60_000;
  const sameProduct = (owner, pro, card, images) => createHash('sha256').update(JSON.stringify([owner, Boolean(pro), card, images.map((i) => i.data)])).digest('hex');
  const productOf = (input) => ({
    description: text(input?.description, 3000), name: text(input?.product?.name, 160), fact: text(input?.product?.fact, 300),
    size: text(input?.product?.size, 60), price: text(input?.product?.price, 40), language: text(input?.product?.language, 60),
  });
  function readAhead(input, owner = null) {
    const product = productOf(input), card = cardOf({ product }), pro = input?.pro === true;
    if (!card || !input.photos?.product?.length) return false;
    const images = decode(input.photos.product, core.MAX_PRODUCT_PHOTOS, 'Product').map((p, i) => ({ label: `Product photo ${i + 1}`, mime: MIME[p.ext], data: p.bytes.toString('base64') }));
    const now = Date.now(), key = sameProduct(owner, pro, card, images);
    for (const [k, v] of ahead) if (now - v.at > AHEAD_MS) ahead.delete(k);
    if (ahead.has(key)) return true;
    // Each is a model call nobody is billed for. Past the limit the product is simply read later, as before.
    const mine = [...ahead.values()].filter((v) => v.owner === owner);
    if (mine.length >= READS || ahead.size >= 200) return false;
    const found = agents.brief({ description: card, images, pro });
    found.catch((e) => { ahead.delete(key); console.error('ahead', e.message); });
    ahead.set(key, { at: now, owner, found });
    return true;
  }
  /** What the product reader says of a job: the answer that is already there or on its way, else a new one. */
  async function readingOf(job) {
    const description = cardOf(job), images = photosOf(job), pro = Boolean(job.pro);
    const early = ahead.get(sameProduct(job.owner ?? null, pro, description, images));
    if (early && Date.now() - early.at <= AHEAD_MS) try { return structuredClone(await early.found); } catch { /* read again below */ }
    return agents.brief({ description, images, pro });
  }

  function create(input, owner = null) {
    if (input?.seconds != null && !['number', 'string'].includes(typeof input.seconds)) throw fail(400, 'Choose a length in seconds.');
    const given = input?.type && input.type !== 'auto' ? input.type : null;
    if (given && (typeof given !== 'string' || !Object.hasOwn(TYPES, given))) throw fail(400, 'Unknown video type.');
    const product = productOf(input);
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
    const say = text(input.say, core.maxSpoken(core.SECONDS.max));
    const pace = core.paceOf(input.pace);
    // The angles flow has one length, chosen with the angle; it starts at the one that suits what the shop gave.
    const pro = input.pro === true;
    const angle = pro ? text(input.angle, 600) : '';
    if (pro && !product.description) throw fail(400, 'Paste the product description: the brief is written from it.');
    if (pro && input.seconds != null && !core.LENGTHS.some((l) => l.seconds === Number(input.seconds))) throw fail(400, 'Choose a length in seconds.');
    if (pro && refuseNote(angle)) throw fail(400, refuseNote(angle));
    const voices = voiceList(input.voices);
    const angles = !pro && input.angles === true, reference = text(input.reference, 600);
    // No length asked: the shortest, or the shortest that holds the words the shop typed. An angle brings its own.
    const asked = input.seconds ?? (core.lengthFor(say, pace) ?? core.LENGTHS.at(-1)).seconds;
    if (refuseNote(reference)) throw fail(400, refuseNote(reference));
    const limit = core.spokenLimit(core.clampSeconds(asked), pace);
    if (core.wordCount(say) > limit) throw fail(400, `What they say: at most ${limit} words for this length.`);
    if (core.badText(say)) throw fail(400, 'What they say: remove the double punctuation or the repeated sentence.');
    const job = {
      id: id(), createdAt: new Date().toISOString(), owner, type: given, wantedSeconds: asked, seconds: null, aspect: core.clampAspect(input.aspect),
      product, direction: text(input.direction, 400),
      notes: { character: note, environment: text(input.notes?.environment, 400) },
      choices: cleanChoices(input.presenter), place, camera: Object.hasOwn(core.CAMERA, input.camera) ? input.camera : 'auto', pace, reuse: input.reuse === true, say,
      ...(angles ? { angles: true, confirmed: input.confirmed === true, voices, reference } : {}),
      // A Pro job waits for its brief to be approved before any picture is paid for.
      ...(pro ? { say: '', pro: { angle, approved: false, chosen: cleanChoices(input.presenter), note } } : {}),
      photos: {}, sheets: {}, brief: { status: 'none' }, script: { status: 'none' }, video: { status: 'idle' }, feedback: null,
    };
    // Refused before anything is saved. The kind of video may not be known yet: then only the place is counted here, and run() counts again.
    const person = given && TYPES[given].who !== 'none' && !character && !(job.reuse && savedPerson(owner, TYPES[given].who));
    affordable({ ...job, photos, seconds: core.clampSeconds(job.wantedSeconds) }, person ? ['character', 'environment'] : ['environment']);
    mkdirSync(join(jobsDir, job.id));
    for (const [group, list] of Object.entries(photos)) job.photos[group] = list.map((p) => store(job, group, p.bytes, p.ext));
    if (given && product.name && !pro) prepare(job, given);
    jobs.set(job.id, job);
    save(job);
    trace('job_created', job);
    return job;
  }

  const sheetPrice = (job, kind) => (media.demo ? 0 : core.sheetPrice(kind.startsWith('environment') ? (job.photos[kind]?.length ?? 0) : 0));
  const filmPrice = (job) => (media.demo ? 0 : core.videoPrice(job.seconds));
  /** Pictures with no money left for their video are money lost, so both must fit before the first is drawn. */
  function affordable(job, kinds) {
    const need = kinds.reduce((t, k) => t + sheetPrice(job, k), filmPrice(job)), used = core.spent(ledger);
    if (Math.round((used + need) * 100) / 100 > cap) throw fail(402, `Spending cap: this video needs about $${need.toFixed(2)} and $${used} of $${cap} is used. Raise MAX_SPEND_USD in .env.`);
  }

  function prepare(job, typeId) {
    const type = TYPES[typeId];
    job.type = typeId;
    job.seconds = core.clampSeconds(job.wantedSeconds ?? core.SECONDS.min); // jobs saved before lengths were asked have none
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

  const photosOf = (job) => job.photos.product.map((f, i) => image(job, f, `Product photo ${i + 1}`));
  // With a confirmed card the shop may have written no description: the card itself is read.
  const cardOf = (job) => job.product.description || [job.product.name, job.product.fact, job.product.size, job.product.price].filter(Boolean).join('. ');

  /** What was read fills only what the shop did not say. */
  function absorb(job, found) {
    // A fact counts only when its quote is really in the description.
    if (job.pro) job.pro.facts = (found.facts ?? []).map((f) => ({ says: text(f.says, 200), quote: text(f.quote, 300) })).filter((f) => f.says && f.quote && job.product.description.includes(f.quote)).slice(0, 6);
    for (const k of ['name', 'fact', 'size', 'price', 'language']) job.product[k] ||= text(found[k], 300);
    job.product.name ||= core.fit(job.product.description, 60);
    job.product.care ??= found.care === true;
    job.product.parts = text(found.parts, 200);
    // One place for every length, so that no line speaks of a room that is not the one drawn.
    if (Object.hasOwn(PLACES, found.place) && !job.direction) job.product.room = found.place;
    // What the shop corrected stays.
    job.product.usage ??= cleanUsage(found.usage, job);
  }

  /** Reads the description, picks the video type (Jev when there is a key), and fills what the shop did not say. */
  async function readBrief(job) {
    job.brief = { status: 'working' };
    save(job);
    try {
      if (await quickKind(job)) return save(job);
      const found = await readingOf(job);
      absorb(job, found);
      let picked = job.type, by = 'you';
      if (!picked && jev) { picked = await jev.pickType(job.product.description || job.product.name).catch(() => null); by = 'Jev'; }
      if (!picked) { picked = Object.hasOwn(TYPES, found.type) ? found.type : 'hands_only'; by = 'the reader'; }
      prepare(job, picked);
      job.brief.pickedBy = by;
      job.brief.photoProblem = text(found.photo_problem, 160);
    } catch (e) {
      job.brief = { status: 'failed', error: e.message };
      trace('brief_failed', job, { code: codeOf(e) });
    }
    save(job);
  }

  /** The kind and the care flag in under a second, so the ideas start at once and the full reading runs beside it (noteProduct). */
  async function quickKind(job) {
    // The Quick tab writes words from the card, so there it has to hold the name and the language. The Pro angles need only the description.
    if (!jev?.pickKind || !(job.pro || (job.angles && job.product.name && job.product.language))) return false;
    const kind = await jev.pickKind(cardOf(job)).catch((e) => { console.error('kind', e.message); return null; });
    if (!kind) return false;
    const { language } = job.product, by = job.type ? 'you' : 'Jev';
    job.product.care = kind.care;
    prepare(job, job.type ?? kind.type);
    job.product.language = language; // read from the description when the shop did not say
    job.brief.pickedBy = by;
    return true;
  }

  /** The full reading, when a kind was chosen by hand or by the quick answer: where and how it is used, parts, facts, and what is wrong with the photo. */
  const readings = new Map();
  function noteProduct(job) {
    if (!(job.angles || job.pro) || job.product.usage !== undefined) return Promise.resolve();
    if (!readings.has(job.id)) readings.set(job.id, readProduct(job).finally(() => readings.delete(job.id)));
    return readings.get(job.id);
  }
  async function readProduct(job) {
    try {
      const found = await readingOf(job);
      absorb(job, found);
      job.brief.photoProblem = text(found.photo_problem, 160);
    } catch (e) {
      console.error('brief', e.message);
      // Without a language the words would come out in the wrong one: then the product has to be read again.
      if (!job.product.language) job.brief = { status: 'failed', error: e.message };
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
    `The video lasts ${job.seconds} seconds${core.isMultiShot(job.seconds) ? `, ${core.shotsFor(job)} shots joined by cuts` : ', one unbroken take'}.`,
  ].filter(Boolean).join('\n');

  const NO_PRICE = 'No price given, so none is said.', NO_SIZE = 'No size given, so the scale may be wrong.';
  const missing = (product) => [product.price ? '' : NO_PRICE, product.size ? '' : NO_SIZE].filter(Boolean);

  /** The director's options for this product: angle, words and tone together. If it fails, the plain skeleton is filmed. */
  async function direct(job) {
    job.direct = { status: 'working' };
    save(job);
    const gaps = [
      job.photos.product.length === 1 ? 'Only one product photo: its other sides will be guessed.' : '',
      ...missing(job.product),
    ];
    delete job.lines;
    delete job.scenes;
    let plan = {}, proposed = [];
    // The angles of each length have their own writer, asked at the same time. Typed words leave out the lengths they do not fit.
    const lengths = job.angles ? core.LENGTHS.filter((l) => core.wordCount(job.say) <= core.spokenLimit(l.seconds, job.pace)) : [null];
    try {
      const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
      job.filming = core.cameraMode(job.camera, job.type);
      const lessons = [...lessonsFor(job, 'strategy'), ...lessonsFor(job, 'line')], approved = approvedFor(job);
      let failed = null;
      const plans = await Promise.all(lengths.map(async (l) => {
        try { return await agents.direct({ job: l ? { ...job, seconds: l.seconds } : job, images, lessons, approved }); }
        catch (e) { failed = { e, label: l?.label }; return null; }
      }));
      if (!plans.some(Boolean)) throw failed.e;
      if (failed) gaps.unshift(`The ${failed.label} ideas did not answer (${failed.e.message}), so plain ones are offered.`);
      // What is said about the whole product and place is taken from the first writer that answered.
      plan = plans.find(Boolean);
      if (!job.place && job.product.room && !job.photos.environment?.length && job.sheets.environment?.status !== 'ready') plan = { ...plan, place: job.product.room };
      proposed = plans.flatMap((p, i) => (Array.isArray(p?.options) ? p.options : []).slice(0, 3).map((c) => (lengths[i] ? { ...c, seconds: lengths[i].seconds } : c)));
    } catch (e) {
      trace('director_failed', job, { code: codeOf(e) });
      gaps.unshift(`The orchestrator did not answer (${e.message}), so the plain way of filming is used.`);
    }
    // A concept that makes a promise is dropped before anyone can choose it.
    const refused = [];
    const concepts = proposed
      .map((c) => ({ ...(job.angles ? { angle: c?.angle, seconds: c.seconds } : {}), idea: text(c?.idea, 300), ...(c?.asks ? { asks: text(c.asks, 200) } : {}), ...(c?.answer && !core.riskyWords(c.answer, core.ownWords(job), core.isCare(job)) ? { answer: text(c.answer, 300) } : {}), ...(c?.goal ? { goal: text(c.goal, 200) } : {}), ...(c?.shows ? { shows: text(c.shows, 160) } : {}), ...(c?.who ? { who: text(c.who, 160) } : {}), ...(c?.reaction ? { reaction: text(c.reaction, 100) } : {}), line: text(c?.line, core.maxSpoken(c?.seconds ?? job.seconds)), tone: Object.hasOwn(TONES, c?.tone) ? c.tone : 'excited' }))
      .filter((c) => c.idea)
      .filter((c) => {
        const word = core.riskyWords(c.idea, core.ownWords(job), core.isCare(job));
        const reason = word ? `"${word}" is a promise you need proof for.` : refuseNote(c.idea);
        if (reason) refused.push(`An idea was refused: ${reason}`);
        return !reason;
      });
    learn(refused, job.owner, 'strategy');
    if (proposed.length && !concepts.length) gaps.unshift('Every idea proposed made a promise or showed a child, so the video follows the usual action of its format.');
    // In the angles flow the shop picks, so every option is shown, each with its line checked.
    if (job.angles) concepts.splice(0, concepts.length, ...(await angled(job, concepts, lengths, (early) => { job.direct = { status: 'working', early }; save(job); })));
    // The words decide which option is filmed: each line is checked, and the best one that passes brings its angle with it.
    const spoken = !job.angles && TYPES[job.type].spoken && !job.say && concepts.some((c) => c.line);
    let at = 0, by = null;
    if (spoken) {
      job.lines = await judged(job, concepts.map((c) => ({ line: c.line, tone: c.tone })));
      if (job.lines.chosen !== null) {
        ({ chosen: at, by } = job.lines);
        job.lines.options[at] = await proof(job, job.lines.options[at]);
      }
    }
    const { line: _, problems: __, ...chosen } = concepts[at] ?? { idea: '', tone: 'excited' };
    job.direct = {
      status: 'ready', ...chosen, concepts, insight: text(plan.insight, 300), ideaBy: by === 'Jev' ? 'Jev' : null, way: 0,
      reaction: text(chosen.reaction || plan.reaction, 100), ambience: text(plan.ambience, 160), place: Object.hasOwn(PLACES, plan.place) ? plan.place : null, setting: Object.hasOwn(PLACES, plan.place) ? PLACES[plan.place].label : text(plan.place_words, 200),
      photoUnusable: plan.photo_shows_product === false,
      unresolved: [...gaps, ...(Array.isArray(plan.unresolved) ? plan.unresolved.slice(0, 5) : [])].map((g) => text(g, 160)).filter(Boolean),
    };
    save(job);
    trace('angles_ready', job);
  }

  /** One worker's answer, read by its own reviewer against the main idea: the faults it sees. Advice only, so silence is no fault. */
  async function review(worker, job, idea, work) {
    if (!jev?.review || !idea) return [];
    try {
      const found = await jev.review(`The shop's text:\n${shopText(job)}\n\n${usageCard(job)}\n\nThe main idea of the video:\n${idea}\n\nThe work to review:\n${typeof work === 'string' ? work : JSON.stringify(work)}`, reviewOf(worker, job));
      if (found.length) trace('sent_back', job, { worker, faults: found.length });
      return found;
    } catch (e) { console.error('review', e.message); return []; }
  }

  /** What is wrong with the photo may be known only after the ideas are. */
  function photoNote(job) {
    const said = job.brief.photoProblem && `Product photo: ${job.brief.photoProblem}`.slice(0, 160);
    if (said && !job.direct.unresolved?.includes(said)) { job.direct.unresolved = [said, ...(job.direct.unresolved ?? [])]; save(job); }
  }

  /** A product used in the wrong place or the wrong way: the one fault of the pictures that stops a video before it is paid for. */
  async function misuse(job, shots) {
    const seen = wrongShots(job, shots.map((s) => `${s.action}. ${s.silent ?? ''}`));
    if (seen.length || !jev?.review) return seen;
    const { item, ...rest } = MISUSE, ask = usageOf(job).items.length ? { ...rest, item } : rest;
    try {
      const found = await jev.review(`The product: ${job.product.name}\n\n${usageCard(job)}\n\nThe shots of the video:\n${shots.map((s, i) => `${i + 1}. ${s.framing}. ${s.action}`).join('\n')}`, ask);
      return found.map((f) => `${WRONG}: ${f}`);
    } catch (e) { console.error('misuse', e.message); return []; }
  }

  /** A spoken brief is held to the same check as every line, and every brief to the usage card. */
  async function briefCheck(job, brief) {
    const out = briefProblems(job, brief), wrong = out.some((p) => p.startsWith(WRONG)) ? Promise.resolve([]) : misuse(job, brief.beats);
    if (!out.length && TYPES[job.type].spoken) {
      const found = await lineProblems(job, spokenAs(job, heardIn(brief)));
      out.push(...found);
      if (jev && found.some((p) => /^(The script|Spoken words or text) /.test(p))) {
        const shots = await Promise.all(brief.beats.flatMap((b, i) => [b.reply, b.says].filter(Boolean).map(async (line) => {
          const own = await claims(job, shopText(job), `The presenter says: "${spokenAs(job, line)}"`);
          return own.found.length ? `Shot ${i + 1}, "${line}": keep to what the description states, or make it a question.` : '';
        })));
        out.push(...shots.filter(Boolean));
      }
    }
    return [...new Set([...out, ...(await wrong)])];
  }

  /** Six angles for a Pro job. A brief already there stays as it is. */
  async function planAngles(job) {
    const before = job.direct, avoid = (job.pro.options ?? []).map((a) => a.idea);
    job.direct = { ...(job.pro.brief ? before : {}), status: 'working' };
    save(job);
    try {
      const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
      job.pro.options = await writeAngles({ agents, job, images, avoid });
      job.direct = job.pro.brief ? { ...before, error: undefined } : { status: 'angles' };
      trace('angles_ready', job);
    } catch (e) {
      job.direct = job.pro.brief ? { ...before, error: e.message } : job.pro.options ? { status: 'angles', error: e.message } : { status: 'failed', error: e.message };
      trace('director_failed', job, { code: codeOf(e) });
    }
    save(job);
  }

  /** The Pro workers write a brief and stop. Nothing is drawn until a person approves it. */
  async function planPro(job, pickedBefore = job.pro.picked, secondsBefore = job.seconds) {
    const previous = job.pro.brief;
    job.direct = { status: 'working' };
    save(job);
    try {
      await noteProduct(job);
      if (job.brief.status === 'failed') throw new Error(job.brief.error);
      const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
      const made = await writeBrief({ agents, job, images, lessons: lessonsFor(job, 'line'), check: (b) => briefCheck(job, b), review: (step, idea, work) => review(`pro_${step}`, job, idea, work) });
      job.pro.brief = made.brief;
      job.pro.review = made.review;
      job.direct = { status: 'review', problems: made.problems, photoUnusable: !made.photoShowsProduct };
      trace('brief_ready', job);
    } catch (e) {
      // The brief that is kept was written for the angle picked before.
      if (previous) { job.pro.picked = pickedBefore; job.seconds = job.wantedSeconds = secondsBefore; }
      job.direct = previous ? { status: 'review', problems: [], error: e.message } : job.pro.options ? { status: 'angles', error: e.message } : { status: 'failed', error: e.message };
      trace('director_failed', job, { code: codeOf(e) });
    }
    save(job);
  }

  const proIdle = (job) => {
    if (!job.pro) throw fail(400, 'This video has no brief.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (demoBusy(job)) throw fail(409, 'Wait for the demo to finish.');
    if (job.brief.status !== 'ready' || job.direct?.status === 'working' || job.script.status === 'working' || Object.values(job.sheets).some((s) => s.status === 'working')) throw fail(409, 'Already working.');
  };

  /** The usage card as a person corrected it. An untouched card keeps its "guessed" mark. */
  function takeUsage(job, input) {
    if (!input || typeof input !== 'object') return;
    const was = usageOf(job), now = cleanUsage({ ...was, ...input, stated: was.stated }, job);
    if (!isDeepStrictEqual(was, now)) job.product.usage = { ...now, stated: true };
  }

  /** The brief as the professional left it is checked again, applied, and only then are the pictures drawn. */
  async function approveBrief(jobId, input) {
    const job = get(jobId);
    proIdle(job);
    if (!job.pro.brief) throw fail(409, 'There is no brief yet.');
    if (job.direct?.photoUnusable) throw fail(409, 'The photo does not show the product. Start again with a clear photo of it.');
    const brief = cleanBrief(input?.brief ?? job.pro.brief, job);
    takeUsage(job, input?.usage);
    const before = job.direct;
    job.direct = { status: 'working' }; // a second click is refused while the words are checked
    let problems;
    try { problems = await briefCheck(job, brief); }
    catch (e) { job.direct = before; throw e; }
    // How often the brief is taken as written is the measure of its quality. Only counts are logged, never the words.
    const written = (b) => [b.idea, ...b.beats.flatMap((x) => [x.says, x.reply, x.feel, x.face, x.framing, x.action, x.sfx, x.silent])];
    const old = written(job.pro.brief), edited = written(brief).filter((v, i) => v !== old[i]).length;
    trace(problems.length ? 'brief_refused' : 'brief_approved', job, { edited, problems: problems.length });
    if (problems.length) {
      job.pro.brief = brief;
      job.pro.approved = false;
      job.direct = { status: 'review', problems };
      save(job);
      return { job, done: Promise.resolve() };
    }
    applyBrief(job, brief, spokenAs);
    job.pro.approved = true;
    delete job.earlier;
    job.script = { status: 'none' };
    // The brief check read both voices together. The main voice's words are the line the script is written around.
    if (TYPES[job.type].spoken) job.lines = { options: [{ line: spokenAs(job, lineOf(brief)), how: TONES[brief.tone].label, tone: brief.tone, problems: [] }], chosen: 0, by: 'you', done: true };
    save(job);
    return { job, done: run(jobId) };
  }

  /** Six other angles, the brief for a picked one, or another brief with what should change. Free: text only. */
  function replan(jobId, input) {
    const job = get(jobId);
    proIdle(job);
    takeUsage(job, input?.usage);
    if (input?.more === true) return { job, done: planAngles(job) };
    const pickedBefore = job.pro.picked, secondsBefore = job.seconds;
    if (input?.angle !== undefined) {
      const offered = job.pro.options?.[input.angle];
      if (!Number.isInteger(input.angle) || !offered) throw fail(400, 'Pick one of the angles.');
      const picked = { ...offered, who: text(input.edit?.who ?? offered.who, 200), idea: text(input.edit?.idea ?? offered.idea, 300), hook: text(input.edit?.hook ?? offered.hook, 240) };
      if (!picked.idea) throw fail(400, 'The angle needs its idea.');
      const problem = angleProblem(job, picked);
      if (problem) throw fail(400, problem);
      job.pro.picked = picked;
      if (offered.seconds) job.seconds = job.wantedSeconds = offered.seconds;
    }
    const change = text(input?.note, 500);
    if (refuseNote(change)) throw fail(400, refuseNote(change));
    trace('brief_rewritten', job, { asked: change ? 1 : 0 });
    job.pro.change = change;
    job.pro.approved = false;
    job.script = { status: 'none' };
    return { job, done: job.pro.brief || job.pro.picked ? planPro(job, pickedBefore, secondsBefore) : planAngles(job) };
  }

  /** Three angles for each length, with distinct titles. A line that fails gets one more try from the line writer, else it says why. `show` gets each idea at once, and its words as soon as they are checked. */
  async function angled(job, proposed, lengths, show = () => {}) {
    const list = lengths.flatMap(({ id, seconds }) => {
      const theirs = proposed.filter((c) => c.seconds === seconds);
      const own = theirs.length ? theirs : FALLBACK[id].map(([angle, idea]) => ({ angle, idea, seconds, line: '', tone: 'excited' }));
      const free = anglesFor(id, job), used = new Set();
      return own.map((c) => {
        const angle = free.includes(c.angle) && !used.has(c.angle) ? c.angle : free.find((k) => !used.has(k) && !own.some((o) => o.angle === k)) ?? free.find((k) => !used.has(k));
        used.add(angle);
        // What the video is for is set by code, so no model can leave it out or change it.
        return { ...c, angle, goal: ANGLE_WRITERS[id].angles[angle] };
      });
    });
    const spoken = TYPES[job.type].spoken && !job.say;
    const early = list.map(({ angle, seconds, idea }) => ({ angle, seconds, title: ANGLES[angle], idea, line: '', ready: false }));
    show([...early]);
    return Promise.all(list.map(async (c, i) => {
      const done = await checked(c);
      early[i] = { ...early[i], line: done.line && !done.problems.length ? done.line : '', ready: true };
      show([...early]);
      return done;
    }));
    async function checked({ angle, seconds, idea, asks, answer, goal, shows, who, reaction, line, tone }) {
      // The words are held to the length of their own angle.
      const sized = { ...job, angles: true, seconds };
      // The goal and what is shown stay with the angle: the later steps are held to them.
      const out = (fields) => ({ angle, seconds, title: ANGLES[angle], idea, ...(asks ? { asks } : {}), ...(answer ? { answer } : {}), ...(goal ? { goal } : {}), ...(shows ? { shows } : {}), ...(who ? { who } : {}), ...(reaction ? { reaction } : {}), line: '', tone, problems: [], ...fields });
      if (!spoken) return out();
      // Only a refused line costs a second call here. The line the shop picks is reviewed and proofread then (polish).
      const first = line ? (await judged(sized, [{ line, tone }])).options[0] : null;
      const passed = (option) => out({ line: option.line, tone: option.tone ?? tone });
      if (first && !first.problems.length) return passed(first);
      if (first) trace('first_line_refused', sized, { words: core.wordCount(first.line), problems: first.problems.length });
      if (agents.lines) {
        try {
          const view = { ...sized, lines: undefined, direct: { idea, goal, shows, asks, answer, who } };
          const found = await agents.lines({ job: view, lessons: lessonsFor(job, 'line'), problems: first ? refusals(sized, [first]) : [], approved: approvedFor(job) });
          const now = await judged(sized, found.options ?? []);
          if (now.chosen !== null) return passed(now.options[now.chosen]);
        } catch (e) { console.error('lines', e.message); }
      }
      return out({ line: first?.line ?? '', problems: first?.problems ?? ['No line was written yet.'] });
    }
  }

  /** Everything that comes before the paid video, run in the order the charters ask for. */
  async function run(jobId, kinds) {
    const job = get(jobId);
    if (job.brief.status === 'working' || job.direct?.status === 'working') throw fail(409, 'Already working.');
    if (job.brief.status === 'failed') job.writes = (job.writes ?? 0) + 1; // reading again counts as a try
    if (job.brief.status !== 'ready') await readBrief(job);
    if (job.brief.status !== 'ready') return;
    // Where and how the product is used is known before the first idea: an idea built on a guess filmed a hair oil on a hand.
    await noteProduct(job);
    if (job.brief.status !== 'ready') return;
    if (job.pro && !job.pro.approved) {
      if (!job.pro.brief && !job.pro.picked) return void await planAngles(job);
      return planPro(job);
    }
    const drawn = (kinds ?? Object.keys(job.sheets).filter((k) => job.sheets[k].status !== 'ready')).filter((k) => !job.sheets[k]?.preset && !job.sheets[k]?.shared);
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
      orchestrator: async () => { if (job.direct?.status !== 'ready') await direct(job); photoNote(job); return !job.direct.photoUnusable; },
      // The words need the idea only, so they are written while the pictures are drawn. Without them the writer asks again.
      // An angles job has no words or shots to prepare until the shop picks an angle.
      ...(job.angles ? {} : { lines: async () => { await linesFor(job).catch((e) => console.error('lines', e.message)); } }),
      // The shots are written for this product and these words; the plain skeleton is filmed only when nobody answers.
      ...(job.angles ? {} : { scenes: async () => { await scenesFor(job).catch((e) => console.error('scenes', e.message)); } }),
      ...Object.fromEntries(sheetWork),
      writer: async () => {
        if (!sheetsReady(job)) return false;
        if (job.angles) return; // written below, once an angle is picked
        await writeScript(jobId).done;
      },
    });
    // Also after a redraw that failed: an angle picked meanwhile still has to be written for the picture in hand.
    if (job.angles) await startPicked(job);
  }

  /** The videos made together, in order. Jobs of another key never count. */
  const packOf = (job) => (job.pack ? [...jobs.values()].filter((j) => j.pack?.id === job.pack.id && j.owner === job.owner).sort((a, b) => a.pack.at - b.pack.at) : []);
  /** The job itself and, for the first video of a pack, the others that are written with it. */
  const together = (job) => (job.pack?.id === job.id ? [job, ...packOf(job).filter((j) => j !== job)] : [job]);

  /** The pictures of one video given to another: the same files, nothing drawn and nothing paid. */
  function share(from, job) {
    let changed = false;
    for (const [kind, sheet] of Object.entries(from.sheets)) {
      if (sheet.status !== 'ready' || job.sheets[kind]?.from === sheet.file) continue;
      writeFileSync(path(job, sheet.file), readFileSync(path(from, sheet.file)));
      job.sheets[kind] = { ...structuredClone(sheet), shared: true, from: sheet.file };
      changed = true;
    }
    return changed;
  }

  /** A new video of the same product: its own folder, script and approval, with the pictures of the first. */
  function sibling(head, fields = {}) {
    const job = {
      ...structuredClone({
        owner: head.owner, type: head.type, wantedSeconds: head.seconds, seconds: head.seconds, aspect: head.aspect, product: head.product, direction: head.direction,
        notes: head.notes, choices: head.choices, place: head.place, camera: head.camera, pace: head.pace, say: head.sayFirst ?? head.say, confirmed: head.confirmed === true,
        voices: head.voices ?? [], reference: head.reference ?? '', photos: head.photos, brief: head.brief, direct: head.direct,
      }),
      id: id(), createdAt: new Date().toISOString(), angles: true, reuse: false,
      sheets: Object.fromEntries(Object.keys(head.sheets).map((k) => [k, { status: 'none', shared: true }])),
      script: { status: 'none' }, video: { status: 'idle' }, feedback: null, ...fields,
    };
    mkdirSync(join(jobsDir, job.id));
    for (const file of Object.values(job.photos).flat()) writeFileSync(path(job, file), readFileSync(path(head, file)));
    jobs.set(job.id, job);
    share(head, job);
    save(job);
    return job;
  }

  /** Writes what was picked, as soon as the pictures are there. Called from several places; a script is started once. */
  function startPicked(head) {
    if (!head.picked || head.direct?.status !== 'ready' || !sheetsReady(head)) return Promise.resolve();
    return Promise.all(together(head).map((job) => {
      // A redrawn picture reaches the others too, and their scripts are written again for it.
      if (job !== head && !busy(job) && job.video.status !== 'done' && job.script.status !== 'working' && share(head, job)) { job.script = { status: 'none' }; save(job); }
      return job.script.status === 'none' && !busy(job) && sheetsReady(job) ? writeScript(job.id).done : null;
    }));
  }

  // A new idea starts its shots from nothing. Jobs made before the skeleton carry the name of a ready-made one: it goes.
  const FRESH = { way: 0, avoid: undefined, pattern: undefined, patternBy: undefined, tried: undefined };
  /** The length an angle was written for. Angles saved before each had its own share the one of their set. */
  const secondsOf = (job, index) => job.direct.concepts[index].seconds ?? job.direct.seconds ?? job.seconds;
  /** Makes a job's direction the picked angle, with its length and the line that was checked for it. */
  function takeAngle(job, index) {
    const { line, problems, angle, title, idea, asks, answer, goal, shows, who, reaction, tone } = job.direct.concepts[index];
    const seconds = secondsOf(job, index);
    job.seconds = job.wantedSeconds = seconds;
    // Words typed for one script stay with that script: a newly picked angle says its own line again.
    if (job.sayFirst !== undefined) { job.say = job.sayFirst; delete job.sayFirst; }
    for (const k of ['lines', 'line', 'scenes', 'earlier']) delete job[k];
    Object.assign(job.direct, { angle, title, idea, asks, answer, goal, shows, who, reaction: reaction ?? job.direct.reaction, tone, ideaBy: 'you', ...FRESH });
    if (line && !problems.length && !core.stalePrice(line, job)) job.lines = { options: [{ line, how: TONES[tone]?.label ?? '', tone, problems: [] }], chosen: 0, by: 'you', done: true, unread: true };
    job.picked = { angles: [index], seconds };
    job.script = { status: 'none' };
  }

  /** The shop picks one angle, or up to three of one length for a pack. Nothing is paid for here. */
  function pick(jobId, input) {
    const job = get(jobId);
    if (!job.angles) throw fail(400, 'This video has no angles to pick.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (job.direct?.status !== 'ready' || job.brief.status !== 'ready') throw fail(409, 'The angles are not ready yet.');
    if (job.direct.photoUnusable) throw fail(409, 'The photo does not show the product. Start again with a clear photo of it.');
    const old = together(job).slice(1);
    if ([job, ...old].some((j) => j.script.status === 'working')) throw fail(409, 'Wait for the script to finish.');
    if ([job, ...old].some(demoBusy)) throw fail(409, 'Wait for the demo to finish.');
    const angles = input?.angles;
    if (!Array.isArray(angles) || angles.length < 1 || angles.length > 3 || new Set(angles).size !== angles.length || !angles.every((i) => Number.isInteger(i) && job.direct.concepts[i])) throw fail(400, 'Pick one, two or three of the angles.');
    const seconds = secondsOf(job, angles[0]);
    if (angles.some((i) => secondsOf(job, i) !== seconds)) throw fail(400, 'A pack holds angles of one length.');
    if (core.wordCount(job.sayFirst ?? job.say) > core.spokenLimit(seconds, job.pace)) throw fail(400, `What they say is too long for ${seconds} seconds: at most ${core.spokenLimit(seconds, job.pace)} words. Choose a longer video or shorten it.`);
    const videos = codes?.limit(job.owner);
    if (videos !== undefined && videos <= 1 && angles.length > 1) throw fail(403, 'This code makes one video, so pick one angle.');
    if (videos !== undefined && usedBy(job.owner).writes + angles.length > videos * TRIES.writes) throw fail(403, 'This code has used all its tries.');
    // A video of the old pack that was never written is used again; one that was written stays as a video of its own.
    const spare = old.filter((j) => j.script.status === 'none' && !j.writes && j.video.status === 'idle');
    for (const j of old) { delete j.pack; save(j); }
    delete job.pack;
    const pack = [job];
    for (const index of angles.slice(1)) {
      const other = spare.shift() ?? sibling(job);
      delete other.hidden;
      takeAngle(other, index);
      pack.push(other);
    }
    for (const j of spare) { j.hidden = true; save(j); }
    takeAngle(job, angles[0]);
    job.picked = { angles: [...angles], seconds };
    if (angles.length > 1) pack.forEach((j, i) => { j.pack = { id: job.id, at: i + 1, of: angles.length }; });
    pack.forEach(save);
    const done = startPicked(job);
    return { job, pack: job.pack ? pack : [], done };
  }

  /** "This one worked": new openings in the same spirit, for the same pictures. */
  function more(jobId) {
    const job = get(jobId);
    if (job.video.status !== 'done') throw fail(409, 'There is no finished video yet.');
    if (!sheetsReady(job)) throw fail(409, 'Wait for the pictures to finish.');
    const videos = codes?.limit(job.owner);
    if (videos !== undefined && usedBy(job.owner).writes + 1 > videos * TRIES.writes) throw fail(403, 'This code has used all its tries.');
    feedback(jobId, 'good');
    const at = job.picked?.angles[0], concept = job.direct?.concepts?.[at];
    const next = sibling(job, {
      wantedSeconds: core.LENGTHS[0].seconds, seconds: core.LENGTHS[0].seconds, say: '', direct: { status: 'none' }, writes: 1,
      like: { title: concept?.title ?? job.direct?.title ?? '', idea: job.direct?.idea ?? '', line: job.video.said ?? '' },
    });
    return { job: next, pack: [], done: run(next.id) };
  }

  /** "Try again": carries on from whatever stopped. */
  function tryAgain(jobId, edited) {
    const job = get(jobId);
    if (job.angles && edited === undefined) {
      // A waiting video of a pack has no pictures of its own to draw: the first one does.
      const head = job.pack && !sheetsReady(job) ? get(job.pack.id) : job;
      if (head.brief.status !== 'ready' || head.direct?.status !== 'ready' || !sheetsReady(head)) {
        if (Object.values(head.sheets).some((s) => s.status === 'working')) throw fail(409, 'Wait for the pictures to finish.');
        return { job, done: run(head.id) };
      }
      if (!job.picked) throw fail(409, 'Pick an angle first.');
      if (head !== job) return { job, done: startPicked(head) };
    }
    if (job.pro && !job.pro.approved) return { job, done: run(jobId) };
    return job.brief.status === 'ready' ? writeScript(jobId, edited) : { job, done: run(jobId) };
  }

  /** How the finished video is dressed in the browser. Free: nothing is made here. */
  function finish(jobId, input) {
    const job = get(jobId);
    if (!job.video.file) throw fail(409, 'There is no video yet.');
    job.finish = {
      captions: input?.captions === true, look: LOOK_IDS.includes(input?.look) ? input.look : LOOK_IDS[0],
      text: text(input?.text, 600), price: text(input?.price, 40), cta: text(input?.cta, 60), end: input?.end === true,
    };
    save(job);
    return job;
  }

  /** What is wrong with a piece of post text, checked like a spoken line. `known` is everything the shop stated. */
  function postProblem(job, piece, known) {
    const word = core.riskyWords(piece, core.ownWords(job), core.isCare(job));
    if (word) return `"${word}" is a promise you need proof for.`;
    const invented = core.madeUp(piece, known);
    if (invented) return invented;
    const stale = core.stalePrice(piece, job);
    if (stale) return stale;
    const digits = (v) => String(v).match(/\p{N}+(?:[.,]\p{N}+)*/gu) ?? [];
    if (digits(piece).some((n) => !digits(known).includes(n))) return 'It gives a number or a price the shop did not give.';
    if (ORDER.test(piece) && !ORDER.test(known)) return 'It tells the buyer how to order, which the shop did not choose.';
    return null;
  }

  function post(jobId) {
    const job = get(jobId);
    if (!job.video.file) throw fail(409, 'There is no video yet.');
    if (job.post?.status === 'working') throw fail(409, 'Already working.');
    const before = job.post;
    job.writes = (job.writes ?? 0) + 1;
    job.post = { status: 'working', caption: before?.caption ?? '', hashtags: before?.hashtags ?? [] };
    save(job);
    const done = (async () => {
      try {
        const cta = job.finish?.cta ?? '', known = [shopText(job), cta].join('\n');
        const sentences = (v) => text(v, 1000).split(/(?<=[.!?؟])\s+|\n+/).filter(Boolean);
        let found, problems = [];
        for (let attempt = 0; attempt < 2; attempt++) {
          found = await agents.post({ job, cta, problems });
          problems = [...new Set([...sentences(found.caption), ...(found.hashtags ?? [])].map((p) => postProblem(job, p, known)).filter(Boolean))];
          if (!problems.length) break;
        }
        const caption = sentences(found.caption).filter((p) => !postProblem(job, p, known)).join(' ');
        const hashtags = [...new Set((found.hashtags ?? []).map((h) => text(h, 60).replace(/[#\s]+/g, '')).filter((h) => h && !postProblem(job, h, known)).map((h) => `#${h}`))].slice(0, 6);
        if (!caption) throw new Error('Nothing that was written could be used. Try again.');
        job.post = { status: 'ready', caption, hashtags, error: null };
        trace('post_ready', job);
      } catch (e) {
        trace('post_failed', job, { code: codeOf(e) });
        job.post = { ...job.post, status: 'failed', error: e.message };
      }
      save(job);
    })();
    return { job, done };
  }

  // Counted from the moment a job is made: its pictures are drawn later, and quick requests must not all slip through.
  const planned = (job) => Math.max(job.draws ?? 0, job.brief.status === 'ready' ? Object.values(job.sheets).filter((s) => !s.saved && !s.preset && !s.shared).length : 2);
  const usedBy = (owner) => [...jobs.values()].filter((j) => j.owner === owner).reduce((t, j) => ({ draws: t.draws + planned(j), writes: t.writes + (j.writes ?? 0) }), { draws: 0, writes: 0 });

  /** Throws when this picture may not be drawn now. */
  function mayDraw(job, kind) {
    if (job.pro && !job.pro.approved) throw fail(409, 'Approve the brief first.');
    const sheet = job.sheets[kind];
    if (!sheet) throw fail(400, 'This video type has no such sheet.');
    if (sheet.shared) throw fail(409, 'These pictures come from the first video. Redo them there.');
    if (together(job).some((j) => j !== job && j.script.status === 'working')) throw fail(409, 'Wait for the script to finish.');
    if (job.direct?.photoUnusable) throw fail(409, 'The photo does not show the product. Start again with a clear photo of it.');
    if (sheet.status === 'working') throw fail(409, 'That sheet is already being made.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (job.script.status === 'working') throw fail(409, 'Wait for the script to finish.');
    if (together(job).some(demoBusy)) throw fail(409, 'Wait for the demo to finish.');
    const videos = codes?.limit(job.owner);
    if (videos !== undefined && usedBy(job.owner).draws - planned(job) + Math.max(planned(job), (job.draws ?? 0) + 1) > videos * TRIES.draws) throw fail(403, 'This code has used all its tries.');
  }

  /** One sheet: the sheet agent writes the prompt, Seedream draws it. */
  function makeSheet(jobId, kind) {
    const job = get(jobId);
    const sheet = job.sheets[kind];
    if (sheet?.preset) return { job, done: Promise.resolve() };
    mayDraw(job, kind);
    // A second person or place has its own kind, drawn like the first from its own description.
    const base = kind.replace('2', ''), second = base !== kind;
    const photos = job.photos[kind] ?? [];
    // A model photo is read by the agent only. Seedream never receives it, so the real face cannot be copied.
    const drawFrom = base === 'environment' ? photos : [];
    const spendId = id();
    setLedger(core.reserve(ledger, spendId, sheetPrice(job, kind), cap));
    job.draws = (job.draws ?? 0) + 1;
    Object.assign(sheet, { status: 'working', error: null });
    delete sheet.charge;
    // The script was written for the old sheets. It comes back if no new one arrives.
    if (job.script.status === 'ready') job.earlier = { script: job.script, files: files(job) };
    job.script = { status: 'none' };
    save(job);
    const done = (async () => {
      let sent = false;
      try {
        // A place photo says where by itself; otherwise the chosen place leads the shop's words.
        const chosen = base === 'character' ? choiceWords(second ? job.pro.companion : job.choices, job.type) : !second && !photos.length && job.place ? `${CHOICES.place[job.place]}` : '';
        const setting = base !== 'environment' || photos.length ? '' : second ? job.notes[kind] : !job.place ? job.direct?.setting || TYPES[job.type].defaults.setting : '';
        const ask = (problems) => agents.sheet({
          kind: base, who: TYPES[job.type].who, note: [chosen, job.notes[kind], base === 'environment' && job.direction ? `For the whole video the shop asks (use what concerns the place): ${job.direction}` : ''].filter(Boolean).join('. '), typeId: job.type, product: job.product,
          idea: second ? '' : job.direct?.idea, problems, setting,
          images: photos.map((f, i) => image(job, f, base === 'environment' ? `Place photo ${i + 1}` : `Model photo ${i + 1}, style guide only`)),
        });
        // Checked before the image is paid for: one retry, then the bad clauses are cut.
        const words = core.productWords(job.product.name);
        const alone = base === 'environment', max = alone ? 2500 : 1500;
        let prompt, layout, description, short;
        // A new invented person each time, written by code. A model photo still goes to the agent, as a style guide.
        if (persona && !alone && !photos.length) {
          ({ prompt, description, short } = persona({ who: TYPES[job.type].who, type: job.type, choices: second ? job.pro.companion : job.choices, note: core.softNote(job.notes[kind]), wish: job.direction, product: `${job.product.name} ${job.product.description}` }));
        } else if (persona && alone && !second && !photos.length && !job.notes.environment && (job.place ?? job.direct?.place)) {
          // A place from the list is written by code as well, in no time.
          const made = newPlace({ place: job.place ?? job.direct.place, type: job.type, words });
          ({ layout, prompt: description } = made);
          prompt = `${made.prompt} ${core.PHOTO_LOOK}`;
          // What the director heard belongs to its place: in another place the list of that place is used.
          if (job.direct?.place && job.place && job.place !== job.direct.place) delete job.direct.ambience;
          job.direct && (job.direct.place = job.place ?? job.direct.place);
        } else {
          ({ prompt, layout, who: short } = await ask([]));
          const problems = [...core.lintSheet(prompt, words, max, alone), ...(showsChild(prompt) ? ['Describe adults only, 20 or older.'] : []),
            ...(second ? [] : await review(base, job, `${ideaOf(job)}\nThe shop asked for: ${[chosen, job.notes[kind], setting].filter(Boolean).join('. ') || 'nothing more'}`, prompt))];
          if (problems.length) ({ prompt, layout, who: short } = await ask(problems));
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
        trace('sheet_ready', job, { kind });
        Object.assign(sheet, { status: 'ready', saved: false, file: store(job, kind, out.bytes, ext), prompt: untagged(description ?? prompt), who: text(short, 160), layout: core.roomOnly(untagged(layout)), setting });
      } catch (e) {
        const entry = ledger.find((x) => x.id === spendId);
        if (entry?.status === 'reserved') setLedger(core.settle(ledger, spendId, sent && e.maybeBilled ? 'spent' : 'released'));
        const after = ledger.find((x) => x.id === spendId);
        // What the spending record says: given back, counted after an answer, or counted because nobody knows.
        const charge = after?.status === 'released' ? { status: 'none' } : { status: e.maybeBilled ? 'unknown' : 'charged', usd: after?.usd ?? 0 };
        // The picture in hand was paid for: it stays.
        Object.assign(sheet, { status: sheet.file ? 'ready' : 'failed', error: e.message, charge });
        trace('sheet_failed', job, { kind, code: codeOf(e), charge: charge.status });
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
    // Naming the product is not a claim, also when the name was read from the photo.
    job.product.description && job.product.name ? `Product name: ${job.product.name}` : '',
    job.direction ? `The shop also states: ${job.direction}` : '',
    job.confirmed && job.product.fact ? `Main fact: ${job.product.fact}` : '',
    // Words the shop typed itself are its own statement: without them its true facts were refused as invented.
    job.say ? `The shop also states: ${job.say}` : '',
    job.product.price ? `Price: ${job.product.price}` : '',
    job.product.size ? `Size: ${job.product.size}` : '',
  ].filter(Boolean).join('\n');

  // Words that passed the claim check alone, with the shop's text they were read against. They are not judged a second time inside the script.
  const cleared = new Set();
  const lineKey = (job, line) => JSON.stringify([shopText(job), core.isCare(job), line]);
  /** Using the product the normal way is not a claim about it: the reader of a whole script is told what the use is. Never the reader of a line alone. */
  const seenUse = (job) => { const u = job.product.usage; return u && (u.act || u.items.length) ? `\nNormal use, seen in the photo. Showing it is not a claim: ${[AREAS[u.area], u.act, ...u.items.map((i) => i.split(':')[0])].filter(Boolean).join('; ')}.` : ''; };
  /** The script with a line that already passed taken out: everything else in it is still read. Vowel marks are for the voice only. */
  const unread = (job, marked) => { const prompt = unvoiced(marked), line = core.spokenIn(prompt); return !line ? prompt : cleared.has(lineKey(job, line)) ? prompt.replace(`"${line}"`, () => '(the approved words)').replace(/ Says: "[^"]*"/g, ' Says: (the approved words)')
    // The shots cut the sentence in pieces, so it is also given whole: a claim must not hide across a cut.
    : `${prompt}\nAll the words said, in order: "${line}"`; };

  async function check(job, prompt, typed = false) {
    // Demo scripts and those of older jobs are short on purpose; a real one leaves nothing for the video model to guess.
    const hard = [...core.lint(job, prompt), ...(agents.wantsDetail && (job.direct?.pattern || job.direct?.way !== undefined) ? core.unreal(job, prompt) : [])];
    // The last look at where the product goes, also for a script typed by hand.
    if (job.product.usage) hard.push(...wrongShots(job, [prompt]).map((p) => p.replace(' in shot 1', '')));
    const word = core.riskyWords(prompt, core.ownWords(job), core.isCare(job));
    if (job.direct?.photoUnusable) hard.push('The photo does not show the product. Start again with a clear photo of it.');
    if (word) hard.push(`"${word}" is a promise you need proof for.`);
    const stale = job.say ? null : core.stalePrice(core.spokenIn(prompt), job);
    if (stale) hard.push(stale);
    if (typed) {
      if (core.wordCount(core.spokenIn(prompt)) > core.spokenLimit(job.seconds, job.pace)) hard.push(`The sentence is too long to say in ${job.seconds} seconds: at most ${core.spokenLimit(job.seconds, job.pace)} words.`);
      if (showsChild(prompt, job.product.name)) hard.push('Only adults may be in the video: take the child out of the script.');
    }
    const { found, by, silent = false } = await claims(job, shopText(job) + seenUse(job), unread(job, prompt));
    const fault = found.length && by === 'Jev' && job.say ? await atFault(job) : '';
    return { violations: [...hard, ...found, ...(fault ? [fault] : [])], by, silent };
  }
  /** Typed words are filmed as they are, so writing again cannot help: the shop is told which of them to change. */
  async function atFault(job) {
    const parts = job.say.split(/[.!?,;:\n،؛؟]+|\s+(?:and|et)\s+/i).map((w) => w.trim()).filter((w) => core.wordCount(w) > 1).slice(0, 8);
    const bad = await Promise.all(parts.map(async (part) => { const { found, by } = await claims(job, shopText(job), `The presenter says: "${part}"`); return by === 'Jev' && found.length ? part : ''; }));
    const named = bad.filter(Boolean);
    return named.length ? `Change these words in "What they say": ${named.map((w) => `“${w}”`).join(', ')}. Say what the product is, smells like or looks like, not what it does to someone.` : '';
  }

  const keyFor = (job, prompt) => core.approvalKey({ prompt, refs: core.references(job), seconds: job.seconds, aspect: job.aspect, take: job.take });
  const scriptOf = (job, prompt, { violations, by, silent }) => ({
    status: 'ready', prompt, violations: silent ? [...violations, UNCHECKED] : violations,
    key: keyFor(job, prompt), checkedBy: by, unchecked: silent, price: filmPrice(job), files: files(job),
  });

  // Words no person says to a friend.
  const AD_SPEAK = /\b(introducing|discover|unleash|elevate|ultimate|premium|revolution\w*|game[- ]changer|say goodbye|say hello|look no further|transform your|must[- ]have|order now)\b|اكتشف|اكتشفي|قولي وداعا|ثورة/i;

  async function lineProblems(job, line) {
    const out = [], limit = core.spokenLimit(job.seconds, job.pace);
    if (!line) return ['A line is empty.'];
    if (core.wordCount(line) > limit) out.push(`A line has more than ${limit} words.`);
    if (core.badText(line)) out.push('A line has broken punctuation or repeats a sentence.');
    if (AD_SPEAK.test(line)) out.push('A line sounds like an advert: say it the way a person talks.');
    const word = core.riskyWords(line, core.ownWords(job), core.isCare(job));
    if (word) out.push(`"${word}" is a promise you need proof for.`);
    const invented = core.madeUp(line, shopText(job));
    if (invented) out.push(invented);
    const stale = core.stalePrice(line, job);
    if (stale) out.push(stale);
    if (isDarija(job.product.language)) out.push(...checkDarija(line, job.product.name), ...(core.isCare(job) ? careWords(line) : []));
    if (tooShort(job, line)) out.push(`A line has fewer than ${core.spokenFloor(job.seconds, job.pace)} words: the voice talks the whole clip.`);
    // The claim check reads the words alone, before anything is written around them. If it is silent, the whole script is still checked.
    if (!out.length && jev) {
      const { found, silent } = await claims(job, shopText(job), `The presenter says: "${line}"`);
      out.push(...found);
      if (!found.length && !silent) cleared.add(lineKey(job, line));
    }
    return out;
  }

  /** A written line the way the app keeps it. */
  const spokenAs = (job, line) => { const said = text(line, core.maxSpoken(job.seconds)).replace(/["{}\[\]]/g, ''); return isDarija(job.product.language) ? tidyEnd(breathe(spell(said, job.product.name))) : said; };
  const tooShort = (job, line) => core.wordCount(line) < core.spokenFloor(job.seconds, job.pace);

  const writing = new Map(), workKey = (job) => `${job.id}/${job.seconds}`;
  const demoOf = (job) => (job.demoId ? jobs.get(job.demoId) ?? null : null);
  const demoBusy = (job) => { const demo = demoOf(job); return Boolean(demo) && busy(demo); };
  /** The job's lines, written once however many ask for them at the same time. */
  /** A long video ends by asking the viewer something back: its goals need it, and code can see it. */
  const unasked = (job, line) => (job.angles && job.seconds >= 15 && !/[?؟][\s"'»”)]*$/.test(line) ? ['The last sentence must be a real question back to the viewer.'] : []);

  /**
   * The picked line only: one reading by its reviewer, one rewrite when it shows a fault, one proofreading. The rewrite is
   * taken only when it is read as better, so the words the shop picked are not swapped for nothing.
   */
  async function polish(job) {
    let option = job.lines.options[job.lines.chosen];
    const read = async (words) => [...unasked(job, words), ...await review('lines', job, ideaOf(job), words)];
    const faults = await read(option.line);
    if (faults.length && agents.lines) {
      try {
        const found = await agents.lines({ job, lessons: lessonsFor(job, 'line'), problems: refusals(job, [{ ...option, problems: faults }]), approved: approvedFor(job) });
        const top = await bestRead(await judged(job, found.options ?? []), read);
        if (top && top.faults.length < faults.length) option = top.option;
      } catch (e) { console.error('lines', e.message); }
    }
    job.lines = { ...job.lines, options: [await proof(job, option)], chosen: 0, unread: false };
    save(job);
  }

  function linesFor(job, note = '') {
    const unread = !note && job.lines?.unread;
    if (!TYPES[job.type].spoken || job.say || (!unread && (!agents.lines || (job.lines && (job.lines.chosen !== null || job.lines.done))))) return Promise.resolve();
    const key = workKey(job);
    if (!writing.has(key)) writing.set(key, (unread ? polish(job) : writeLines(job, note)).finally(() => writing.delete(key)));
    return writing.get(key);
  }

  const planning = new Map();
  /** The shots of this video, written once from the skeleton and the usage card, and again when the shop asks for a change. */
  function scenesFor(job, note = '') {
    // The shots of an approved brief are the professional's: only their own note changes them.
    if (!agents.scenes || (job.scenes?.changed && !note)) return Promise.resolve();
    const key = workKey(job);
    if (!planning.has(key)) planning.set(key, planScenes(job, note).finally(() => planning.delete(key)));
    return planning.get(key);
  }
  /** Why a planned field cannot be filmed, or ''. Code cannot reword it later, so the planner does. */
  const badPlan = (job, words) => (ON_SCREEN.test(words) ? 'it asks for words on the picture' : core.FILM.test(words) ? 'it asks for a film look' : core.riskyWords(words, core.ownWords(job), core.isCare(job)) ? 'it makes a promise' : core.inventedIn(job, words) ? `it says "${core.inventedIn(job, words)}", which is not in the description` : '');
  async function planScenes(job, note) {
    const images = job.photos.product.map((f, i) => image(job, f, `@Image${i + 1} (product)`));
    const ask = (problems) => agents.scenes({ job, images, lessons: lessonsFor(job), note, problems, avoid: job.direct?.avoid ?? [] });
    const cut = (plan) => plan.shots.slice(0, core.shotsFor(job)).map((s) => ({ framing: core.fit(text(s?.framing, 900), 320), action: core.fit(text(s?.action, 900), 320), sfx: core.fit(text(s?.sfx, 400), 120) }));
    const kept = Boolean(job.scenes?.changed), spoken = job.say || job.lines?.options?.[job.lines.chosen]?.line || '';
    let plan = await ask([]), shots = null, wrong = [];
    // A note about the words goes to the line writer, not to the pictures.
    const words = note && plan?.about_words, pictures = !(note && kept && plan?.about_pictures === false);
    for (let attempt = 0; pictures && plan?.shots?.length; attempt++) {
      const now = cut(plan), idea = [ideaOf(job), note || job.direction ? `The shop asked for: ${note || job.direction}` : ''].filter(Boolean).join('\n');
      const unfit = now.flatMap((s, i) => Object.values(s).map((v) => badPlan(job, v)).filter(Boolean).map((why) => `Shot ${i + 1} cannot be filmed: ${why}.`));
      const [bad, faults] = await Promise.all([misuse(job, now), !attempt ? review('scenes', job, idea, `${JSON.stringify(now)}${spoken ? `\nWords said over them, in order: "${spoken}"\n${core.saidByShot(spoken, job.seconds)}` : ''}`) : []]);
      const problems = [...new Set([...bad, ...unfit, ...shotNotes(now), ...faults])];
      // One rewrite, for everything at once. Advice alone never loses a plan that is free of wrong use.
      if (!shots || bad.length <= wrong.length) { shots = now; wrong = bad; }
      if (!problems.length || attempt) break;
      plan = await ask(problems).catch(() => null);
    }
    if (words) { delete job.lines; await linesFor(job, note); }
    if (!shots) return;
    // Used in the wrong place twice: the plain skeleton, which follows the card, is filmed instead.
    if (wrong.length) {
      trace('wrong_use', job, { shots: wrong.length });
      learn(wrong, job.owner);
      if (job.direct) job.direct.unresolved = [...new Set(['The shots put the product where it does not go, so the plain ones are used. Check "Where it goes" in what we understood.', ...(job.direct.unresolved ?? [])])];
      if (!kept) { save(job); return; }
      throw new Error('That change would use the product in the wrong way, so the shots stay as they were.');
    }
    const safe = (v) => (badPlan(job, v) ? '' : v);
    job.scenes = { changed: true, ambient: safe(core.fit(text(plan?.ambient, 400), 160)), shots: agree(spoken, shots.map((s) => ({ framing: safe(s.framing), action: safe(s.action), sfx: safe(s.sfx) }))) };
    save(job);
  }

  /**
   * One more reading of the line that was chosen, in Darija only and never for words the shop typed itself. The edit
   * passes the same checks as any line; when it fails them, or nobody answers, the line stays as it was.
   */
  async function proof(job, option) {
    if (!agents.proofread || job.say || !option?.line || option.proofed || !isDarija(job.product.language)) return option;
    try {
      const found = await agents.proofread({ job, line: option.line });
      const line = spokenAs(job, found?.line);
      if (!line || line === option.line) return { ...option, proofed: true };
      if ((await lineProblems(job, line)).length) return { ...option, proofed: true };
      trace('proofread', job, { changes: found.changes?.length ?? 0 });
      return { ...option, line, proofed: true };
    } catch (e) { console.error('proofread', e.message); return option; }
  }

  /** Of the lines that passed, the one its reviewer finds the fewest faults in; between equals the one picked as most natural. */
  async function bestRead(now, read) {
    const good = now.options.filter((o) => !o.problems.length).sort((a, b) => (b === now.options[now.chosen]) - (a === now.options[now.chosen]));
    if (!good.length) return null;
    const seen = await Promise.all(good.map((o) => read(o.line)));
    const at = seen.reduce((m, f, i) => (f.length < seen[m].length ? i : m), 0);
    return { option: good[at], faults: seen[at] };
  }

  /** Checks up to 3 lines at the same time and picks one: { options, chosen, by }. */
  async function judged(job, written) {
    const options = await Promise.all(written.slice(0, 3).map(async (o) => {
      const line = spokenAs(job, o?.line);
      const tone = Object.hasOwn(TONES, o?.tone) ? o.tone : null;
      return { line, how: tone ? TONES[tone].label : text(o?.how, 150), ...(tone ? { tone } : {}), problems: await lineProblems(job, line) };
    }));
    const problems = [...new Set(options.flatMap((o) => o.problems))];
    if (problems.length) learn(problems, job.owner, 'line');
    const clean = options.filter((o) => !o.problems.length);
    const picked = clean.length > 1 && jev?.pickLine ? await jev.pickLine(videoState(job), clean).catch(() => null) : null;
    return { options, chosen: clean.length ? options.indexOf(clean[picked ?? 0]) : null, by: picked === null ? 'order' : 'Jev' };
  }
  /** Each refused line comes back with its own reasons: one shared list told a line that was too long to say more. */
  function refusals(job, options) {
    const least = core.spokenMin(job.seconds, job.pace), most = core.spokenLimit(job.seconds, job.pace);
    const out = options.filter((o) => o.problems.length).map((o) => {
      const n = core.wordCount(o.line), length = n > most ? [`Cut it to ${least}-${most} words.`] : n < least ? [`Say more: ${least}-${most} words.`] : [];
      return `"${o.line}" (${n} words): ${[...o.problems.filter((p) => !/^A line has (more|fewer) than/.test(p)), ...length].join(' ')}`;
    });
    return out.length ? out : ['No line was given. Write 3 options.'];
  }

  /**
   * The line writer is asked when no line of the director passed, or when the facts changed: twice at most. Its line is
   * read by a reviewer, and one with a fault is written once more.
   */
  async function writeLines(job, note) {
    // A change or words that the shop gave itself are not argued with.
    const read = (words) => (note ? [] : review('lines', job, ideaOf(job), words));
    let best = job.lines ?? null, faults = [];
    for (let attempt = 0; attempt < 2 && (!best || best.chosen === null || faults.length); attempt++) {
      const told = best ? refusals(job, best.options.map((o, i) => (i === best.chosen ? { ...o, problems: faults } : o))) : [];
      let found;
      try { found = await agents.lines({ job, lessons: lessonsFor(job, 'line'), problems: told, approved: approvedFor(job), note }); }
      catch (e) { console.error('lines', e.message); break; }
      const now = await judged(job, found.options ?? []), top = await bestRead(now, read);
      // A line that passed is given up only for one that is read as no worse.
      if (best && best.chosen !== null && !(top && top.faults.length <= faults.length)) break;
      if (top) now.chosen = now.options.indexOf(top.option);
      if (!best || now.chosen !== null || now.options.length) best = now;
      faults = top?.faults ?? [];
    }
    if (best && best.chosen !== null) best.options[best.chosen] = await proof(job, best.options[best.chosen]);
    // Asked for once per idea: a job whose lines were all refused says so instead of asking for ever.
    job.lines = { ...(best ?? { options: [], chosen: null, by: 'order' }), done: true };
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
    if (demoBusy(job)) throw fail(409, 'Wait for the demo to finish.');
    const prompt = edited === undefined ? undefined : text(edited, core.MAX_PROMPT);
    if (prompt === '') throw fail(400, 'The prompt is empty.');
    const previous = job.script, filmed = job.filming;
    job.writes = (job.writes ?? 0) + 1;
    job.script = { status: 'working', prompt: prompt ?? previous.prompt };
    save(job);
    return { job, done: compose(job, { prompt, before, note, previous, filmed }) };
  }

  /** The vowel marks for the words this video says, the second voice's too. HARAKAT=0 films the plain words. */
  async function mark(job, line) {
    if (!harakat || !TYPES[job.type].spoken || !isDarija(job.product.language)) { delete job.harakat; return; }
    const replies = (job.pro?.cues ?? []).map((c) => / Says: "([^"]*)"/.exec(c)?.[1] ?? '');
    job.harakat = await marksFor(agents, [line, ...replies].filter(Boolean).join(' '), job.harakat);
  }

  /** Writes and checks the script, and the demo of it when the video is long enough to have one. */
  async function compose(job, { prompt, before, note = '', previous, filmed = job.filming }) {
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
        job.filming = core.cameraMode(job.camera, job.type);
        if (note) await scenesFor(job, note);
        await linesFor(job);
        // Written after the words, so that each shot shows what is said over it. Without an answer the plain skeleton is filmed.
        job.line = spoken ? job.lines?.options[job.lines.chosen] ?? null : null;
        await Promise.all([
          note ? null : scenesFor(job).catch((e) => console.error('scenes', e.message)),
          mark(job, job.say || job.line?.line || ''),
        ]);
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
          else if (isDarija(job.product.language)) plan.spoken_line = spell(plan.spoken_line ?? '', job.product.name);
          // Nothing passed: the least bad line goes in with its problems shown, for the shop to correct.
          const spare = spoken && !job.line && !plan.spoken_line ? [...(job.lines?.options ?? [])].filter((o) => o.line).sort((a, b) => a.problems.length - b.problems.length)[0] : null;
          if (spare) plan.spoken_line = spare.line;
          if (plan.shots) job.scenes = { changed: job.scenes?.changed === true, ambient: job.scenes?.changed ? job.scenes.ambient : '', shots: plan.shots };
          // Code gives the same plan for the same choices, so asking it again would change nothing.
          if (best && isDeepStrictEqual(plan, best.plan)) break;
          await mark(job, job.say || plan.spoken_line || '');
          const draft = { plan, prompt: core.assemblePrompt({ job, plan }) };
          Object.assign(draft, await check(job, draft.prompt));
          if (draft.violations.length) learn(draft.violations, job.owner);
          // Thin detail or a line too long to say is worth a rewrite; neither blocks the script.
          const limit = core.spokenLimit(job.seconds, job.pace);
          const own = TYPES[job.type].spoken && !job.say && !job.line;
          const rushed = own && core.wordCount(plan.spoken_line) > limit ? [`spoken_line has more than ${limit} words. Shorten it.`]
            : own && agents.wantsDetail && core.wordCount(plan.spoken_line) < core.spokenMin(job.seconds, job.pace) ? [`spoken_line needs at least ${core.spokenMin(job.seconds, job.pace)} words: the voice talks the whole clip.`] : [];
          // The writer's own line must be real Darija. The shop's typed sentence is theirs and is left as written.
          if (spare) draft.violations = [...new Set([...draft.violations, ...spare.problems])];
          draft.darija = TYPES[job.type].spoken && !job.say && isDarija(job.product.language) ? checkDarija(plan.spoken_line, job.product.name) : [];
          // A line that leaves the clip half silent is never filmed. The shop's own sentence is theirs.
          if (own && agents.wantsDetail && tooShort(job, plan.spoken_line)) draft.darija.push(`The spoken line has fewer than ${core.spokenFloor(job.seconds, job.pace)} words: the video would be half silent.`);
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
      await makeDemo(job, checked.plan, final).catch((e) => console.error('demo', e.message));
      job.script = { ...scriptOf(job, final, { ...checked, violations: [...checked.violations, ...darija] }), darija, ...(checked.plan ? { plan: checked.plan } : {}) };
      trace('script_ready', job, { seconds: job.seconds, flagged: job.script.violations.length });
    } catch (e) {
      // The script in hand still fits its pictures, so it stays.
      job.filming = filmed;
      trace('script_failed', job, { seconds: job.seconds, code: codeOf(e) });
      job.script = previous.status === 'ready' ? { ...previous, error: e.message } : { status: 'failed', prompt: prompt ?? previous.prompt, error: e.message };
    }
    save(job);
  }

  /**
   * The demo of a Medium or Long video: its opening, up to core.DEMO_SECONDS, as a small job of its own (`clipOf`), so that
   * approval, payment, filming and restarts work for it as for any video. It has the pictures of the whole video and no
   * pictures, words or shots are made for it. A script typed by hand has no plan to cut from, so it has no demo.
   */
  async function makeDemo(job, plan, prompt) {
    const was = demoOf(job);
    if (!plan || !core.hasDemo(job.seconds)) {
      if (was) { was.script = { status: 'none' }; save(was); }
      return;
    }
    const spoken = TYPES[job.type].spoken;
    // A Pro brief says which words fall in which shot; else the words are cut as the video prompt cuts them.
    const line = String(job.say || plan.spoken_line || '');
    const words = line.split(/\s+/).filter(Boolean);
    let at = 0;
    const parts = job.pro?.split && !job.say && job.pro.split.reduce((a, b) => a + b, 0) === words.length
      ? job.pro.split.map((n) => words.slice(at, (at += n)).join(' '))
      : core.shotWords(spoken ? line : '', job.seconds);
    const { shots, said, say, seconds } = core.demoPlan(parts, job.pace);
    const pick = (list) => shots.map((i) => list?.[i]).filter((x) => x !== undefined);
    const { type, aspect, product, direction, notes, choices, place, camera, pace, brief, direct, filming } = job;
    const view = structuredClone({ type, aspect, product, direction, notes, choices, place, camera, pace, brief, direct, filming, angles: Boolean(job.angles), seconds });
    if (job.line || spoken) view.line = spoken ? { ...job.line, line: say } : null;
    view.say = job.say ? say : '';
    if (job.scenes) view.scenes = { ...structuredClone(job.scenes), shots: pick(job.scenes.shots) };
    view.split = spoken && said.length > 1 ? said.map((x) => core.wordCount(x)) : null;
    if (job.pro) {
      const heard = (cue) => core.wordCount(/ Says: "([^"]*)"/.exec(cue)?.[1]);
      const cues = pick(job.pro.cues ?? []);
      // A second voice that does not fit in the demo is left out of it.
      const both = core.wordCount(say) + cues.reduce((t, c) => t + heard(c), 0) <= core.spokenLimit(seconds, job.pace);
      view.pro = structuredClone({
        ...job.pro,
        brief: job.pro.brief && { ...job.pro.brief, beats: pick(job.pro.brief.beats) },
        cues: both ? cues : cues.map((c) => c.replace(/\s*First the second voice[^]*? Says: "[^"]*"/, '')),
        split: view.split,
        story: job.pro.story && { ...job.pro.story, shots: pick(job.pro.story.shots) },
      });
    }
    const demo = was ?? { id: id(), createdAt: new Date().toISOString(), owner: job.owner, clipOf: job.id, photos: structuredClone(job.photos), sheets: {}, script: { status: 'none' }, video: { status: 'idle' }, feedback: null };
    if (!was) {
      mkdirSync(join(jobsDir, demo.id));
      for (const file of Object.values(demo.photos).flat()) writeFileSync(path(demo, file), readFileSync(path(job, file)));
    }
    Object.assign(demo, view, { wantedSeconds: seconds });
    demo.sheets = Object.fromEntries(Object.keys(job.sheets).map((k) => [k, demo.sheets[k] ?? { status: 'none' }]));
    share(job, demo);
    jobs.set(demo.id, demo);
    job.demoId = demo.id;
    try {
      const filmed = await agents.write({ job: demo, images: [], lessons: lessonsFor(job), problems: [], approved: approvedFor(job) });
      filmed.spoken_line = say;
      await mark(demo, say);
      const text = core.assemblePrompt({ job: demo, plan: filmed });
      // A sentence cut short can say something the whole one did not, so the demo is checked like any script.
      demo.script = { ...scriptOf(demo, text, await check(demo, text)), of: prompt, say };
    } catch (e) {
      demo.script = { status: 'failed', error: e.message };
    }
    save(demo);
  }

  /** The same idea and words with other shots, then a new script. Text only: no picture or video is paid for. */
  function restyle(jobId) {
    const job = get(jobId);
    if (job.pro) throw fail(409, 'Change the brief instead.');
    if (job.direct?.status !== 'ready') throw fail(409, 'Write the script first.');
    return rewriteWith(job, async () => {
      const seen = (job.scenes?.shots ?? []).map((s) => s.action).filter(Boolean);
      Object.assign(job.direct, { way: (job.direct.way ?? 0) + 1, avoid: [...(job.direct.avoid ?? []), ...seen].slice(-10) });
      delete job.scenes;
    });
  }

  /** Changes something, then writes a new script. No new script, so the old script's choices stay the job's choices. */
  function rewriteWith(job, change) {
    const before = structuredClone({ direct: job.direct, lines: job.lines, scenes: job.scenes, product: job.product, confirmed: job.confirmed });
    const written = writeScript(job.id, undefined, change);
    return { job, done: written.done.then(() => { if (job.script.error) { Object.assign(job, before); save(job); } }) };
  }
  /** The words belong to the idea and the facts: when those change they are written again. */
  async function dropLines(job) {
    await writing.get(workKey(job))?.catch(() => {});
    await planning.get(workKey(job))?.catch(() => {});
    delete job.lines;
    delete job.scenes;
  }

  /** The shop takes another of the ideas. Text only: the place picture stays until the shop redraws it. */
  function useIdea(jobId, index) {
    const job = get(jobId), concept = Number.isInteger(index) ? job.direct?.concepts?.[index] : null;
    if (!concept) throw fail(400, 'That idea cannot be used.');
    return rewriteWith(job, async () => {
      // An idea comes with its own line. A line that was checked is used as it is; a refused one is written again.
      const own = job.lines?.options?.findIndex((o) => concept.line && o.line === spokenAs(job, concept.line)) ?? -1;
      if (own >= 0 && !job.lines.options[own].problems.length) { Object.assign(job.lines, { chosen: own, by: 'you' }); delete job.scenes; }
      else await dropLines(job);
      const { line: _, ...rest } = concept;
      Object.assign(job.direct, rest, { ideaBy: 'you', ...FRESH });
    });
  }

  const FACTS = { name: 160, fact: 300, size: 300, price: 80, language: 60 };
  /** The shop corrects what was read from its description, and the words and the script are written again from it. */
  function setFacts(jobId, input) {
    const job = get(jobId);
    if (job.pro) throw fail(409, 'Change the brief instead.');
    const facts = Object.fromEntries(Object.entries(FACTS).filter(([k]) => typeof input?.[k] === 'string').map(([k, max]) => [k, text(input[k], max)]));
    if (facts.name === '') throw fail(400, 'Give the product a name.');
    if (facts.language === '') throw fail(400, 'Say which language is spoken.');
    const apply = (j) => {
      Object.assign(j.product, facts);
      takeUsage(j, input?.usage);
      j.confirmed = true;
      if (j.direct?.unresolved) j.direct.unresolved = [...missing(j.product), ...j.direct.unresolved.filter((g) => g !== NO_PRICE && g !== NO_SIZE)];
    };
    const change = (j) => rewriteWith(j, async () => { await dropLines(j); apply(j); });
    const first = change(job);
    // The other videos of a pack sell the same product: they get the same facts.
    const others = packOf(job).filter((j) => j !== job && !busy(j) && j.video.status !== 'done').map((j) => {
      if (j.script.status === 'ready' || j.script.status === 'failed') return change(j).done;
      apply(j);
      save(j);
      return null;
    });
    return { job, done: Promise.all([first.done, ...others]).then(() => {}) };
  }

  /**
   * The shop types the words itself. They are held to what create() asks of them and said word for word, so no line
   * written before may stand in for them.
   */
  function useWords(jobId, input) {
    const job = get(jobId);
    if (!TYPES[job.type]?.spoken) throw fail(400, 'This kind of video has no spoken words.');
    // One box cannot hold two voices.
    if (job.pro?.cues?.some((c) => c.includes('First the second voice'))) throw fail(409, 'Two voices speak here. Change the words in the brief.');
    if (busy(job)) throw fail(409, 'Wait for the video to finish.');
    if (!['ready', 'failed'].includes(job.script.status)) throw fail(409, 'Already working.');
    const say = text(input?.text, core.maxSpoken(core.SECONDS.max)), limit = core.spokenLimit(job.seconds, job.pace);
    if (!core.wordCount(say)) throw fail(400, 'Write the words first.');
    if (core.wordCount(say) > limit) throw fail(400, `What they say: at most ${limit} words for this length.`);
    if (core.badText(say)) throw fail(400, 'What they say: remove the double punctuation or the repeated sentence.');
    const { say: was, sayFirst, line, lines, opening } = job, before = structuredClone({ say: was, sayFirst, line, lines, opening });
    for (const k of ['line', 'lines', 'opening']) delete job[k];
    job.sayFirst ??= was ?? '';
    job.say = say;
    // No new script: the words in the script in hand are still the job's words.
    const undo = () => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete job[k]; else job[k] = v; } save(job); };
    try { return { job, done: writeScript(jobId).done.then(() => { if (job.script.error) undo(); }) }; }
    catch (e) { undo(); throw e; }
  }

  /** The same video with one change, written by the shop in its own words. */
  function rewrite(jobId, note) {
    const asked = text(note, 500);
    if (!asked) throw fail(400, 'Write what should change.');
    if (refuseNote(asked)) throw fail(400, refuseNote(asked));
    return writeScript(jobId, undefined, undefined, asked);
  }

  /** What to do when money may be gone and no video is here. "Check again" exists only when the service gave an address to ask. */
  const unseen = (job) => `The video may have been paid for even though it did not arrive. ${job.video.pollingUrl
    ? 'Press "Check again (free)" first. If it still does not arrive, ask' : 'Ask'} the person who runs the studio before making another.`;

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
          delete job.video.previous;
          delete job.video.previousFeedback;
          trace('video_done', job, { seconds: job.video.seconds });
        } else if (['failed', 'cancelled', 'expired'].includes(res.status)) {
          const cost = res.usage?.cost;
          setLedger(core.settle(ledger, job.video.spendId, cost ? 'spent' : 'released', cost));
          job.video.error = typeof res.error === 'string' ? res.error : res.error?.message ?? `The video service reports: ${res.status}.`;
          // No cost in the answer is not proof of no charge, so it is told apart from a cost of zero.
          job.video.charge = cost ? { status: 'charged', usd: cost } : { status: cost === 0 ? 'none' : 'unreported' };
          step(job, 'errored');
          trace('video_failed', job, { reason: 'service', charge: job.video.charge.status });
          fellBack(job);
        }
        save(job);
      } catch (e) {
        job.video.note = `Still waiting (${e.message})`;
      }
    }
    if (job.video.status === 'rendering') {
      step(job, 'gaveup');
      job.video.error = `The video is taking too long. ${unseen(job)}`;
      job.video.charge = { status: 'unknown', usd: priceOf(job.video.spendId) };
      trace('video_unknown', job, { reason: 'timeout' });
      save(job);
    }
  }

  const priceOf = (spendId) => ledger.find((e) => e.id === spendId)?.usd ?? 0;
  /** A new take that brought nothing: the video that was paid for before comes back, and the failure is told beside it. */
  function fellBack(job) {
    const { previous, previousFeedback, error, charge } = job.video;
    if (!previous || !['failed', 'idle'].includes(job.video.status)) return;
    job.failure = { error, charge };
    job.video = previous;
    job.takes = (job.takes ?? []).filter((t) => t.file !== previous.file);
    job.feedback = previousFeedback ?? null;
  }

  /** The only place a video is paid for. `key` is what the user saw and approved, `code` the access key that pays with one of its videos. */
  function generate(jobId, key, code = null) {
    const job = get(jobId);
    const s = job.script;
    if (s.status !== 'ready') throw fail(409, 'Write the script first.');
    const whole = job.clipOf ? get(job.clipOf) : null;
    if (whole && (whole.script.status !== 'ready' || s.of !== whole.script.prompt || !core.hasDemo(whole.seconds))) throw fail(409, 'This demo is from an earlier script. Write the script again to get a new one.');
    if (whole?.script.violations.length) throw fail(409, 'Fix the flagged points of the whole script first.');
    if (!sheetsReady(job)) throw fail(409, 'Wait for the pictures to finish.');
    // Checked again here: nothing stored on disk can talk its way past the rules.
    if (s.violations.length || core.lint(job, s.prompt).length || core.riskyWords(s.prompt, core.ownWords(job), core.isCare(job))) throw fail(409, 'Fix the flagged points first.');
    const refs = core.references(job);
    if (!media.demo && refs.some((r) => r.file.endsWith('.svg'))) throw fail(409, 'A sheet is still a placeholder. Press Redo on it first.');
    if (core.next(job.video.status, 'submit') === null) throw fail(409, `The video is ${job.video.status}.`);
    if (!key || key !== s.key || key !== keyFor(job, s.prompt)) throw fail(409, 'The script changed or this approval was already used. Review it and approve again.');
    if (whole) {
      // A code that makes a set number of videos gets that many demos, and no more. A demo that was not charged is free again.
      const limit = codes?.limit(job.owner);
      const paid = [...jobs.values()].filter((j) => j.clipOf && j.owner === job.owner).flatMap((j) => j.spends ?? []).filter((x) => ledger.some((e) => e.id === x && e.status !== 'released'));
      if (limit !== undefined && paid.length >= limit) throw fail(403, 'This code has used its demo.');
      // A demo must not spend the money the whole video needs.
      const both = filmPrice(job) + (whole.video.status === 'done' ? 0 : filmPrice(whole));
      if (Math.round((core.spent(ledger) + both) * 100) / 100 > cap) throw fail(402, `Spending cap: the demo and the whole video need $${both.toFixed(2)} and $${core.spent(ledger)} of $${cap} is used. Film the whole video, or raise MAX_SPEND_USD in .env.`);
    }
    const spendId = id();
    setLedger(core.reserve(ledger, spendId, filmPrice(job), cap));
    if (whole) (job.spends ??= []).push(spendId);
    step(job, 'submit'); // set before the first await, so a double click cannot send twice
    // The take in hand was paid for: it is kept beside the new one. The approval is used up.
    // The status was just moved on; what is set aside is the finished video.
    const previous = job.video.file ? { ...structuredClone(job.video), status: 'done' } : null, previousFeedback = job.feedback;
    if (previous) (job.takes ??= []).push({ file: previous.file, seconds: previous.seconds, feedback: previousFeedback });
    delete job.failure;
    job.take = (job.take ?? 0) + 1;
    s.key = keyFor(job, s.prompt);
    job.video = { status: job.video.status, spendId, seconds: job.seconds, said: core.spokenIn(s.prompt), ...(code && !whole ? { code } : {}), ...(whole ? { of: s.of } : {}), ...(previous ? { previous, previousFeedback } : {}) };
    job.feedback = null;
    save(job);
    trace('video_submit', job, { seconds: job.seconds, take: job.take });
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
        job.video.error = e.maybeBilled ? `${e.message} ${unseen(job)}` : e.message;
        job.video.charge = e.maybeBilled ? { status: 'unknown', usd: priceOf(spendId) } : { status: 'none' };
        trace(e.maybeBilled ? 'video_unknown' : 'video_failed', job, { reason: 'send', code: codeOf(e), charge: job.video.charge.status });
        fellBack(job);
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
    if (action === 'acknowledge') { job.video.error = 'The last try did not arrive.'; fellBack(job); }
    if (job.video.status !== 'done') job.video.error = null;
    trace('video_resolve', job, { action });
    save(job);
    return { job, done: action === 'resume' ? watch(job) : Promise.resolve() };
  }

  function feedback(jobId, verdict, note) {
    const job = get(jobId);
    if (job.video.status !== 'done') throw fail(409, 'There is no finished video yet.');
    job.feedback = { verdict: verdict === 'good' ? 'good' : 'bad', note: text(note, 500), at: new Date().toISOString() };
    save(job);
    trace('video_rating', job, { verdict: job.feedback.verdict });
    rateLine(job, job.feedback.verdict === 'good');
    if (job.feedback.verdict === 'bad' && job.feedback.note) learn([`The shop rejected the video: ${job.feedback.note}`], job.owner);
    return job;
  }

  /** What the shop thinks of the script in hand. Kept with that script; a new script starts unrated. */
  function rate(jobId, verdict) {
    const job = get(jobId);
    if (job.script.status !== 'ready') throw fail(409, 'There is no script to rate yet.');
    if (verdict !== 'good' && verdict !== 'bad') throw fail(400, 'Rate it good or bad.');
    job.script.rating = verdict;
    save(job);
    trace('script_rating', job, { verdict, seconds: job.seconds });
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
    // Readable but not a whole job, such as "{}".
    if (job.id !== name || !job.brief || !job.sheets || !job.script || !job.video) { console.error('Saved job left out, its file is not complete:', name); continue; }
    jobs.set(job.id, job);
    if (job.brief.status === 'working') job.brief = { status: 'failed', error: 'The app stopped while reading.' };
    if (job.direct?.status === 'working') job.direct = { status: 'stopped' };
    for (const s of Object.values(job.sheets)) if (s.status === 'working') Object.assign(s, { status: s.file ? 'ready' : 'failed', error: 'The app stopped while making this.' });
    if (job.script.status === 'working') job.script = { status: 'failed', prompt: job.script.prompt, error: 'The app stopped while writing.' };
    // Jobs from when every video was written in three lengths: the one in hand stays.
    delete job.cuts;
    delete job.typed;
    bringBack(job);
    if (job.post?.status === 'working') job.post = { ...job.post, status: 'failed', error: 'The app stopped while writing.' };
    // An angles job with no pick is at rest, not stopped.
    if (!job.clipOf && job.script.status === 'none' && job.direct && sheetsReady(job) && (!job.angles || job.picked)) job.script = { status: 'failed', error: 'The app stopped before writing.' };
    // Jobs from before takes were counted: an approval that was already paid with must not pay again.
    if (job.take === undefined && job.video.status !== 'idle') { job.take = 1; if (job.script.status === 'ready') job.script.key = keyFor(job, job.script.prompt); }
    if (job.video.status === 'submitting') {
      step(job, 'restart');
      job.video.error = `The app stopped while sending. ${unseen(job)}`;
    } else if (job.video.status === 'rendering') watch(job);
    save(job);
  }

  return {
    lessons: (owner) => lessonsOf(owner),
    forget: (lessonId, owner = null) => setLessons(owner, lessonsOf(owner).filter((l) => l.id !== lessonId)),
    kept: (owner) => ({ person: Boolean(savedPerson(owner, 'person')), hands: Boolean(savedPerson(owner, 'hands')) }),
    keep,
    hide,
    create, approveBrief, replan, read, readAhead, pick, more, finish, post, tryAgain, pack: packOf, demo: (job) => demoOf(job), run, makeSheet, writeScript, useLine, useIdea, setFacts, useWords, rewrite, restyle, generate, resolve, feedback, rate, get,
    recent: (owner) => [...jobs.values()].filter((j) => !j.hidden && !j.clipOf && (owner === undefined || !j.owner || j.owner === owner))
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
