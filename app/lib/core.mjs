// Pure rules. No I/O, so every invariant here can be tested exhaustively or by property.
import { createHash } from 'node:crypto';
import { TYPES } from './types.mjs';

export const VIDEO_MODEL = 'meta/muse-video-2';
export const IMAGE_MODEL = 'bytedance-seed/seedream-5-5';
export const SECONDS = { min: 4, max: 10 };
export const DEFAULT_SECONDS = 4; // shortest clip Muse Video 2 makes: the cheapest take while testing
/** A clip longer than 8 s is filmed as 3 shots with hard cuts, still in one paid generation. */
export const isMultiShot = (seconds) => seconds > 8;
export const SHOTS = 3;
export const RESOLUTION = '720p'; // the only resolution Muse Video 2 lists
/** Frame shapes offered, all listed by Muse Video 2. The first is the default. */
export const ASPECTS = ['9:16', '3:4', '1:1', '16:9'];
export const clampAspect = (a) => (ASPECTS.includes(a) ? a : ASPECTS[0]);
export const frame = (a) => `${{ '1:1': 'Square', '16:9': 'Horizontal' }[clampAspect(a)] ?? 'Vertical'} ${clampAspect(a)}`;
export const MAX_PRODUCT_PHOTOS = 4;
export const MAX_SIDE_PHOTOS = 3;
export const MAX_PROMPT = 10000;

const cents = (n) => Math.round(n * 1000) / 1000;
/** About 1.6 words a second can be said without rushing. */
export const spokenLimit = (seconds) => Math.floor(seconds * 1.6);
export const wordCount = (s) => String(s ?? '').split(/\s+/).filter(Boolean).length;
export const clampSeconds = (s) => Math.min(SECONDS.max, Math.max(SECONDS.min, Math.round(Number(s)) || SECONDS.max));
export const videoPrice = (seconds) => cents(0.08 * clampSeconds(seconds));
// Standard output tier $0.02 plus $0.008 per reference photo (OpenRouter's Seedream 5.5 endpoint list).
export const sheetPrice = (refCount) => cents(0.02 + 0.008 * refCount);

// ---------- money ----------
/** Unset means $5. Anything that is not a plain amount stops the app rather than guess a budget. */
export function parseCap(text) {
  if (!String(text ?? '').trim()) return 5;
  const cap = Number(text);
  if (!Number.isFinite(cap) || cap < 0) throw new Error(`MAX_SPEND_USD must be a number such as 5, not "${text}".`);
  return cap;
}
// A ledger entry counts against the cap while 'reserved' or 'spent'. Only 'released' is free again.
export const spent = (ledger) => cents(ledger.reduce((t, e) => t + (e.status === 'released' ? 0 : e.usd), 0));
export function reserve(ledger, id, usd, cap) {
  if (!(usd >= 0) || !Number.isFinite(usd)) throw new Error('invalid amount');
  if (cents(spent(ledger) + usd) > cap) throw Object.assign(new Error(`Spending cap reached: $${spent(ledger)} of $${cap} used. Raise MAX_SPEND_USD in .env.`), { status: 402 });
  return [...ledger, { id, usd, status: 'reserved' }];
}
export const settle = (ledger, id, status, usd) =>
  ledger.map((e) => (e.id === id ? { ...e, status, usd: Number.isFinite(usd) && usd >= 0 ? usd : e.usd } : e));

// ---------- video state machine ----------
// 'unknown' = the request may have reached the provider and may be billed. Only a person can leave it.
const MACHINE = {
  idle: { submit: 'submitting' },
  submitting: { accepted: 'rendering', rejected: 'failed', lost: 'unknown', restart: 'unknown' },
  rendering: { completed: 'done', errored: 'failed', restart: 'rendering', gaveup: 'unknown' },
  done: { submit: 'submitting' },
  failed: { submit: 'submitting' },
  unknown: { acknowledge: 'idle', resume: 'rendering' },
};
export const VIDEO_STATES = Object.keys(MACHINE);
export const VIDEO_EVENTS = [...new Set(Object.values(MACHINE).flatMap(Object.keys))];
export const next = (state, event) => MACHINE[state]?.[event] ?? null;

// ---------- references and prompt ----------
/** The order here is the order the files are sent, so the numbers in the prompt match them. */
export function references(job) {
  const refs = job.photos.product.map((file) => ({ file, role: 'product' }));
  if (job.sheets.character?.file) refs.push({ file: job.sheets.character.file, role: 'character' });
  if (job.sheets.environment?.file) refs.push({ file: job.sheets.environment.file, role: 'environment' });
  return refs;
}

const ROLE = {
  product: 'THE PRODUCT',
  character: 'the character sheet: who appears (face, hair, hands, clothes)',
  environment: 'the environment sheet: the place and its light',
};
const tag = (i) => `@Image${i + 1}`;
export function referenceMap(refs, type) {
  const map = refs.map((r, i) => `${tag(i)} is ${r.role === 'product' && i > 0 ? 'the same product from another side or for size' : r.role === 'character' && type === 'clothing_tryon' ? 'the character sheet: who appears (face and hair)' : ROLE[r.role]}.`).join(' ');
  return refs.some((r) => r.role !== 'product') ? `${map} NEVER show a sheet itself or its panel layout.` : map;
}

/** Beat times are assigned here, never by a model, so they always cover 0..seconds with no gap. */
export function beatTimes(count, seconds) {
  return Array.from({ length: count }, (_, i) => [Math.round((i * seconds * 10) / count) / 10, Math.round(((i + 1) * seconds * 10) / count) / 10]);
}

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
/** Too long? End on a whole sentence, or at least a whole word: a cut-off sentence reached a real script. */
export function fit(v, max) {
  const all = clip(v, Infinity);
  if (all.length <= max) return all;
  const cut = all.slice(0, max + 1), stop = cut.lastIndexOf('. ');
  return stop > max / 2 ? cut.slice(0, stop + 1) : cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : max);
}
const sentence = (v, max) => fit(v, max).replace(/[\s.,;:]*$/, '.');
// A try-on sheet wears plain basics, so the clothes come from the product photo.
const TRY_ON = 'CAST: one invented adult, the one on the character sheet. Same face and hair all the way through. Wears the garment in @Image1 in place of the plain clothes on the sheet.';
const WHO = {
  person: 'CAST: one invented adult, the one on the character sheet. Same face, hair and clothes all the way through.',
  hands: 'CAST: hands only, matching the character sheet. No face. Exactly two hands, five fingers each, each entering from a named side.',
  none: 'CAST: no people and no hands.',
};

// ---------- detail without conflicts ----------
/** Whole parts only: a cut size once lost the chain length. A part not shown is left out, or the model draws it. */
function sizeLine(size, hidden) {
  let out = '';
  for (const part of String(size ?? '').split(';').map((p) => clip(p, Infinity)).filter(Boolean)) {
    if (hidden.some((w) => part.toLowerCase().includes(w))) continue;
    const next = out ? `${out}; ${part}` : part;
    if (next.length <= 200) out = next;
  }
  return out;
}

/** The code states the room, the speech and the music once; the writer's copies of them are removed. */
function soundLine(sound) {
  const said = clip(sound, Infinity)
    .replace(/\bquiet[\w -]{0,14}?room(\s+tone)?\b|\broom tone( of [^:,.;]*)?/gi, ' ')
    .replace(/\bno (speech|voice|music)\b/gi, ' ')
    .split(/[.;,:]/)
    .map((c) => c.replace(/\s+/g, ' ').replace(/^\s*((and|with)\b\s*)+|(\s*\b(and|with))+\s*$/gi, '').trim())
    .filter((c) => c && !/\b(speech|voice|music|room tone)\b/i.test(c))
    .map((c) => c[0].toLowerCase() + c.slice(1))
    .join(', ');
  return fit(said || 'soft handling sounds', 300).replace(/[\s.,;:]*$/, '');
}

/** Jewellery was filmed head to chest, which made a 3 cm pendant a speck. */
export function framing(job) {
  if (job.type !== 'jewelry') return '';
  const what = `${job.product.name ?? ''} ${job.product.description ?? ''}`;
  const area = /necklace|pendant|chain|choker|collar/i.test(what) ? 'from the chin to the upper chest'
    : /\b(rings?|bracelets?|bangles?|cuffs?)\b/i.test(what) ? 'on the hand and wrist'
    : /earring|creole|\bstuds?\b|\bhoops?\b/i.test(what) ? 'on the ear and jaw' : 'on the product and the skin around it';
  return `Close-up ${area}. The product fills at least a quarter of the picture width.`;
}

/** One camera move at most, chosen by the writer and worded here. */
export const CAMERA_MOVES = {
  still: 'The phone stays still from the first frame to the last.',
  push_in: 'One slow push of about 3 cm toward the product over the whole clip.',
  handheld: 'One slight handheld drift over the whole clip.',
};
// "The whole clip" is wrong once there are cuts.
const SHOT_MOVES = {
  still: 'In every shot the phone stays still.',
  push_in: 'In every shot, one slow push of about 3 cm toward the product.',
  handheld: 'In every shot, one slight handheld drift.',
};

const MOVES = /\b(push(es|ing)?|drift(s|ing)?|pan(s|ning)?|zoom(s|ing)?|orbit(s|ing)?|dolly|tilts|tilting)\b/i;
const STILL = /\b(stays? still|picture locked|locked[- ]off|never moves|does not move|stays fixed|same framing)\b/i;
const REFUSED = /\b(never|no|not|without)\s+(zoom|pan|tilt|drift|push|orbit|cut|change)\w*/gi;
const WALL = /window[^.;]{0,25}?\b(left|right)(?:[- ]hand| side)? wall|\b(left|right)(?:[- ]hand| side)? wall[^.;]{0,25}?window/gi;

/** Pairs of instructions that cannot both be filmed. Reads only the final text, so hand edits are judged too. */
export function conflicts(prompt) {
  const text = String(prompt), out = [];
  const camera = text.split('\n').flatMap((l) => l.split(/(?<=\.)\s+/).filter((s) => l.startsWith('CAMERA:') || /\b(camera|phone|lens)\b/i.test(s))).join(' ');
  const refused = camera.match(REFUSED), allowed = camera.replace(REFUSED, ' ');
  if (MOVES.test(allowed) && (STILL.test(allowed) || refused?.some((r) => !/cut|change/i.test(r)))) out.push('The camera is told both to move and to stay still.');
  if (new Set([...text.matchAll(WALL)].map((m) => (m[1] ?? m[2]).toLowerCase())).size > 1) out.push('The window is placed on two different walls.');
  if (/^FRAMING: Close-up/m.test(text) && /\b(above (the top of )?(her|his|their|the) head|mid-chest|full[- ]body|head[- ]to[- ]toe)\b/i.test(text)) out.push('The shot is a close-up but also asks for the whole head or body.');
  const moving = text.split('\n').filter((l) => /^(BEHAVIOUR|FACE AND EXPRESSION|[\d.]+s to )/.test(l)).join(' ');
  if (/^FRAMING: Close-up from the chin/m.test(text) && /\b(eyes?|brows?|blinks?|gaze|glances?|forehead)\b/i.test(moving)) out.push('The shot starts at the chin but describes what is above it.');
  return out;
}

const DETAIL = { scene: 200, layout: 200, light: 120, camera: 80, behaviour: 200, movement: 200, realism: 100 };
/** Detail is asked field by field. One total length made the writer pad and contradict itself. */
export function thin(plan) {
  const out = Object.entries(DETAIL).filter(([k, n]) => String(plan[k] ?? '').trim().length < n).map(([k, n]) => `Write ${k} in more detail: at least ${n} characters.`);
  if ((plan.beats ?? []).some((b) => String(b).trim().length < 150)) out.push('Write each of the beats in more detail: at least 150 characters.');
  const measured = /\d\s*(cm|mm)\b/i;
  if (String(plan.movement ?? '').length >= DETAIL.movement && !measured.test(plan.movement)) out.push('Give the movement distances in cm or mm.');
  if (String(plan.light ?? '').length >= DETAIL.light && !/\b(left|right|front|behind|above)\b/i.test(plan.light)) out.push('Say in light which side it comes from.');
  return out;
}

export function assemblePrompt({ job, plan }) {
  let out = '';
  for (let k = 1; k > 0.05; k *= 0.8) {
    out = build(job, plan, k);
    if (out.length <= MAX_PROMPT) return out;
  }
  return out.slice(0, MAX_PROMPT);
}

/** `share` shrinks every written field by the same share. */
function build(job, plan, share) {
  const type = TYPES[job.type];
  const seconds = clampSeconds(job.seconds);
  const beats = plan.beats.slice(0, 4);
  const multi = isMultiShot(seconds);
  const times = beatTimes(beats.length, seconds);
  // The shop's own sentence is said word for word; the writer's is used only when the shop wrote none.
  const line = type.spoken ? clip(job.say || plan.spoken_line, 140).replace(/"/g, "'") : '';
  const refs = references(job);
  const product = refs.flatMap((r, i) => (r.role === 'product' ? [tag(i)] : [])).join(' and ');
  // A part that is left out of the video is left out of the size line too, or the model draws it.
  const hidden = (plan.not_in_video ?? []).map((w) => clip(w, 30).toLowerCase()).filter((w) => w.length > 2);
  const size = sizeLine(job.product.size, hidden);
  const hands = type.who === 'none' ? '' : [['left', plan.left_hand], ['right', plan.right_hand]]
    .map(([side, does]) => [side, fit(does, 200).replace(/^the (left|right) hand\s+/i, '').replace(/\s*\b(for|through(out)?) the (whole|entire)? ?clip\b|\s*\bthroughout\b/gi, '').replace(/[\s.,;:]*$/, '')]).filter(([, does]) => does)
    .map(([side, does]) => `${side === 'left' ? 'Left' : 'Right'} hand: ${does}.`).join(' ');
  const camera = [plan.camera ? sentence(plan.camera, 750 * share) : '', (multi ? SHOT_MOVES : CAMERA_MOVES)[plan.camera_move] ?? ''].filter(Boolean).join(' ');
  return [
    `${frame(job.aspect)} phone video, ${seconds} seconds, ${multi ? `${beats.length} shots joined by hard cuts, casual phone footage` : 'one continuous casual phone clip'}, unpolished.`,
    referenceMap(refs, job.type),
    `PRODUCT (highest priority): the exact object in ${product}. It MUST look like ${product} in every frame: shape, colour, material, motifs, engraving and lettering come ONLY from ${product}. NEVER redesign it or add to it.${size ? ` Real size: ${sentence(size, 200)}` : ''}`,
    // Naming hands puts hands in the picture, so a person's hands are only counted when the shot uses them.
    [job.type === 'clothing_tryon' ? TRY_ON : WHO[type.who],
      type.who === 'person' && /\b(hands?|fingers?|fingertips?|thumbs?)\b/i.test(`${plan.scene} ${beats.join(' ')}`) ? 'Every hand in the picture has five fingers, never more than two hands.' : ''].filter(Boolean).join(' '),
    ...(framing(job) ? [`FRAMING: ${framing(job)}`] : []),
    ...(multi ? [`CONTINUITY: the same product${type.who === 'none' ? '' : type.who === 'hands' ? ', the same hands' : ', the same person and clothes'}, the same room and the same light in every shot. Each new shot starts with a hard cut.`] : []),
    ...(hands ? [`HANDS: ${hands}`] : []),
    `SCENE: ${sentence(plan.scene, 850 * share)}`,
    // Detailed sections. A short plan (demo, older jobs) leaves them out.
    ...[['ROOM LAYOUT AND MEASUREMENTS', plan.layout, 1150], ['LIGHT', plan.light, 750]].filter(([, v]) => v).map(([k, v, max]) => `${k}: ${sentence(v, max * share)}`),
    `CAMERA: ${camera}`,
    ...[['BEHAVIOUR', plan.behaviour, 1050], ['FACE AND EXPRESSION', plan.expression, 1050], ['PRODUCT MOVEMENT', plan.movement, 1050], ['REALISM', plan.realism, 650]].filter(([, v]) => v).map(([k, v, max]) => `${k}: ${sentence(v, max * share)}`),
    ...beats.map((b, i) => `${times[i][0]}s to ${times[i][1]}s: ${multi ? `SHOT ${i + 1}. ` : ''}${sentence(String(b).replace(/^\s*\d+(\.\d+)?\s*s?\s*(-|–|to)\s*\d+(\.\d+)?\s*s\s*:?\s*/i, ''), 750 * share)}`),
    line ? `The person says, in ${clip(job.product.language, 60)}, exactly these words and nothing else: "${line}" Lips match.` : 'No speech.',
    `SOUND: phone microphone, quiet room, ${soundLine(plan.sound)}. No music.`,
    END,
  ].join('\n');
}

const END = 'No subtitles, no on-screen text, no stickers, no watermark.';
const INVENTABLE = /\b(gold(?!en hour)(en)?|gemstones?|diamonds?|pearls?|enamel(led)?|filigree|crystals?|rub(y|ies)|emeralds?|sapphires?)\b/gi;

/**
 * The gate before money. Each rule is a defect that a real run of this app produced.
 * It reads only the final text, so it judges agent scripts and hand edits alike.
 */
export function lint(job, prompt) {
  const out = conflicts(prompt);
  const lines = String(prompt).split('\n');
  const refs = references(job);
  if (/\bundefined\b|\bnull\b|\bNaN\b|\[object /.test(prompt)) out.push('The script contains a missing value.');
  if (/(?<!\.)\.\.(?!\.)|[,;:]\.|\.,/.test(prompt)) out.push('The script has broken punctuation.');
  for (const l of lines) {
    const seen = l.split(/(?<=\.)\s+/).map((x) => x.toLowerCase()).filter((x) => x.includes(' '));
    if (new Set(seen).size !== seen.length) { out.push('A sentence is repeated.'); break; }
  }
  if (!refs.some((r) => r.role === 'product')) out.push('A product photo is required.');
  const used = [...String(prompt).matchAll(/@Image(\d+)/g)].map((m) => Number(m[1]));
  if (used.some((n) => n < 1 || n > refs.length)) out.push('The script names an @Image that is not attached.');
  if (refs.some((_, i) => !used.includes(i + 1))) out.push(`Every attached image must be named: @Image1 to @Image${refs.length}.`);
  if (/reference image/i.test(prompt)) out.push('Call pictures @Image1, @Image2, not "reference image".');
  if (/\bnot (worn|shown|visible|used|in (this|the) (video|clip|frame))\b/i.test(prompt)) out.push('It names something that is absent; the model would draw it.');
  if (/not an advert/i.test(prompt)) out.push('Remove "not an advert".');
  let at = 0, broken = false;
  for (const l of lines) {
    const m = l.match(/^([\d.]+)s to ([\d.]+)s:\s*(.*)$/);
    if (!m) continue;
    if (Number(m[1]) !== at || !(Number(m[2]) > at) || /^[\d.]+\s*s?\s*(-|–|to)\s*[\d.]+\s*s\b/.test(m[3])) broken = true;
    at = Number(m[2]);
  }
  if (broken || at !== job.seconds) out.push(`The timed beats must run from 0 to ${job.seconds} s, once each.`);
  if (lines.at(-1) !== END) out.push('The end of the script is missing.');
  const facts = `${job.product.description ?? ''} ${job.product.name ?? ''}`.toLowerCase();
  const invented = lines.filter((l) => /^[\d.]+s to /.test(l)).join(' ').match(INVENTABLE)?.find((w) => !facts.includes(w.toLowerCase()));
  if (invented) out.push(`"${invented}" is not in your description.`);
  return out;
}

/** What the user approved. Any change to it needs a new approval. */
export const approvalKey = ({ prompt, refs, seconds, aspect }) =>
  createHash('sha256').update(JSON.stringify([VIDEO_MODEL, RESOLUTION, clampAspect(aspect), seconds, prompt, refs.map((r) => r.file)])).digest('hex').slice(0, 20);

// ---------- sheet prompts ----------
// An image model draws what is named, so "no jewellery" puts jewellery in the picture.
const ABSENT = /\b(no|without) (visible )?(jewell?ery|products?|people|person|accessor\w*|logos?|piercings?|watch(es)?|rings?|earrings?|necklaces?)\b/i;
const BANNED = /\b(cinematic|stunning|beautiful|8k|studio light\w*|child|children|kids?|teen\w*)\b/i;
const NOT_A_THING = /^(unisex|mini|small|large|handmade|hand|with|from|and|the|for|925|silver|gold|leather|cotton|wood(en)?|glass|ceramic|natural|amazigh|berber)$/;
/** The nouns that would put the product itself into a sheet, which must show only who and where. */
export const productWords = (name) => [...new Set(String(name ?? '').toLowerCase().match(/\p{L}{3,}/gu) ?? [])].filter((w) => !NOT_A_THING.test(w));
const names = (words) => (words.length ? new RegExp(`(?<!\\p{L})(${words.join('|')})s?(?!\\p{L})`, 'iu') : /(?!)/);

// The place sheet once drew a person in other clothes than the character's.
const PEOPLE = /\b(person|people|woman|women|man|men|she|he|seated|chest|shoulders|hands?)\b/i;
export function lintSheet(prompt, words = [], max = 1500, placeOnly = false) {
  const out = [];
  if (placeOnly && PEOPLE.test(prompt)) out.push('The place sheet shows the empty place: describe only the room and its objects.');
  if (names(words).test(prompt)) out.push('Do not mention the product; the sheet shows only the person or the place.');
  if (!String(prompt ?? '').trim()) out.push('The sheet prompt is empty.');
  if (ABSENT.test(prompt)) out.push('It names something as absent; say what is there instead.');
  const word = String(prompt).match(BANNED)?.[0];
  if (word) out.push(`Do not use "${word}".`);
  if (String(prompt).length > max) out.push('Make the prompt much shorter.');
  return out;
}
/** Last resort after the retry: cut the offending clauses rather than pay to draw them. */
export const cleanSheet = (prompt, words = [], max = 1500, placeOnly = false) => String(prompt ?? '').split(/(?<=\.)\s+/)
  .map((s) => s.replace(/\.$/, '').split(/[,;:]\s*/).filter((c) => !ABSENT.test(c) && !BANNED.test(c) && !names(words).test(c) && !(placeOnly && PEOPLE.test(c))).join(', '))
  .filter(Boolean).map((s) => `${s}.`).join(' ').slice(0, max);

// ---------- input checks ----------
export function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  return null;
}
export const MEDIA_PATH = /^\/media\/([a-f0-9]{12})\/([a-z]+-[a-f0-9]{8}\.(?:jpg|png|webp|mp4|svg))$/;

// Words a shop may not promise in a spoken ad without proof. A floor under the guard agent, not a replacement.
// "100%" sits outside the word group: there is no word boundary after a % sign.
const RISKY = /\b(cures?|heals?|treats?|guaranteed?|clinically|doctor[- ]approved|lose weight|anti[- ]?ageing|anti[- ]?aging|best in the world|miracle)\b|(?<![\d.,])100\s?(?:[%٪]|percent\b)(\s*[\p{L}]+)?|\bremoves? (?:wrinkles|acne)\b|يعالج|يشفي|مضمون|guérit|soigne|garanti/giu;
const squash = (s) => String(s ?? '').toLowerCase().replace(/\s*[%٪]\s*/g, '% ').replace(/\s+/g, ' ');
/** `own` is the shop's text: "100% Creatine" may be said when the shop's product is called that. */
export function riskyWords(text, own = '') {
  const known = squash(own);
  for (const [found] of String(text ?? '').matchAll(RISKY)) {
    if (!/^100/.test(found)) return found;
    const said = squash(found).trim();
    if (!/\p{L}/u.test(said) || !known.includes(said)) return found.trim();
  }
  return null;
}
/** The shop's words about its own product. */
export const ownWords = (job) => `${job.product.name ?? ''}. ${job.product.description ?? ''}`;
