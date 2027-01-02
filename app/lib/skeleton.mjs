// The skeleton of a video. It fixes what each shot is for, how near the phone is and how much one shot can hold; it never
// says what is done with the product. That is written fresh for each product, from its usage card (usage.mjs).
// Nothing here is a finished shot to copy: a bank of ready-made shots once filmed a hair oil on the back of a hand.
import { TYPES, SEEN } from './types.mjs';
import { shapeOf, rolesFor } from './story.mjs';
import { usageOf, usageCard, onBody, thing, AREAS } from './usage.mjs';

/** What each shot has to do, whatever the product is. */
export const JOBS = {
  hook: 'Something is already happening and the product is in the picture from the first frame. It makes the viewer ask the question of the main idea.',
  setup: 'The moment in the buyer\'s day that the idea is about, seen in the picture.',
  turn: 'The product comes in and changes what happens next.',
  proof: 'The fact is understood with the sound off. Where the product is used on something, this is the shot where it is really used.',
  payoff: 'The ending that answers shot 1: a reaction, a choice or what happens next.',
};
const FIXED = [
  'One shot holds one small action of one hand, begun and finished in its seconds.',
  'The product keeps its shape, colours and front. Each shot is plainly nearer or further than the one before it.',
];

/** The skeleton as the planner of the shots reads it. `views` are the usual distances of this way of filming. */
export function skeleton(job, count, views, written = []) {
  const type = TYPES[job.type], u = usageOf(job), roles = rolesFor(job.seconds, written, count), used = !['none', 'worn'].includes(u.area) && type.who !== 'none';
  return [
    usageCard(job),
    `THE SKELETON. Fixed, never changed:\n${FIXED.map((f) => `- ${f}`).join('\n')}`,
    roles.slice(0, count).map((role, i) => `- Shot ${i + 1}, ${role}: ${JOBS[role]}${count === 2 && i ? ' With two shots this is the proof as well.' : ''} Usual distance: ${views[i]}`).join('\n'),
    'Blank, filled by you, new for this product and this idea: the action, the distance, what fills the picture, its small sound and the mood.',
    used ? `At least one shot shows the product in real use, ${AREAS[u.area][0].toLowerCase()}${AREAS[u.area].slice(1)}: holding it beside the face in every shot is not enough.${onBody(u.area) ? ' Show the act, never a result of it.' : ''}` : '',
    `The format: ${type.stays} ${SEEN[type.who]}`,
  ].filter(Boolean).join('\n\n');
}
export const goalOf = (seconds) => shapeOf(seconds).goal;

// ---------- when no planner answers ----------
// One plain, safe filling per format, so that a silent model never stops a video. {P} is the product, {U} its real use
// from the card. [what is done, its sound] for the hook, the close look, the talk, the product in its place and the end.
const P = '{P}', U = '{U}';
const held = {
  hooks: [
    [`Already talking, the right hand lifts ${P} from below to shoulder height, front to the viewer.`, 'sleeve moving, fingers closing on the product'],
    [`The right hand is already on ${P} on the surface beside the person and lifts it to chest height in one quick movement.`, 'the product leaving the surface'],
    [`${P} fills the lower half of the picture, front to the viewer, and the right hand lowers it 15 cm to the shoulder.`, 'fingers on the pack, sleeve moving'],
  ],
  look: [`The right hand holds ${P} by its sides and turns it by a few degrees until its front faces the viewer.`, 'fingers turning on the product'],
  talk: [`The person looks at ${P} for a moment, then straight back to the viewer, talking on.`, 'sleeve moving'],
  place: [`${P} stands in its usual place, front to the viewer, and the right hand rests on its side for a moment.`, 'fingers touching the product'],
  end: [`The right hand brings ${P} 10 cm nearer to the viewer on the key word, then one small nod on the last word.`, 'a soft tap of the fingers'],
};
const PLAIN = {
  talking_creator: held, beauty_apply: held, food_taste: held,
  clothing_tryon: {
    hooks: [['The person stands facing the viewer in the garment, already talking, and smooths the front once with the right palm.', 'a palm on fabric'], ['The person stands facing the viewer in the garment, already talking, and turns the hips once so that the fabric swings.', 'fabric moving']],
    look: ['Two fingers of the right hand pinch the fabric at the sleeve, lift it 3 cm and let it fall back with its real weight.', 'fabric falling'],
    talk: ['The person shifts the weight to the other leg and the garment swings and settles.', 'fabric moving'],
    place: ['The right palm slides once, slowly, down the front of the garment for 10 cm and rests.', 'a palm sliding on fabric'],
    end: ['Facing the viewer, the right hand rests on the hip and the person gives one small nod on the last word.', 'fabric moving'],
  },
  bags_shoes: {
    hooks: [[`The person stands with ${P} worn or carried the normal way, already talking, and takes one relaxed step to the side so that it moves.`, 'the material moving'], [`The person wears or carries ${P} the normal way, already talking, and points at it once with the right hand.`, 'sleeve moving']],
    look: [`${P} in its normal place; two fingers of the right hand follow its edge for 5 cm and rest.`, 'fingers on the material'],
    talk: [`The person shifts the weight to the other leg and ${P} follows with its real weight.`, 'clothes moving'],
    place: [`${P} comes to rest after a small movement and stays in clear view.`, 'the material creaking softly'],
    end: [`The right hand comes to rest and the person gives one small nod on the last word, ${P} in clear view.`, 'fabric settling'],
  },
  jewelry: {
    hooks: [[`${P} is already worn the normal way, in full view, while the person talks.`, 'cloth moving'], [`${P} is already worn and one finger of the right hand points to it from 5 cm away while the person talks.`, 'sleeve moving']],
    look: [`${P} rests in its place on the skin and moves a few millimetres with the body, in full view.`, 'a tiny metallic touch'],
    talk: [`The person talks on and ${P} moves a few millimetres with the breath.`, 'cloth moving'],
    place: [`${P} rests in its usual place on the skin, its edge seen from the side.`, 'a tiny metallic touch'],
    end: [`The part of the body that wears ${P} comes to rest, the piece in full view.`, 'cloth moving'],
  },
  hands_only: {
    hooks: [[`The right hand brings ${P} in from the right edge and stops it in the middle, front to the viewer.`, 'the product touching wood'], [`${P} stands in the middle of the table and the right hand slides it 10 cm nearer to the viewer.`, 'the product sliding on wood']],
    look: [`The right hand holds ${P} by its sides and turns it by a few degrees until its front faces the viewer.`, 'fingers turning on the material'],
    talk: [`The right hand holds ${P} by its sides, tips it a few degrees and brings it back.`, 'fingers on the material'],
    place: [`${P} stands in its usual place, front to the viewer, and one fingertip of the right hand rests beside it.`, 'a fingertip touching the table'],
    end: [`The right hand sets ${P} down in the middle and lifts away 10 cm.`, 'the product set down on wood'],
  },
  unboxing: {
    hooks: [['The closed package stands in the middle and the right hand opens its top in one movement.', 'cardboard opening'], ['The closed package lies in the middle and the right hand pats it once.', 'a pat on the package']],
    look: [`${P} lies in its open package and the right hand moves the wrapping aside once.`, 'tissue paper'],
    talk: [`${P} stands beside its open package, front to the viewer, and the right hand rests next to it.`, 'the product set down'],
    place: [`The right hand holds ${P} by its sides, tips it a few degrees and brings it back.`, 'fingers on the material'],
    end: [`The right hand holds ${P} above the open package, front to the viewer.`, 'the product leaving the paper'],
  },
  home_demo: {
    hooks: [[`The small everyday annoyance lies in the middle of the picture as it is in real life, and the right hand brings ${P} in from the right edge.`, 'things shifting on the counter'], [`${P} stands in its place and the right hand pats its side once.`, 'a pat on the product']],
    look: [`One fingertip of the right hand points at the part of ${P} that does the work and stays.`, 'sleeve moving'],
    talk: [`${P} stands where it was just used, front to the viewer, and the right hand rests beside it.`, 'a hand resting on the counter'],
    place: [`The right hand holds ${P} by its sides, tips it a few degrees and brings it back.`, 'fingers on the material'],
    end: [`${P} stands in the middle, front to the viewer, and the right hand lifts away 10 cm.`, 'the product set down'],
  },
  asmr_hero: {
    hooks: [[`${P} stands in the middle, front to the viewer, and a corner of cloth beside it settles.`, 'cloth settling'], [`${P} stands in the middle, front to the viewer, and one drop of water lands on the surface 5 cm beside it.`, 'a drop landing']],
    look: [`The surface and the front of ${P} fill the picture, quite still.`, 'one small tap'],
    talk: [`${P} stands in its place, front to the viewer, among two or three ordinary things.`, 'a soft creak of wood'],
    place: [`The upper edge of ${P} and the surface behind it, quite still.`, 'one soft tap'],
    end: [`${P} stands where it is used, with two or three ordinary things around it.`, 'cloth settling'],
  },
};
/** The plain filling for this product: [action, sound] for each shot. `way` is how often the shop asked for another one. */
export function plain(job, count, way = 0, act = '') {
  const set = PLAIN[job.type], who = TYPES[job.type].who;
  const use = act && who !== 'none' && job.type !== 'unboxing' ? [`The right hand ${U}, once and completely.`, 'the product being used'] : null;
  const look = use ?? set.look, hook = set.hooks[way % set.hooks.length];
  // Two shots: the second answers the first. Where there is a real use it is that use, else the format's own ending.
  const answer = use ?? (who === 'person' && job.type !== 'jewelry' || job.type === 'unboxing' ? set.end : set.look);
  const list = count === 5 ? [hook, look, set.talk, set.place, set.end] : count === 3 ? [hook, look, set.end] : count === 2 ? [hook, answer] : [hook];
  return list.map(([action, sfx]) => [action.replaceAll(P, thing(job)).replaceAll(U, act).replace(/^./, (c) => c.toUpperCase()), sfx]);
}

// ---------- what makes shots weak, seen by code ----------
const apart = (w) => new Set(String(w).toLowerCase().match(/[a-z]{3,}|\d+/g) ?? []);
/** Two framings that say the same thing in nearly the same words: their cut is not seen. */
export function sameFraming(a, b) {
  const x = apart(a), y = apart(b), both = [...x].filter((w) => y.has(w)).length;
  return x.size > 0 && y.size > 0 && both / (x.size + y.size - both) > 0.7;
}
const ACTS = /\b(lifts?|raises?|brings?|holds?|twists?|opens?|unscrews?|pours?|sips?|drinks?|bites?|sprays?|taps?|turns?|sets|puts?|places?|nods?|presses|rubs?|spreads?|points?|picks?|takes?|slides?|shakes?|massages?|parts|smells?|zips?|squeezes?|dips?|wipes?|folds?|throws?|counts?)\b/gi;
/** How many different things one shot asks for. */
export const actsIn = (action) => new Set((String(action ?? '').toLowerCase().match(ACTS) ?? []).map((w) => w.replace(/(es|s)$/, ''))).size;
// A close view of the hair, the neck or a wrist has no face in it either.
const PART = '(?:hands?|fingers?|fingertips?|scalp|parting|roots?|hair|strands?|neck|wrists?|forearms?|nails?|product|bottle|pack|jar|tube)';
const FILLED = new RegExp(`\\b${PART}\\b[^.;]{0,60}\\bfills?\\b[^.;]{0,25}\\b(?:picture|frame)\\b|\\b(?:close|tight|macro)\\b[^.;]{0,30}\\b${PART}\\b`, 'i');
/** A close shot of the product or the hands: no face is in it, so none is directed. */
export const faceless = (framing) => FILLED.test(framing ?? '') && !/\b(face|head|selfie|chest|mouth|eyes|cheek|chin|lips|forehead|shoulders?|person)\b/i.test(framing) || /\bonly the (product|fingers?|hands?|item|bottle|pack|box|jar|tube)\b|\b(close|tight|macro)\b[^.,;]{0,30}\b(product|fingers?|hands?|bottle|pack|box|jar|tube|label)\b/i.test(framing ?? '') && !/\b(face|selfie|chest|mouth|eyes|cheek|chin|lips|shoulders?)\b/i.test(framing);
/** Words on the picture. A phone or a machine has a screen of its own, so "screen" alone is allowed. */
export const ON_SCREEN = /\b(on[- ]screen (text|words?|caption|title|label|message|line)|(text|words?|title|name|price)\b[^.;]{0,20}\bon[- ]screen|captions?|subtitles?|overlays?|end[- ]?cards?|stickers?|(text|words) (appears?|reads?|pops? up))\b/i;

// ---------- a number that is said is the number that is seen ----------
const NUMBERS = [['one', 'une?', 'a single'], ['two', 'deux'], ['three', 'trois']];
const numberOf = (w) => Number(w) || NUMBERS.findIndex((set) => new RegExp(`^(?:${set.join('|')})$`, 'i').test(w)) + 1;
const NUM = `(\\d+|${NUMBERS.flat().join('|')})`, TIMES = ['once', 'twice', 'three times'], WORD = ['one', 'two', 'three'];
// [as it is said, as a shot names it, as a shot does it]
const COUNTED = [
  ['(?:sprays?|spritz(?:es)?|pschitts?)', 'spray|spritz', 'spray(?:s|ing)?|spritz(?:es|ing)?'],
  ['(?:drops?|gouttes?)', 'drop|droplet', ''],
  ['(?:pumps?|pressions?)', 'pump', 'pumps?|pumping'],
  ['(?:taps?)', 'tap', 'taps?|tapping'],
];
// A spray bottle and a pump head are things, not actions.
const PART_OF = '(?!\\s+(?:bottle|can|cap|head|nozzle|top|dispenser)\\b)';
const ARABIC_COUNT = [[/بخ(?:ة|ات|تين)|بخّ/, 0], [/قطر(?:ة|ات|تين)|نقط(?:ة|تين)?/, 1]];
/** How often the words say the thing is done, or 0 when they do not say, or give a range. */
function saidCount(line, kind) {
  const words = String(line ?? ''), m = new RegExp(`${NUM}(?:\\s*(-|–|or|to|ou|à)\\s*${NUM})?\\s+(?:\\p{L}+\\s+)?${COUNTED[kind][0]}(?!\\p{L})`, 'iu').exec(words);
  if (m) return m[2] ? 0 : numberOf(m[1]);
  const arabic = ARABIC_COUNT.find(([re, k]) => k === kind && re.test(words));
  return arabic && /(?:بخ|قطر|نقط)تين|جوج|زوج/.test(words) ? 2 : 0;
}
/** The shots with the number the words give: "two sprays" is not filmed as one. Other shots are left as they are. */
export function agree(line, shots) {
  const out = shots.map((s) => ({ ...s }));
  COUNTED.forEach(([, noun, verb], kind) => {
    const n = saidCount(line, kind);
    if (!n || n > 3) return;
    const named = new RegExp(`\\b${NUM}((?:\\s+[a-z]+)?\\s+)(${noun})(e?s)?\\b${PART_OF}`, 'i');
    const done = verb ? new RegExp(`\\b((?:${verb})\\b${PART_OF}[^.;]*?)\\b(once|twice|(?:two|three|\\d) times)\\b`, 'i') : null;
    const seen = out.map(({ action }) => {
      const a = named.exec(action ?? ''), b = done?.exec(action ?? '');
      return a ? numberOf(a[1]) : b ? { once: 1, twice: 2 }[b[2].toLowerCase()] ?? numberOf(b[2].split(' ')[0]) : 0;
    });
    const total = seen.reduce((a, b) => a + b, 0), at = seen.findIndex(Boolean);
    if (!total || total === n || seen.includes(n)) return;
    const s = out[at];
    s.action = named.test(s.action) ? s.action.replace(named, (_, num, gap, what) => `${/^\p{Lu}/u.test(num) ? WORD[n - 1].replace(/^./, (c) => c.toUpperCase()) : WORD[n - 1]}${gap}${what}${n > 1 ? 's' : ''}`) : s.action.replace(done, (_, before) => `${before}${TIMES[n - 1]}`);
  });
  return out;
}

/** What makes a plan weaker without being wrong: told to its planner once more, never a reason to hold it back. */
export function shotNotes(shots) {
  const out = [];
  shots.forEach((s, i) => {
    if (i && s.framing && sameFraming(s.framing, shots[i - 1].framing)) out.push(`Shot ${i + 1} is framed like shot ${i}: choose a plainly nearer or further distance, or the cut is not seen.`);
    const n = actsIn(s.action);
    if (n > 3) out.push(`Shot ${i + 1} asks for ${n} actions in a few seconds: keep the one that matters and leave the others out.`);
  });
  return out;
}
