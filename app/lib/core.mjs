// Pure rules. No I/O, so every invariant here can be tested exhaustively or by property.
import { FEELINGS, breathLine, feelingLine, loudLine, backgroundSounds } from './sound.mjs';
import { createHash } from 'node:crypto';
import { TYPES } from './types.mjs';
import { isDarija, sayingLine } from './darija.mjs';
import { voiced, unvoiced, MARKS } from './harakat.mjs';

export const VIDEO_MODEL = 'meta/muse-video-2';
export const IMAGE_MODEL = 'bytedance-seed/seedream-5-5';
export const SECONDS = { min: 4, max: 20 }; // Muse Video 2 makes 4 to 30 seconds in one take
/**
 * The three lengths a video can have. Each has its own angles, so the length comes with the angle and is never asked on
 * its own. `purpose` is what the length is for, `brief` what the script holds, as the shop reads it; `arc` is the same
 * for whoever writes the words.
 */
export const LENGTHS = [
  { id: 'short', label: 'Short', purpose: 'Settle one thing', seconds: 6, brief: 'One question or moment, and the one fact that answers it', arc: 'One question or moment and the ONE fact that answers exactly it, in two short sentences. First: a doubt, a choice or a moment the viewer knows. Second: that fact, with its number when the shop gave one, as the speaker\'s own short verdict. No second benefit, ingredient or feature.' },
  { id: 'medium', label: 'Medium', purpose: 'Show the proof', seconds: 10, brief: 'A hook, the proof up close, a choice or a verdict', arc: 'Three beats on one fact. 1. A hook: a real choice, a blunt question or a moment that goes wrong. 2. The fact that answers exactly that hook, while the viewer sees the proof. 3. A choice put to the viewer or a short verdict, as a full sentence. Spare words go to the moment, never to a second benefit.' },
  { id: 'long', label: 'Long', purpose: 'Make them see it in their day', seconds: 20, brief: 'A hook, a moment of the day, the proof, a second angle, a question back', arc: 'Five beats of about the same length, one for each shot: 1. a hook; 2. the moment of the viewer\'s day where it matters; 3. the product comes in with the fact that answers the hook; 4. the proof up close, from a second angle: how or when it is used, the doubt it settles, or one more stated fact; 5. a short verdict and a real question back to the viewer. Each beat says something new. With few facts, tell more of the viewer\'s day.' },
];
/** How the words of this length are built. */
export const arcOf = (seconds) => LENGTHS.findLast((l) => seconds >= l.seconds)?.arc ?? LENGTHS[0].arc;
/** Shots joined by hard cuts, still in one paid generation: 2 from 6 s (the opening, its answer), 3 from 9 s (hook, close-up insert, close), 5 from 15 s. */
export const shotCount = (seconds) => (seconds >= 15 ? 5 : seconds >= 9 ? 3 : seconds >= 6 ? 2 : 1);
/** The shots of this job: a Pro brief keeps the shots it was written with. */
export const shotsFor = (job) => job.pro?.brief?.beats?.length || shotCount(job.seconds);
export const isMultiShot = (seconds) => shotCount(seconds) > 1;
export const RESOLUTION = '720p'; // the only resolution Muse Video 2 lists
/** Frame shapes offered, all listed by Muse Video 2. The first is the default. */
export const ASPECTS = ['9:16', '3:4', '1:1', '16:9'];
export const clampAspect = (a) => (ASPECTS.includes(a) ? a : ASPECTS[0]);
export const frame = (a) => `${{ '1:1': 'Square', '16:9': 'Horizontal' }[clampAspect(a)] ?? 'Vertical'} ${clampAspect(a)}`;
export const MAX_PRODUCT_PHOTOS = 4;
export const MAX_SIDE_PHOTOS = 3;
export const MAX_PROMPT = 10000;

const cents = (n) => Math.round(n * 1000) / 1000;
/** The silence before the first word. */
export const SILENCE = 0.3;
/** What is left after the last word. With 0.3 s the voice of 6 in 10 real videos ran into the last frame: the model overruns by 0.2 to 0.3 s. */
export const TAIL = 0.9;
export const speechWindow = (seconds) => [SILENCE, Math.round((seconds - TAIL) * 10) / 10];
/**
 * How fast the person talks, in words a second: `least` and `most` are what the writers aim for, and a line under
 * `floor` leaves the clip half silent and is never filmed. The videos people liked best ran at 2.7 to 2.9.
 */
export const PACES = {
  natural: { label: 'Natural', floor: 1.9, least: 2.2, most: 2.85 },
  calm: { label: 'Calm', floor: 1.5, least: 1.75, most: 2.3 },
  fast: { label: 'Fast', floor: 2.5, least: 2.8, most: 3.4 },
};
export const paceOf = (pace) => (Object.hasOwn(PACES, pace ?? '') ? pace : 'natural');
const wordsAt = (seconds, pace, k) => { const [from, to] = speechWindow(seconds); return Math.floor((to - from) * PACES[paceOf(pace)][k] + 1e-9); };
export const spokenLimit = (seconds, pace) => wordsAt(seconds, pace, 'most');
export const spokenMin = (seconds, pace) => wordsAt(seconds, pace, 'least');
export const spokenFloor = (seconds, pace) => wordsAt(seconds, pace, 'floor');
/** The speed these words really need, said to the video model. It follows the line, so few words are never rushed. */
const speed = (rate) => (rate < 2.15 ? 'unhurried, with a real pause where one thought ends and the next begins'
  : rate < 2.95 ? 'the easy speed of someone talking to a friend, with a short pause where a thought ends, never rushed'
    : 'quick and chatty, one sentence tumbling into the next, every word still clear');
/** Whose voice it is, so an off-camera voice is not left to the model. The shop's choice wins, then the drawn sheet. */
function voiceOf(job) {
  const seen = job.choices?.sex ?? /\b(woman|man)\b/i.exec(job.sheets?.character?.prompt ?? '')?.[1]?.toLowerCase();
  return `One single adult voice${seen ? `, a ${seen}'s` : TYPES[job.type].who === 'person' ? ' that fits the person in the picture' : ''}, the same from the first word to the last.`;
}
/** `count` is every word heard, the second voice's too: both share the same seconds. */
/** The other person's voice, told apart from the main one: without it both were heard as one speaker. */
function secondVoice(job) {
  const main = job.choices?.sex ?? /\b(woman|man)\b/i.exec(job.sheets?.character?.prompt ?? '')?.[1]?.toLowerCase(), { sex, age } = job.pro?.companion ?? {};
  return `said by another adult${sex ? `, a ${sex}` : ''}${age ? ` in their ${age}` : ''}, ${sex && main && sex !== main ? '' : 'clearly lower and rougher than the main voice, '}a little further from the microphone`;
}
const delivery = (job, seconds, count) => {
  const language = job.product.language ?? '';
  const [from, to] = speechWindow(seconds);
  return [
    voiceOf(job),
    `TEMPO: the first word lands at ${from}s and the last one is finished by ${to}s: ${count} words in ${cents(to - from)} seconds, ${speed(count / (to - from))}.`,
    `ENDING: the last word is said in full, and nobody speaks from ${to}s to ${seconds}s.`,
    'Short words run together the way people really talk.',
    /moroc|maroc|dar[ie]?d?ji?a|مغرب|دارجة/i.test(language) ? 'Accent: a young Moroccan from Casablanca talking to a friend, everyday street Darija, never the accent of the news or of another Arab country.' : 'Accent: the everyday accent of a native speaker talking to a friend, never an announcer.',
    "Recorded by the phone's own microphone.",
  ].filter(Boolean).join(' ');
};
/** Longest spoken text kept, in characters: a 20 second line has twice the words of a 10 second one. */
export const maxSpoken = (seconds) => (seconds > 10 ? 600 : 300);
/** Words said, not pieces between spaces: "one,two" is two and a lone dash is none. */
export const wordCount = (s) => String(s ?? '').replace(MARKS, '').split(/\s+|(?<=\p{L})[،,؛;؟?!…]+(?=\p{L})|(?<=\p{L}{2})\.+(?=\p{L}{2})/u).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
export const clampSeconds = (s) => Math.min(SECONDS.max, Math.max(SECONDS.min, Math.round(Number(s)) || SECONDS.min));
/** The length whose script says the shop's own sentence word for word: the shortest it fits. Null when it is too long for all. */
export const lengthFor = (say, pace) => LENGTHS.find((l) => wordCount(say) <= spokenLimit(l.seconds, pace)) ?? null;
/** A demo of a Medium or Long video: at most this long, filmed before the whole video is paid for. */
export const DEMO_SECONDS = 6;
export const hasDemo = (seconds) => seconds > LENGTHS[0].seconds + 2;
/**
 * What the demo of a longer script films: the hook and the proof, never only the opening. `parts` is what is said in each
 * shot. When both do not fit, the proof alone is filmed, and a proof too long is cut to its first words.
 */
export function demoPlan(parts, pace) {
  const most = spokenLimit(DEMO_SECONDS, pace);
  const proof = parts.length >= 5 ? 3 : Math.min(1, parts.length - 1);
  const tidy = (x) => String(x ?? '').replace(/[\s,،;؛:]+$/, '');
  for (const shots of [[0, proof], [proof]]) {
    const said = shots.map((i) => tidy(parts[i]));
    if (wordCount(said.join(' ')) <= most) return { shots, said, say: said.join(' ').trim(), seconds: DEMO_SECONDS };
  }
  const say = tidy(String(parts[proof]).split(/\s+/).slice(0, most).join(' '));
  return { shots: [proof], said: [say], say, seconds: DEMO_SECONDS };
}
/** What is said in each shot of a video: the cut the video prompt makes, so that writer, reviewer and demo see the same one. */
export const shotWords = (line, seconds) => splitSaid(line, beatTimes(shotCount(seconds), seconds));
export const saidByShot = (line, seconds) => (line && shotCount(seconds) > 1
  ? shotWords(line, seconds).map((words, i) => `Shot ${i + 1} is seen while this is said: "${words}"`).join('\n') : '');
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
export const next = (state, event) => (Object.hasOwn(MACHINE, state) && Object.hasOwn(MACHINE[state], event) ? MACHINE[state][event] : null);

// ---------- references and prompt ----------
/** The order here is the order the files are sent, so the numbers in the prompt match them. */
export function references(job) {
  const refs = job.photos.product.map((file) => ({ file, role: 'product' }));
  if (job.sheets.character?.file) refs.push({ file: job.sheets.character.file, role: 'character' });
  if (job.sheets.environment?.file) refs.push({ file: job.sheets.environment.file, role: 'environment' });
  // A Pro story may bring a second person or place. They come last, so the numbers before them stay.
  for (const role of ['character2', 'environment2']) if (job.sheets[role]?.file) refs.push({ file: job.sheets[role].file, role });
  return refs;
}

const ROLE = {
  hands: 'the character sheet: whose hands appear (skin and nails)',
  product: 'THE PRODUCT',
  character: 'the character sheet: who appears (face and hair from the large close-up, clothes from the other two views)',
  environment: 'the environment sheet: the place',
  character2: 'the second character sheet: the other person',
  environment2: 'the second environment sheet: the second place',
};
const tag = (i) => `@Image${i + 1}`;
export function referenceMap(refs, type) {
  const map = refs.map((r, i) => `${tag(i)} is ${r.role === 'product' && i > 0 ? 'the same product from another side or for size' : r.role === 'character' && TYPES[type]?.who === 'hands' ? ROLE.hands : r.role === 'character' && type === 'clothing_tryon' ? 'the character sheet: who appears (face and hair from the large close-up)' : ROLE[r.role]}.`).join(' ');
  return refs.some((r) => r.role !== 'product') ? `${map} NEVER show a sheet itself or its panel layout.` : map;
}

/**
 * Beat times are assigned here, never by a model, so they always cover 0..seconds with no gap. With `words`, how many
 * are heard in each shot, a shot lasts as long as its words need: equal shots once had to hold 14 words in 3 seconds.
 */
export function beatTimes(count, seconds, words = null) {
  const total = words?.reduce((a, b) => a + b, 0);
  if (words?.length === count && count > 1 && total > 0) {
    const [from, to] = speechWindow(seconds), least = Math.min(1.5, seconds / count);
    const need = words.map((n, i) => Math.max(least, (n / total) * (to - from) + (i ? 0 : from) + (i === count - 1 ? seconds - to : 0)));
    // What the shortest shots were given is taken from the others, in the share each has to spare.
    const over = need.reduce((a, b) => a + b, 0) - seconds, spare = need.reduce((t, n) => t + n - least, 0);
    let at = 0;
    const ends = need.map((n) => (at += n - (spare > 0 ? (over * (n - least)) / spare : 0))).map((e, i) => (i === count - 1 ? seconds : Math.round(e * 10) / 10));
    return ends.map((end, i) => [i ? ends[i - 1] : 0, end]);
  }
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
/** Too long? End where a clause ends, so no instruction is left half said. */
function clauses(v, max) {
  const all = clip(v, Infinity);
  if (all.length <= max) return all;
  const stop = Math.max(...[',', '.', ';'].map((c) => all.lastIndexOf(c, max)));
  return stop > max / 3 ? all.slice(0, stop) : fit(all, max);
}
const sentence = (v, max) => fit(v, max).replace(/[\s.,;:]*$/, '.');
// A try-on sheet wears plain basics, so the clothes come from the product photo.
const TRY_ON = 'one invented adult, the one on the character sheet. Same face and hair all the way through. Wears the garment in @Image1 in place of the plain clothes on the sheet.';
const WHO = {
  person: 'one invented adult, the one on the character sheet. Same face, hair and clothes all the way through.',
  hands: 'only two hands and forearms, matching the character sheet. Exactly two hands, five fingers each, each entering from a named side.',
  none: 'the product is the only subject, alone in the place.',
};
// Whoever films their own hand holds the phone with the other one.
const ONE_HAND = 'only one right hand and forearm, matching the character sheet, five fingers, entering from the right side. The left hand of the same person holds the phone.';

// ---------- detail without conflicts ----------
const wholeWord = (w) => new RegExp(`(?<!\\p{L})${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}s?(?!\\p{L})`, 'iu');
/** The parts the writer says the clip does not show. */
const hiddenParts = (plan) => (plan.not_in_video ?? []).map((w) => clip(w, 30).toLowerCase()).filter((w) => w.length > 2);
/** A part listed as not shown but written elsewhere would be drawn: a note for the rewrite, never a block. */
export function hiddenNotes(plan) {
  const places = [['scene', plan.scene], ['movement', plan.movement], ['left_hand', plan.left_hand], ['right_hand', plan.right_hand], ['the beats', (plan.beats ?? []).join(' ')]];
  return hiddenParts(plan).flatMap((w) => {
    const found = places.filter(([, v]) => wholeWord(w).test(String(v ?? ''))).map(([k]) => k);
    return found.length ? [`"${w}" is in not_in_video but also in ${found.join(' and ')}: remove it there.`] : [];
  });
}
/** Whole parts only: a cut size once lost the chain length. A part not shown is left out, or the model draws it. */
function sizeLine(size, hidden) {
  let out = '';
  for (const part of String(size ?? '').split(';').map((p) => clip(p, Infinity)).filter(Boolean)) {
    if (hidden.some((w) => wholeWord(w).test(part))) continue;
    const next = out ? `${out}; ${part}` : part;
    if (next.length <= 200) out = next;
  }
  return out;
}

// Never behind the voice: talk, music, a silent room, the film crew. Nor anything the gates below would refuse.
const UNHEARD = /\b(music|radio|songs?|sing\w*|speech|voices?|talk\w*|speak\w*|tv|television|quiet|silen\w*|phone|camera|lens|wall|no|not|without|undefined|null|nan)\b|reference image|\d/i;
/** What was said about this video's background, one sound at a time, with everything unusable left out. */
function heardSounds(job, text) {
  return soundLine(String(text ?? '').replace(/[^\p{L}\p{M}\p{N} ,.;:'-]/gu, ' '), '').split(', ')
    .filter((c) => /\p{L}{3}/u.test(c) && c.length <= 70 && !UNHEARD.test(c) && !FILM.test(c) && !riskyWords(c, ownWords(job), isCare(job)));
}

/** The code states the room, the speech and the music once; the writer's copies of them are removed. */
export function soundLine(sound, none = 'soft handling sounds') {
  const said = clip(sound, Infinity)
    .replace(/\bquiet[\w -]{0,24}?room(\s+tone)?\b|(\b(distant|faint|soft|low|gentle|subtle)\s+)?\broom tone( of [^:,.;]*)?/gi, ' ')
    .replace(/\bno (speech|voice|music)\b/gi, ' ')
    .split(/[.;,:]/)
    .map((c) => c.replace(/\s+/g, ' ').replace(/^\s*((and|with)\b\s*)+|(\s*\b(and|with))+\s*$/gi, '').trim())
    .filter((c) => c && !/\b(speech|voice|music|room tone)\b/i.test(c))
    .map((c) => c[0].toLowerCase() + c.slice(1))
    .join(', ');
  return fit(said || none, 300).replace(/[\s.,;:]*$/, '');
}

// An unambiguous object first, then worn parts: "ring with a chain band" is a ring, "pendant earrings" are earrings.
const PIECES = [
  ['necklace', /necklace|choker|collier|قلادة/i],
  ['bracelet', /bracelets?\b|\bbangles?\b|\bcuffs?\b|\bgourmettes?\b/i],
  ['ring', /\brings?\b|\bbagues?\b|خاتم/i],
  ['earrings', /earring|creole|\bstuds?\b|\bhoops?\b|boucles? d['’ ]?oreilles?|أقراط|حلق/i],
  ['necklace', /pendant|chain|collar|pendentif/i],
];
// In the shop's wish only the object's own name counts: "a white collar" there is not a necklace.
const NAMED = [...PIECES.slice(0, -1), ['earrings', /\b(on|in|at) (the|her|his|an?|one) ear\b/i]];
// A piece that can be worn two ways says so. The name is rewritten at every run, so it must not pick the way.
const AS_NECKLACE = /\b(as a (necklace|pendant)|en (collier|pendentif))\b/i;
/** Which piece of jewellery is filmed: what the shop asked to see, else the way the shop says it can be worn, else its name. */
export function jewelPiece(job) {
  if (job.type !== 'jewelry') return null;
  const asked = NAMED.find(([, re]) => re.test(job.direction ?? ''));
  if (asked) return asked[0];
  if (AS_NECKLACE.test(job.product.description ?? '')) return 'necklace';
  for (const what of [job.product.name, job.product.description]) {
    const found = PIECES.find(([, re]) => re.test(what ?? ''));
    if (found) return found[0];
  }
  return null;
}
const AREAS = { necklace: 'from the chin to the upper chest', ring: 'on the hand and wrist', bracelet: 'on the hand and wrist', earrings: 'on the ear and jaw' };

/** Jewellery was filmed head to chest, which made a 3 cm pendant a speck. */
export function framing(job) {
  if (job.type !== 'jewelry') return '';
  return `Close-up ${AREAS[jewelPiece(job)] ?? 'on the product and the skin around it'}. The product fills at least a quarter of the picture width.`;
}

/** The two ways these videos are filmed. The shop picks one, or the format does; code writes the sentence, never an agent. */
export const CAMERA = {
  tripod: 'Tripod: the phone stays still from the first frame to the last.',
  handheld: 'Handheld: the phone has the tiny natural shake of a hand, bobs a little with the breath and the words, and the framing holds within each shot.',
};
// Both hands or the whole body are needed here, so people put the phone on a ring-light stand. The rest is a phone in a hand.
const ON_STAND = new Set(['beauty_apply', 'clothing_tryon', 'bags_shoes', 'jewelry', 'unboxing', 'asmr_hero']);
/** The shop's choice always wins. Without one the type decides. */
export const cameraMode = (wanted, type) => (Object.hasOwn(CAMERA, wanted) ? wanted : ON_STAND.has(type) ? 'tripod' : 'handheld');
/** A format's usual camera text, said for the chosen way of filming, so the two never disagree. */
export const cameraText = (text, mode) => ((/tripod|mount|propped|locked/i.test(text) ? 'tripod' : 'handheld') === mode ? text
  : mode === 'handheld' ? text.replace(/on a tripod/i, 'handheld').replace(/,? ?picture locked/i, '')
    : text.replace(/(front camera )?held (by the person filming|in the left hand at arm's length)/i, 'on a tripod'));
// The look is one fixed sentence too: a story someone posts from their phone, never a produced advert.
const look = (who, outdoors, mode) => {
  const lit = who === 'person' ? 'the face and the product' : 'the product', stand = mode === 'tripod' && !outdoors;
  return `LOOK: a casual Snapchat story shot on an iPhone${stand ? ' on a ring-light stand at home' : ''}, raw and unpolished, true everyday colours, ${who === 'person' ? 'natural skin with pores, small marks and a little shine, ' : ''}sharp from the front to the back wall. ${outdoors ? `Open daylight on ${lit}.` : stand ? `Soft even white ring light straight from the front on ${lit}, ordinary room light behind.` : `Ordinary daylight and room light on ${lit}.`}`;
};
/** The same look for reference pictures. */
export const PHOTO_LOOK = 'Raw iPhone photo, sharp from front to back, true everyday colours, bright even neutral-white light from the front.';
export const FILM = /\b(cinematic|film (grain|look)|bokeh|shallow (depth|focus)|depth of field|blurred background|golden hour|colou?r grad\w*|rim light|back-?lit|raking light|anamorphic|slow[- ]motion|\d+ ?mm lens|(focus|rack) pull|glints?)\b/i;

// A frying pan is not a camera move: "pan" counts only where it can only be the camera.
const MOVES = /\b(push(es|ing)?|drift(s|ing)?|panning|(camera|phone|lens|it) pans|pan (across|toward|towards)|(slow|slight|gentle|quick) pan|zoom(s|ing)?|orbit(s|ing)?|dolly|tilts|tilting|circles|circling|rises|rising|(moves?|moving) (\d+\s*cm )?(closer|in\b|back|forward|up\b|down\b))/i;
const STILL = /\b(stays? still|picture locked|locked[- ]off|never moves|does not move|stays fixed|same framing)\b/i;
// Outside the CAMERA line, a move is the camera's only when it follows the camera's name: a head that tilts
// toward the lens is not the lens tilting.
const OF_CAMERA = /\b(?:camera|phone|lens)\b(?:(?!\b(?:and|as|while|then|she|he|her|his|their|hands?|steam|hair)\b)[^.,;]){0,40}|\b(?:(?:slow|slight|gentle|quick) (?:push|pan|zoom|orbit|drift)|(?:push|zoom)[- ]in|zooming|dolly|panning|picture locked|locked[- ]off|same framing)\b[^.,;]{0,20}/gi;
const REFUSED = /\b(never|no|not|without)\s+(zoom|pan|tilt|drift|push|orbit|cut|change)\w*/gi;
const SIDE = String.raw`\b(left|right)(?:[- ]hand| side)? wall`;
// Only wording that puts the window itself on a wall: light reaching a wall does not move the window.
const WALL = new RegExp(`window(?:\\s+(?!(?:light|and|glow|sun)\\b)\\w+){0,2}?\\s*[:,]?\\s+(?:(?:on|in|along|into)\\s+)(?:the\\s+)?${SIDE}|window\\s*[:,]\\s*${SIDE}|${SIDE}\\s+(?:has|holds|with)\\s+(?:a|the|one)\\s+(?:\\w+\\s+){0,2}?window(?!\\s+light)`, 'gi');

/** Pairs of instructions that cannot both be filmed. Reads only the final text, so hand edits are judged too. */
export function conflicts(prompt) {
  const text = String(prompt).split('\n').map(unsaid).join('\n'), out = [];
  const camera = text.split('\n').flatMap((l) => (l.startsWith('CAMERA:') ? [l] : l.split(/(?<=\.)\s+/).flatMap((s) => s.match(OF_CAMERA) ?? []))).join('. ');
  const refused = camera.match(REFUSED), allowed = camera.replace(REFUSED, ' ');
  if (MOVES.test(allowed) && (STILL.test(allowed) || refused?.some((r) => !/cut|change/i.test(r)))) out.push('The camera is told both to move and to stay still.');
  if (new Set([...text.matchAll(WALL)].map((m) => m.slice(1).find(Boolean).toLowerCase())).size > 1) out.push('The window is placed on two different walls.');
  // With cuts the close-up belongs to one shot, so only that shot's line can contradict it.
  const only = /^FRAMING: Shot (\d) only\./m.exec(text)?.[1];
  const shot2 = only ? text.split('\n').filter((l) => new RegExp(`^[\\d.]+s to [\\d.]+s: SHOT ${only}\\.`).test(l)).join(' ') : null;
  const closeUp = /^FRAMING: (?:Shot \d only\. )?Close-up/m.test(text);
  if (closeUp && /\b(above (the top of )?(her|his|their|the) head|mid-chest|full[- ]body|head[- ]to[- ]toe)\b/i.test(shot2 ?? text)) out.push('The shot is a close-up but also asks for the whole head or body.');
  const moving = (shot2 ?? text.split('\n').filter((l) => /^(BEHAVIOUR|FACE AND EXPRESSION|[\d.]+s to )/.test(l)).join(' '))
    .replace(/\beye[- ]level\b|\beyes?\b[^.]{0,20}?\bout of (?:the )?(?:frame|shot)\b|\bhook[- ]and[- ]eye\b/gi, '');
  if (/^FRAMING: (?:Shot \d only\. )?Close-up from the chin/m.test(text) && /\b(eyes?|brows?|blinks?|gaze|glances?|forehead)\b/i.test(moving)) out.push('The shot starts at the chin but describes what is above it.');
  return out;
}

const DETAIL = { scene: 150, layout: 60, camera: 60, behaviour: 100, movement: 100 };
/** Detail is asked field by field. One total length made the writer pad and contradict itself. */
export function thin(plan, who = 'person') {
  const out = Object.entries(DETAIL).filter(([k]) => !(k === 'behaviour' && who === 'none')).filter(([k, n]) => String(plan[k] ?? '').trim().length < n).map(([k, n]) => `Write ${k} in more detail: at least ${n} characters.`);
  if ((plan.beats ?? []).some((b) => String(b).trim().length < 60)) out.push('Write each of the beats in more detail: at least 60 characters.');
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

/** The sentence cut into what each shot says: by time, and at a comma or full stop where one is near. */
export function splitSaid(line, times) {
  const words = String(line).split(/\s+/).filter(Boolean), [from, to] = speechWindow(times.at(-1)[1]);
  let at = 0;
  return times.map(([, end], i) => {
    const want = Math.round(Math.min(1, Math.max(0, (end - from) / (to - from))) * words.length);
    const near = [0, -1, 1, -2, 2, -3, 3].find((d) => /[.,!?;:\u060C\u061F]$/.test(words[want + d - 1] ?? ''));
    const cut = i === times.length - 1 ? words.length : Math.min(words.length, Math.max(at + 1, want + (near ?? 0)));
    const part = words.slice(at, cut).join(' ');
    at = cut;
    return part;
  });
}

function byShot(line, counts, shots) {
  const words = String(line).split(/\s+/).filter(Boolean);
  if (counts?.length !== shots || counts.reduce((a, b) => a + b, 0) !== words.length) return null;
  let at = 0;
  return counts.map((n) => words.slice(at, (at += n)).join(' '));
}

/** `share` shrinks every written field by the same share. */
function build(job, plan, share) {
  const type = TYPES[job.type];
  const seconds = clampSeconds(job.seconds);
  const beats = plan.beats.slice(0, 5);
  const multi = isMultiShot(seconds);
  // The shop's own sentence is said word for word; the writer's is used only when the shop wrote none.
  const line = type.spoken ? clip(job.say || plan.spoken_line, maxSpoken(seconds) + 100).replace(/"/g, "'").replace(/[{}\[\]]/g, '') : '';
  const refs = references(job);
  const at = (role) => { const i = refs.findIndex((r) => r.role === role); return i < 0 ? '' : tag(i); };
  const story = job.pro?.story, other = at('character2'), elsewhere = at('environment2');
  const inShot = (i) => [story?.shots[i]?.other && other ? ` ${other} is also in the picture.` : '', story?.shots[i]?.second && elsewhere ? ` This shot takes place in ${elsewhere}.` : ''].join('');
  const voices = job.pro?.cues?.some((c) => c.includes('First the second voice'));
  // The words of both voices, shot by shot: they share the seconds.
  const replies = beats.map((_, i) => wordCount(/ Says: "([^"]*)"/.exec(job.pro?.cues?.[i] ?? '')?.[1]));
  const written = line ? byShot(line, job.split ?? job.pro?.split, beats.length) : null;
  const times = beatTimes(beats.length, seconds, written?.map((w, i) => wordCount(w) + replies[i]));
  const product = refs.flatMap((r, i) => (r.role === 'product' ? [tag(i)] : [])).join(' and ');
  // A part that is left out of the video is left out of the size line too, or the model draws it.
  const hidden = hiddenParts(plan);
  const size = sizeLine(job.product.size, hidden);
  const outdoors = /\b(street|outdoors?|outside|open shade|garden|terrace|rooftop|balcony|market|park|beach|courtyard|patio)\b/i.test(plan.scene ?? '');
  const hands = type.who === 'none' ? '' : [['left', plan.left_hand], ['right', plan.right_hand]]
    .map(([side, does]) => [side, clauses(does, 320).replace(/^the (left|right) hand\s+/i, '').replace(/\s*\b(for|through(out)?) the (whole|entire)? ?clip\b|\s*\bthroughout\b/gi, '').replace(/[\s.,;:]*$/, '')]).filter(([, does]) => does)
    .map(([side, does]) => `${side === 'left' ? 'Left' : 'Right'} hand: ${does}.`).join(' ');
  const mode = job.filming ?? cameraMode(job.camera, job.type);
  const camera = [plan.camera ? sentence(plan.camera, 750 * share) : '', CAMERA[mode]].filter(Boolean).join(' ');
  // The scene planner's sounds, shot by shot; without a plan, the writer's one sound field.
  const planned = job.scenes?.shots ?? plan.shots ?? [];
  const sfx = multi && planned.length === beats.length && planned.every((x) => soundLine(x.sfx, ''))
    ? planned.map((x, i) => `Shot ${i + 1}: ${soundLine(x.sfx, '')}.`).join(' ')
    : `${soundLine(planned.map((x) => x.sfx).filter(Boolean).join(', ') || plan.sound)}.`;
  // The shop's wish first, then the director's ear for this video, and the list of its place behind both.
  const said0 = [job.scenes?.ambient, job.direct?.ambience, plan.ambient].map((text) => heardSounds(job, text)).find((list) => list.length) ?? [];
  const sounds = backgroundSounds({ said: said0, place: plan.place ?? job.place ?? job.direct?.place, outdoors, seed: job.id ?? job.product.name });
  const tone = [job.line?.tone, job.direct?.tone].find((t) => Object.hasOwn(FEELINGS, t ?? '')) ?? 'excited', voiceTone = job.pace === 'calm' && tone === 'excited' ? 'matter_of_fact' : tone;
  const shotsHeard = multi ? beats.length : 1;
  const speaker = type.who === 'person' ? 'The person says' : `Off camera, ${type.who === 'hands' ? 'the person whose hands these are' : 'the person holding the phone'} says`;
  // A Pro brief says which words fall in which shot; when a hand edit changed the count, the usual cut applies.
  const said = line ? written ?? splitSaid(line, times) : [];
  const heard = wordCount(line) + replies.reduce((a, b) => a + b, 0), [, lastWord] = speechWindow(seconds);
  // Said in the last shot itself: a voice still talking on the last frame is heard as a cut.
  const rest = line ? ` By ${lastWord}s the last word is finished; ${type.who === 'person' ? 'the lips close and the look is held, breathing,' : 'the picture is held and only the room is heard'} until ${seconds}s.` : '';
  const cast = job.type === 'clothing_tryon' ? TRY_ON : type.who === 'hands' && mode === 'handheld' && plan.place ? ONE_HAND : WHO[type.who];
  const sheetWho = type.who === 'none' ? '' : clip(job.sheets.character?.who, 160).replace(/["{}\[\]]/g, '').replace(/[\s.,;:]+$/, '');
  const parts = visibleParts(job), items = packItems(job);
  const human = [['BEHAVIOUR', type.who === 'none' ? '' : plan.behaviour, 1050], ['FACE AND EXPRESSION', type.who === 'person' ? plan.expression : '', 1050], ['PRODUCT MOVEMENT', plan.movement, 1050]].filter(([, v]) => v).map(([k, v, max]) => `${k}: ${sentence(v, max * share)}`);
  const mouth = type.who !== 'person' ? 'No face or mouth is in the picture.' : multi ? 'Lips match every word whenever the face is in the picture.' : 'Lips match every word.';
  return [
    `FORMAT: ${frame(job.aspect)} phone video, ${seconds} seconds, ${multi ? `${beats.length} shots joined by hard cuts at the times below, casual phone footage` : 'one continuous casual phone clip'}, unpolished.`,
    referenceMap(refs, job.type),
    // Naming hands puts hands in the picture, so a person's hands are only counted when the shot uses them.
    [`CHARACTER: ${cast}`, sheetWho ? `On the sheet: ${sheetWho}.` : '',
      other ? `A second invented adult, the one on ${other}, with another face and other clothes, appears only in the shots that say so.` : '',
      voices && !other ? 'A friend films and is only heard, from behind the phone.' : '',
      type.who === 'person' && /\b(hands?|fingers?|fingertips?|thumbs?)\b/i.test(`${plan.scene} ${beats.join(' ')}`) ? (other ? 'Each person has at most two hands in the picture, five fingers each.' : 'At most two hands are in the picture, five fingers each.') : ''].filter(Boolean).join(' '),
    `PRODUCT (highest priority): the exact object in ${product}. It MUST look like ${product} in every frame: shape, colour, material, motifs, engraving and lettering come ONLY from ${product}. NEVER redesign it or add to it.${parts ? ` Parts that stay as they are: ${parts}.` : ''}${items.length ? ` ${product} shows ${items.length} separate things sold together, never one object: ${items.join('; ')}. Each keeps its own shape, size and label. A hand holds only the one its shot names; the others stand behind it.` : ''}${size ? ` ${items.length ? 'Size written by the shop, for the single things and not for the whole set' : 'Real size'}: ${sentence(size, 200)}` : ''}`,
    // One close-up for every shot would contradict the cuts, so with several shots it belongs to the closest one.
    ...(framing(job) && !job.pro?.story ? [`FRAMING: ${multi ? `Shot ${beats.length >= 5 ? 4 : 2} only. ` : ''}${framing(job)}`] : []),
    ...(hands ? [`HANDS: ${hands}`] : []),
    'SETTING AND LIGHT:',
    `SCENE: ${sentence(plan.scene, 850 * share)}`,
    // Detailed sections. A short plan (demo, older jobs) leaves them out.
    ...(plan.layout ? [`ROOM LAYOUT AND MEASUREMENTS: ${sentence(plan.layout, 1150 * share)}`] : []),
    look(type.who, outdoors, mode),
    `CAMERA: ${camera}`,
    'SHOTS:',
    ...beats.map((b, i) => `${times[i][0]}s to ${times[i][1]}s: ${multi ? `SHOT ${i + 1}. ` : ''}${sentence(String(b).replace(/^\s*\d+(\.\d+)?\s*s?\s*(-|–|to)\s*\d+(\.\d+)?\s*s\s*:?\s*/i, ''), 750 * share)}${inShot(i)}${job.pro?.cues?.[i] ? ` ${job.pro.cues[i].replace(/ Says: "([^"]*)"/, (_, w) => ` Says: "${voiced(w, job.harakat)}"`)}` : ''}${said[i] ? `${replies[i] ? ' A short beat, then the person in the picture answers.' : ''} Says: "${voiced(said[i], job.harakat)}"` : ''}${i === beats.length - 1 ? rest : ''}`),
    ...(human.length ? ['HUMAN DETAILS:', ...human] : []),
    `AMBIENT: phone microphone, ${outdoors ? 'open air' : 'lived-in room'}, ${sounds.join(', ')}, heard from the first frame to the last${multi ? ' and across the cuts' : ''}, in every breath and pause, never dead silence, quieter than the voice. No music.`,
    `SFX: ${sfx} Each sound lands exactly when the action is seen, close and dry, quieter than the voice.`,
    line ? `VOICE: ${voices ? `Two people talk, one after the other, never at once. The words after "the second voice" are ${secondVoice(job)}; all the other quoted words are the main voice. ` : ''}${speaker} only the quoted words of the shots, in ${clip(job.product.language, 60)}, in order, once each${voices ? ', each turn starting just after the other ends' : ', as one flow across the cuts'}. ${mouth} ${voices ? delivery(job, seconds, heard).replace(/^One single adult voice/, 'The main voice is one adult voice') : delivery(job, seconds, heard)}${isDarija(job.product.language) ? ` ${sayingLine([line, ...(job.pro?.cues ?? []).map((c) => / Says: "([^"]*)"/.exec(c)?.[1] ?? '')].join(' '))}` : ''}` : 'VOICE: none.',
    ...(line ? [
      `BREATHS: ${breathLine(multi ? times.slice(1).map(([at]) => at) : [])}`,
      `FEELING: ${feelingLine(FEELINGS[voiceTone], shotsHeard)}`,
      `LOUDNESS: ${loudLine(FEELINGS[voiceTone], shotsHeard)}`,
    ] : []),
    `LOCKS: the same product${type.who === 'none' ? '' : type.who === 'hands' ? ', hands' : ', face, hair, clothes'}, ${elsewhere ? 'two places' : 'room'} and light from the first frame to the last.`,
    `AVOID: ${type.who === 'none' ? 'extra products' : 'extra hands or products'}, objects that float or jump${type.who === 'person' ? ', airbrushed skin, stiff or theatrical acting' : ''}, a flat read at one volume.`,
    END,
  ].join('\n');
}

const END = 'No subtitles, no on-screen text, no stickers, no watermark.';
/** The parts the reader saw in the photo, kept only when they promise nothing and name no material the shop did not. */
function visibleParts(job) {
  const v = clip(job.product.parts, 200).replace(/["{}\[\]]/g, '').replace(/[\s.,;:]+$/, '');
  if (!v || FILM.test(v) || riskyWords(v, ownWords(job), isCare(job))) return '';
  return (v.match(INVENTABLE) ?? []).every((w) => ownWords(job).toLowerCase().includes(w.toLowerCase())) ? v : '';
}
/** The separate things of a pack, as the usage card names them; one that promises something is left out. */
function packItems(job) {
  const list = (job.product.usage?.items ?? []).map((i) => clip(i, 140).replace(/["{}\[\]]/g, '').split(':')[0].replace(/[\s.,;]+$/, '')).filter((i) => i && !FILM.test(i) && !riskyWords(i, ownWords(job), isCare(job)));
  return list.length > 1 ? list : [];
}
/** A shot's line without the words said in it: those are judged as speech, not as directions. */
const unsaid = (l) => l.replace(/ Says: "[^"]*"/g, '');
/** The line that says how the words are said. Older scripts start with "The person says". */
const isVoice = (l) => /^(VOICE:|The person says)/.test(l);
// The shop may name the material in French or Arabic while the script is in English.
const TRANSLATED = [['gold', /\ben or\b|d['’]or\b|\bor (?:\d|jaune|blanc|rose)|plaqu[ée] or|ذهب/i], ['pearl', /\bperles?\b|لؤلؤ/i], ['diamond', /diamants?|ألماس/i], ['crystal', /cristal|كريستال/i], ['emerald', /émeraude|زمرد/i]];
// "Golden light" and "a pearl-sized dab" name no material.
const INVENTABLE = /\b(gold|golden(?=\s+(?:chain|ring|band|clasp|pendant|earrings?|bracelet|necklace|metal|plating|finish|cap|lid|details?)\b)|gemstones?|diamonds?|pearls?(?![- ]sized)|enamel(led)?|filigree|crystals?(?![- ]clear)|rub(y|ies)|emeralds?|sapphires?)\b/gi;

const MISSING = /\bundefined\b|\bnull\b|\bNaN\b|\[object /;
const brokenMarks = (s) => /(?<!\.)\.\.(?!\.)|[,;:]\.|\.,/.test(String(s).replace(/\b(e\.g|i\.e|etc|approx)\./gi, '$1'));
const repeats = (line) => {
  const seen = line.split(/(?<=\.)\s+/).map((x) => x.toLowerCase()).filter((x) => x.includes(' '));
  return new Set(seen).size !== seen.length;
};
/** What the gate below would refuse in a spoken sentence. Asked early, so an accepted line cannot block its own script. */
export const badText = (line) => MISSING.test(line) || brokenMarks(line) || repeats(String(line));
/**
 * The gate before money. Each rule is a defect that a real run of this app produced.
 * It reads only the final text, so it judges agent scripts and hand edits alike.
 */
/** Wording about what is not there: the video model draws it. */
export const ABSENT_IN_SHOT = /\bnot (worn|shown|visible|used|in (this|the) (video|clip|frame))\b/i;

/** A material or the like in the pictures that neither the shop nor the photo gives, or undefined. An item of a pack is named by its look. */
export function inventedIn(job, shown) {
  const said = ownWords(job);
  const facts = [said, ...(job.product.usage?.items ?? []), ...TRANSLATED.filter(([, re]) => re.test(said)).map(([w]) => w)].join(' ').toLowerCase();
  return String(shown).match(INVENTABLE)?.find((w) => !facts.includes(w.toLowerCase().replace(/ies$/, 'y').replace(/s$/, '')));
}
export function lint(job, prompt) {
  const out = conflicts(prompt);
  const lines = String(prompt).split('\n');
  const refs = references(job);
  if (MISSING.test(prompt)) out.push('The script contains a missing value.');
  if (brokenMarks(prompt)) out.push('The script has broken punctuation.');
  if (lines.some(repeats)) out.push('A sentence is repeated.');
  if (!refs.some((r) => r.role === 'product')) out.push('A product photo is required.');
  const used = [...String(prompt).matchAll(/@Image(\d+)/g)].map((m) => Number(m[1]));
  if (used.some((n) => n < 1 || n > refs.length)) out.push('The script names an @Image that is not attached.');
  if (refs.some((_, i) => !used.includes(i + 1))) out.push(`Every attached image must be named: @Image1 to @Image${refs.length}.`);
  if (/reference image/i.test(prompt)) out.push('Call pictures @Image1, @Image2, not "reference image".');
  if (ABSENT_IN_SHOT.test(lines.filter((l) => !isVoice(l)).map(unsaid).join('\n'))) out.push('It names something that is absent; the model would draw it.');
  if (/not an advert/i.test(prompt)) out.push('Remove "not an advert".');
  const film = lines.filter((l) => !isVoice(l)).map(unsaid).join('\n').match(FILM)?.[0];
  if (film) out.push(`Remove "${film}": the look is a plain iPhone video.`);
  let at = 0, broken = false;
  for (const l of lines) {
    const m = l.match(/^([\d.]+)s to ([\d.]+)s:\s*(.*)$/);
    if (!m) continue;
    if (Number(m[1]) !== at || !(Number(m[2]) > at) || /^[\d.]+\s*s?\s*(-|–|to)\s*[\d.]+\s*s\b/.test(m[3])) broken = true;
    at = Number(m[2]);
  }
  if (broken || at !== job.seconds) out.push(`The timed beats must run from 0 to ${job.seconds} s, once each.`);
  if (lines.at(-1) !== END) out.push('The end of the script is missing.');
  const invented = inventedIn(job, lines.filter((l) => /^[\d.]+s to /.test(l)).map(unsaid).join(' '));
  if (invented) out.push(`"${invented}" is not in your description.`);
  const type = TYPES[job.type];
  const written = lines.filter((l) => !isVoice(l)).map(unsaid);
  if (type?.spoken && !spokenIn(prompt)) out.push('Every video has someone speaking, but the script has no words to say.');
  const body = written.join('\n');
  if ([...body.matchAll(/(?<![\d:])(9:16|3:4|1:1|16:9)(?![\d:])/g)].some((m) => m[1] !== clampAspect(job.aspect))) out.push(`The script names another frame shape than ${clampAspect(job.aspect)}.`);
  if ([...body.matchAll(/\b(\d+)[- ]seconds?\s+(?:phone )?(?:clip|video)\b/gi)].some((m) => Number(m[1]) !== job.seconds)) out.push(`The script names another length than ${job.seconds} seconds.`);
  const holding = lines.find((l) => l.startsWith('CAMERA:'))?.match(/\bheld in (?:the|her|his|their) (left|right) hand/i)?.[1].toLowerCase();
  const job2 = holding && lines.find((l) => l.startsWith('HANDS:'))?.match(new RegExp(`${holding === 'left' ? 'Left' : 'Right'} hand: ([^.]*)`))?.[1];
  if (job2 && !/\b(phone|camera)\b/i.test(job2)) out.push(`The ${holding} hand holds the phone, so it cannot also have a second job.`);
  return out;
}

/**
 * What the video model would have to guess. Each part of a real phone video must be written for every type: how fast
 * and in what voice it is said, the face, the body, the room's own sound and the sound of each action.
 */
export function unreal(job, prompt) {
  const type = TYPES[job.type], out = [], lines = String(prompt).split('\n');
  const part = (name) => lines.find((l) => l.startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? '';
  const need = (ok, what) => { if (!ok) out.push(`The script does not say ${what}, so the video model would guess it.`); };
  if (type.spoken) need(/TEMPO:.*Accent:/.test(lines.find(isVoice) ?? ''), 'how fast and with what accent the words are said');
  if (type.who === 'person') need(part('FACE AND EXPRESSION').length >= 75, 'what the face does');
  if (type.who !== 'none') need(part('BEHAVIOUR').length >= 90, `how the ${type.who === 'person' ? 'person moves' : 'hands move'}`);
  need(part('PRODUCT MOVEMENT').length >= 100, 'how the product moves');
  need(/iPhone/.test(part('LOOK')) && part('CAMERA').length >= 60, 'how it is filmed');
  need(/(lived-in room|open air), [^,]+, [^,]+,.*never dead silence/.test(part('AMBIENT')), 'what the room sounds like');
  if (type.spoken) {
    need(/breath in before the first word/.test(part('BREATHS')), 'where the speaker breathes');
    need(part('FEELING').length >= 80, 'what the voice feels as it goes');
    need(/\bloud\b/.test(part('LOUDNESS')) && /\bsoft\b/.test(part('LOUDNESS')), 'where the voice gets loud and soft');
  }
  const shots = lines.filter((l) => /^[\d.]+s to [\d.]+s: SHOT \d/.test(l)).length;
  need(part('SFX').length >= 60 && (shots < 2 || (part('SFX').match(/Shot \d:/g) ?? []).length >= shots), 'the sound of each action');
  return out;
}

/** What the user approved. Any change to it needs a new approval, and so does each new take: an approval pays once. */
export const approvalKey = ({ prompt, refs, seconds, aspect, take = 0 }) =>
  createHash('sha256').update(JSON.stringify([VIDEO_MODEL, RESOLUTION, clampAspect(aspect), seconds, prompt, refs.map((r) => r.file), ...(take ? [take] : [])])).digest('hex').slice(0, 20);

// ---------- sheet prompts ----------
// An image model draws what is named, so "no jewellery" puts jewellery in the picture.
const ABSENT = /\b(no|without)\s+(?:(?:visible|other|any|more|extra)\s+)*(jewell?ery|products?|people|person|accessor\w*|logos?|piercings?|watch(es)?|rings?|earrings?|necklaces?)\b|\bnobody\b|\bno one\b/i;
const BANNED = /\b(cinematic|stunning|beautiful|8k|studio light\w*|child|children|kids?|teen\w*)\b/i;
const BANNED_ALL = new RegExp(`${BANNED.source}\\s*`, 'gi');
/** The shop's words about a person: praise words are cut out, the rest of the clause is what they asked for. */
export const softNote = (note) => String(note ?? '').split(/(?<=[.;,])(?!\d)/).filter((c) => !ABSENT.test(c)).join('').replace(BANNED_ALL, '').replace(/\s+/g, ' ').replace(/[\s.,;:]+$/, '').trim();
const NOT_A_THING = /^(unisex|mini|small|large|handmade|hand|with|from|and|the|for|925|silver|gold|leather|cotton|wood(en)?|glass|ceramic|natural|amazigh|berber)$/;
// Words of the room, colours and materials: a "table lamp" must not delete every table from the place.
const ROOM_WORD = /^(kitchen|bathroom|bedroom|living|room|home|house|garden|wall|table|light|window|door|floor|shelf|chair|desk|sofa|bed|black|white|blue|red|green|brown|pink|beige|grey|gray|yellow|orange|purple|metal|steel|iron|brass|copper|clay|stone|marble|linen|wool|cuisine|salon|mur|noir|blanc|bleu|rouge|vert|des|avec|pour|bois)$/;
/** The nouns that would put the product itself into a sheet, which must show only who and where. */
export function productWords(name) {
  const things = [...new Set(String(name ?? '').toLowerCase().match(/\p{L}{3,}/gu) ?? [])].filter((w) => !NOT_A_THING.test(w));
  const own = things.filter((w) => !ROOM_WORD.test(w));
  return own.length ? own : things.slice(-1); // "coffee table" keeps a word; a plain "table" is still a table
}
const names = (words) => (words.length ? new RegExp(`(?<!\\p{L})(${words.join('|')})s?(?!\\p{L})`, 'iu') : /(?!)/);

// The place sheet once drew a person in other clothes than the character's.
const PEOPLE = /(?<![\p{L}-])(person|people|woman|women|man(?!-made)|men|she|he|seated|chest(?!\s+(?:of drawers|height|level))|shoulders(?!\s+height)|hands?(?!-|\s+(?:towel|woven|painted|made|carved|basin|soap|cream))|girls?|boys?|someone|somebody|lady|model(?!\s+of))(?!\p{L})/iu;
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
/** The layout goes to the writer as the room: sentences about people or the camera are not the room. */
export function roomOnly(layout, max = 1500) {
  const kept = String(layout ?? '').split(/(?<=\.)\s+/).filter((s) => !PEOPLE.test(s) && !/\b(camera|wearing)\b/i.test(s)).join(' ').trim();
  const cut = fit(kept, max);
  return cut ? sentence(cut, max) : '';
}
export const cleanSheet = (prompt, words = [], max = 1500, placeOnly = false) => String(prompt ?? '').split(/(?<=\.)\s+/)
  .map((s) => s.replace(/\.$/, '').split(/[,;:](?!\d)\s*/).filter((c) => !ABSENT.test(c) && !BANNED.test(c) && !names(words).test(c) && !(placeOnly && PEOPLE.test(c))).join(', '))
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
const RISKY = /\b(cures?|heals?|treats?(?=\s+(?:(?:your|the|all|dry|oily|damaged|severe|mild)\s+)*(?:acne|eczema|psoriasis|pain|disease|wrinkles|skin|hair|dandruff|arthritis|diabetes|infections?|anxiety|insomnia|scars?|migraines?|headaches?)\b)|guaranteed?|clinically|doctor[- ]approved|lose weight|anti[- ]?ageing|anti[- ]?aging|best in the world|miracle)\b|(?<![\d.,])100\s?(?:[%٪]|percent\b)(\s*[\p{L}]+)?|\bremoves? (?:wrinkles|acne)\b|يعالج|يشفي|مضمون|(?<!\p{L})[وف]?ك?[يتن](?:عالج|داوي|شفي|بري)(?:ك|و|ها|هم|ه|يك)?(?!\p{L})|(?<!\p{L})(?:guérit|guérissent|soigne|soignent|garanti(?:e|s|es)?)(?!\p{L})/giu;
const squash = (s) => String(s ?? '').toLowerCase().replace(/\s*[%٪]\s*/g, '% ').replace(/\s+/g, ' ');
/** Doubled letters and vowel marks are written for the voice; the rules read the word without them. */
const unmarked = (s) => String(s ?? '').replace(MARKS, '');
/** `own` is the shop's text: "100% Creatine" may be said when the shop's product is called that. */
export function riskyWords(text, own = '', care = false) {
  const known = squash(own);
  for (const [found] of unmarked(text).matchAll(RISKY)) {
    // A care product may be called what the shop calls it. Cures and guarantees stay refused.
    if (care && /^anti/i.test(found) && known.includes(squash(found).trim())) continue;
    if (!/^100/.test(found)) return found;
    const said = squash(found).trim();
    if (!/\p{L}/u.test(said) || !known.includes(said)) return found.trim();
  }
  return null;
}
// "The daily dose has changed" and "I'm tired of..." were both written for a product whose shop said neither.
const NEWS = /\b(?:dose|dosage|price|formula|recipe)s?\b[^.?!]{0,20}\b(?:changed|dropped|improved|reduced|lowered|gone (?:up|down)|(?:is|are) (?:new|lower|cheaper))\b|\b(?:new|improved|updated|changed) (?:\w+ )?(?:formula|dose|dosage|price|recipe)\b|\bjust (?:launched|landed|came out)\b|(?<!\p{L})(?:dose|prix|formule|recette)(?!\p{L})[^.?!]{0,20}(?:changé|baissé|amélioré)|(?<!\p{L})(?:nouve(?:lle|au|l)|ancien(?:ne)?) (?:formule|dose|recette|prix)|(?:الجرعة|الدوزاج|الدوز|الثمن|التركيبة|الفورمولا)[^.؟?!]{0,20}(?<!\p{L})(?:تبدل|تبدلات|تبدلو|تغير|تغيرات|نقص|نقصات|طاح|جديد|جديدة)(?!\p{L})/iu;
const PAST = /\bI(?:['’]m| am| was|['’]ve been)\s+(?:(?:so|really|just)\s+)?(?:tired|sick|fed up)\b|\bI(?:['’]ve| have)?\s+(?:(?:finally|already|never)\s+)?(?:tried|used to|switched|bought|ordered|struggled|suffered)\b|\bI(?:['’]ve| have) (?:been|used)\b|(?<!\p{L})j['’](?:ai (?:déjà |enfin )?(?:essayé|testé|acheté|utilisé|commandé)|en ai (?:marre|assez))(?!\p{L})|(?<!(?:واش|عمرك)\s+)(?<!\p{L})و?(?:جربت|جربتها|عييت|شريت|شريتها)(?!\p{L})/iu;
/** What a spoken line made up about the product's news or the speaker's life, or null. `own` is the shop's text. */
export function madeUp(line, own = '') {
  line = unmarked(line);
  if (PAST.test(line)) return 'A line gives the speaker a personal history. Speak to the viewer or about the product.';
  if (NEWS.test(line) && !NEWS.test(own)) return 'A line announces a change or news the shop did not write. Say what the product is or does.';
  return null;
}
/** Health, skin, hair, body and wellbeing products talk about their benefits: the ones the shop states. */
export const isCare = (job) => job.product?.care === true || job.type === 'beauty_apply';
/** The sentence the person says, as the finished prompt carries it: shot by shot. Older scripts hold it in one line. */
export const spokenIn = (prompt) => unvoiced(/exactly these words and nothing else: "([^"]*)"/.exec(prompt)?.[1]
  ?? String(prompt ?? '').split('\n').flatMap((l) => (/^[\d.]+s to /.test(l) ? [...l.matchAll(/ Says: "([^"]*)"/g)].map((m) => m[1]) : [])).join(' '));
// A number beside a currency is a price. A corrected price must not be spoken or posted from the old description.
const digitsOf = (s) => String(s ?? '').replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660).replace(/(\d)[\s,](?=\d{3}(?!\d))/g, '$1');
const CURRENCY = '(?:(?:dhs?|mad|dirhams?|euros?|usd)(?!\\p{L})|درهم|دراهم|€|\\$)';
const PRICED = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*${CURRENCY}|${CURRENCY}\\s*(\\d+(?:[.,]\\d+)?)`, 'giu');
const numbers = (s) => digitsOf(s).match(/\d+(?:[.,]\d+)?/g) ?? [];
const prices = (s) => [...digitsOf(s).matchAll(PRICED)].map((m) => m[1] ?? m[2]);
/** Why these words give a price that is no longer the price, or null. */
export function stalePrice(words, job) {
  if (!numbers(job.product.price).length) return null;
  const allowed = new Set(numbers([job.product.price, job.product.fact, job.product.size, job.direction].join(' ')));
  const old = new Set(prices(job.product.description).filter((n) => !allowed.has(n)));
  const bad = prices(words).find((n) => !allowed.has(n)) ?? numbers(words).find((n) => old.has(n));
  return bad ? `${bad} is not the price now (${job.product.price}).` : null;
}
/** The shop's words about its own product. */
export const ownWords = (job) => `${job.product.name ?? ''}. ${job.product.description ?? ''}${job.confirmed ? ` ${job.product.fact}` : ''}`;
