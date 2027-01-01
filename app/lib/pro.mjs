// The Pro brief: a strategist, then a script writer, a shot planner and a caster side by side, then a director who
// makes them agree. The method is the Direction Room: a purpose, an insight, an idea with a turn, a hook and beats.
// Code here only orders the workers and cleans what they say; nothing in this file can spend money.
import { shotCount, riskyWords, ownWords, isCare, spokenLimit, wordCount, FILM, ABSENT_IN_SHOT } from './core.mjs';
import { CHOICES, cleanChoices, refuseNote, showsChild } from './persona.mjs';
import { PLACES } from './places.mjs';
import { TONES, presetsFor } from './presets.mjs';
import { TYPES } from './types.mjs';
import { text } from './input.mjs';
import { runDag } from './orchestrator.mjs';
import { shapeOf, rolesFor, goalProblems } from './story.mjs';

const BEAT = { job: 160, says: 300, reply: 120, feel: 120, why: 240, face: 160, framing: 240, action: 240, sfx: 100, because: 200, therefore: 200, silent: 200 };
const CAST = ['sex', 'age', 'head', 'outfit'];
const fields = (from, limits) => Object.fromEntries(Object.entries(limits).map(([k, max]) => [k, text(from?.[k], max)]));

const yes = (v) => v === true || v === 'yes';
const VOICES = ['none', 'off', 'seen'];

/** The second person, held to what this length and this kind of video can carry. */
function companionOf(c, job) {
  const type = TYPES[job.type];
  let voice = type.spoken && VOICES.includes(c?.voice) ? c.voice : 'none';
  if (voice === 'seen' && (shapeOf(job.seconds).seen < 2 || type.who !== 'person')) voice = 'off';
  if (voice === 'none') return { voice, who: '', person_note: '' };
  return { voice, ...cleanChoices(c), ...fields(c, { who: 80, person_note: 240 }) };
}

/** A brief with only the known fields, each cut to size, and exactly one beat per shot. */
export function cleanBrief(input, job) {
  const b = input && typeof input === 'object' ? input : {}, n = shotCount(job.seconds);
  const companion = companionOf(b.cast?.companion, job), shape = shapeOf(job.seconds);
  const second_place = shape.places > 1 ? text(b.cast?.second_place, 200) : '';
  const roles = rolesFor(job.seconds, Array.from({ length: n }, (_, i) => b.beats?.[i]?.role));
  const place = typeof b.cast?.place === 'string' && (Object.hasOwn(PLACES, b.cast.place) || b.cast.place === 'other') ? b.cast.place : '';
  return {
    purpose: fields(b.purpose, { who: 200, fact: 300, action: 200 }),
    ...fields(b, { insight: 300, idea: 300, stakes: 240, swap: 240, takeaway: 200, proof_beat: 200, ambient: 160 }),
    hook: fields(b.hook, { picture: 240, question: 200, answer: 240 }),
    tone: Object.hasOwn(TONES, b.tone) ? b.tone : 'excited',
    beats: Array.from({ length: n }, (_, i) => {
      const beat = b.beats?.[i], out = fields(beat, BEAT);
      if (companion.voice === 'none') out.reply = '';
      return { ...out, role: roles[i], other: companion.voice === 'seen' && yes(beat?.other), second: Boolean(second_place) && yes(beat?.second) };
    }),
    cast: { ...cleanChoices(b.cast), ...fields(b.cast, { person_note: 240, place_note: 200, why: 240 }), place, companion, second_place },
    unresolved: (Array.isArray(b.unresolved) ? b.unresolved : []).slice(0, 4).map((x) => text(x, 160)).filter(Boolean),
  };
}

const OPTION = { title: 60, who: 200, idea: 300, hook: 240, why: 240 };

/** What code alone can refuse in an angle, before a brief is built on it. */
export function angleProblem(job, angle) {
  for (const words of [angle.who, angle.idea, angle.hook]) {
    const risky = riskyWords(words, ownWords(job), isCare(job));
    if (risky) return `"${risky}" is a promise you need proof for.`;
    if (refuseNote(words) || showsChild(words)) return refuseNote(words) || 'Only adults may be in the video.';
  }
  return '';
}

/** Six angles to choose from. Refused ones are asked for once more. */
export async function writeAngles({ agents, job, images, avoid = [] }) {
  const kept = [], problems = [];
  for (let attempt = 0; attempt < 2 && kept.length < 6; attempt++) {
    const got = await agents.pro({ step: 'angles', job, n: shotCount(job.seconds), images, problems, avoid: [...avoid, ...kept.map((a) => a.idea)] })
      .catch((e) => { if (kept.length) return null; throw e; });
    for (const option of Array.isArray(got?.options) ? got.options : []) {
      const angle = fields(option, OPTION);
      const problem = angleProblem(job, angle);
      if (problem) problems.push(problem);
      else if (angle.idea && kept.length < 6 && !kept.some((a) => a.idea === angle.idea)) kept.push({ ...angle, title: angle.title || angle.idea.slice(0, 40) });
    }
  }
  if (!kept.length) throw new Error(problems[0] ?? 'No angle came back.');
  return kept;
}

export const lineOf = (brief) => brief.beats.map((b) => b.says).filter(Boolean).join(' ');
/** Everything heard, both voices, in the order it is said: in a shot the second voice speaks first. */
export const heardIn = (brief) => brief.beats.flatMap((b) => [b.reply, b.says]).filter(Boolean).join(' ');

// Words on the picture. A phone or a machine has a screen of its own, so "screen" alone is allowed.
const ON_SCREEN = /\b(on[- ]screen (text|words?|caption|title|label|message|line)|captions?|subtitles?|overlays?|end[- ]?cards?|stickers?|(text|words) (appears?|reads?|pops? up))\b/i;

// A type without a face, or without anyone, is not left for its shots to break.
const OUTSIDE = {
  hands: [/\b((her|his|their) (face|mouth|cheek|eyes|lips|head)|smil(es?|ing)|nods?|(woman|man|person)(?!['’]s\s+(\w+\s+)?(hands?|fingers?|fingertips?|thumbs?)))\b/i, 'This format shows hands only: no face and no person in the picture.'],
  none: [/\b(hands?(?!-)|fingers?|fingertips?|thumbs?|palms?|woman|man|person|she|he|her|his)\b/i, 'This format shows no people and no hands: only the product and what happens around it.'],
};

/** What code alone can refuse in a brief. The spoken line is judged separately, by the same check as every line. */
export function briefProblems(job, brief) {
  const out = [];
  const { companion, second_place } = brief.cast;
  const directions = [brief.ambient, companion.who, companion.person_note, second_place, ...brief.beats.flatMap((b) => [b.feel, b.face, b.framing, b.action, b.sfx])];
  for (const words of directions) {
    const risky = riskyWords(words, ownWords(job), isCare(job));
    if (risky) out.push(`"${risky}" is a promise you need proof for, also in a direction.`);
  }
  const every = [...directions, brief.idea, brief.cast.person_note, brief.cast.place_note, ...brief.beats.flatMap((b) => [b.says, b.reply])];
  for (const words of every) if (refuseNote(words)) out.push(refuseNote(words));
  if (brief.beats.some((b) => [b.framing, b.action].some((w) => ON_SCREEN.test(w)))) out.push('The video has no captions or text on screen: show it with the product or a gesture.');
  // The finished script is refused for these, after the pictures are paid: they are refused here, where the director can still fix them.
  for (const words of directions) {
    const film = String(words ?? '').match(FILM)?.[0];
    if (film) out.push(`Remove "${film}": the look is a plain phone video.`);
    if (ABSENT_IN_SHOT.test(words ?? '')) out.push('Say what is in the picture, not what is missing from it.');
  }
  const [outside, why] = OUTSIDE[TYPES[job.type].who] ?? [];
  if (outside && brief.beats.some((b) => [b.framing, b.action].some((w) => outside.test(w)))) out.push(why);
  if ([brief.cast.person_note, companion.age, ...directions].some((w) => showsChild(w))) out.push('Only adults may be in the video.');
  if (TYPES[job.type].spoken) {
    if (brief.beats.some((b) => !b.says && !b.reply)) out.push('Every shot needs words.');
    const n = wordCount(heardIn(brief)), most = spokenLimit(job.seconds);
    if (n > most) out.push(`The words are too long for ${job.seconds} seconds: ${n}, and ${most} is the most.`);
  }
  return [...new Set([...out, ...goalProblems(brief)])];
}

/** A viewer who sees the shots with the sound off, then a reviewer who knows the goal. Advice, never a block. */
async function review(ask, brief) {
  try {
    const seen = await ask('viewer', brief.beats.map(({ framing, action, face, other, second }) => ({ framing, action, face, other_person_in_picture: other, second_place: second })));
    const got = await ask('review', { viewer: seen, brief });
    const notes = (Array.isArray(got?.notes) ? got.notes : []).slice(0, 4).map((x) => text(x, 240)).filter(Boolean);
    return { silent: text(seen?.understood, 300), reaches: got?.reaches_goal !== false, notes };
  } catch (e) { console.error('pro review', e.message); return null; }
}

/**
 * Runs the workers and returns the brief. `check` judges a brief and returns its problems. The director gets one
 * retry, for what code refused and for what the reviewer found missing.
 */
export async function writeBrief({ agents, job, images, lessons = [], check }) {
  const n = shotCount(job.seconds), got = {};
  const ask = (step, data, problems) => agents.pro({ step, job, n, images, data, lessons, problems });
  const so_far = () => ({ ...got.strategy, cast: got.cast ?? {} });
  await runDag({
    pro_strategy: async () => { got.strategy = await ask('strategy'); },
    // Without a cast the usual choice of person and place still works. The writers need to know who is there.
    pro_cast: async () => { got.cast = await ask('cast', got.strategy).catch(() => null); },
    pro_script: async () => { got.script = await ask('script', so_far()); },
    pro_shots: async () => { got.shots = await ask('shots', so_far()); },
    pro_director: async () => {},
  });
  const { strategy, script, shots, cast } = got;
  const person = (c) => c && { voice: c.companion_voice, who: c.companion_who, sex: c.companion_sex, age: c.companion_age, head: c.companion_head, outfit: c.companion_outfit, person_note: c.companion_note };
  const draft = {
    ...strategy, tone: script.tone, ambient: shots.ambient,
    cast: cast ? { ...cast, companion: cast.companion ?? person(cast), second_place: cast.second_place ?? cast.second_place_note } : {},
    beats: Array.from({ length: n }, (_, i) => ({ ...shots.beats?.[i], ...script.beats?.[i], job: strategy.beats?.[i]?.job, role: strategy.beats?.[i]?.role })),
  };
  let brief = cleanBrief(draft, job), problems = [], found = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    // The third pass is only for what is still refused: advice is not asked for again.
    if (attempt === 2 && !problems.length) break;
    try {
      const fixed = await ask('director', brief, [...problems, ...(attempt < 2 ? found?.notes ?? [] : [])]);
      // The director settles clashes in the beats; what it leaves empty stays as the writers had it.
      brief = cleanBrief({ ...brief, beats: brief.beats.map((b, i) => ({ ...b, ...Object.fromEntries(Object.entries(fixed.beats?.[i] ?? {}).filter(([, v]) => v)) })) }, job);
    } catch (e) { console.error('pro director', e.message); }
    problems = await check(brief);
    found = await review(ask, brief);
    if (!problems.length && (!found || (found.reaches && !found.notes.length))) break;
  }
  return { brief, problems, review: found, photoShowsProduct: strategy.photo_shows_product !== false };
}

/** An approved brief becomes the direction, the shots and the per-shot cues the rest of the studio already reads. */
export function applyBrief(job, brief, spokenAs) {
  const pattern = presetsFor(job)[0].id, cast = brief.cast;
  // What the professional chose on the form wins over the caster.
  job.choices = { ...Object.fromEntries(CAST.filter((k) => cast[k]).map((k) => [k, cast[k]])), ...job.pro.chosen };
  job.notes.character = job.pro.note || cast.person_note;
  const place = job.place || !cast.place || cast.place === 'other' ? null : cast.place;
  job.direct = {
    status: 'ready', idea: brief.idea, insight: brief.insight, tone: brief.tone, pattern, patternBy: 'the director', ideaBy: 'you',
    concepts: [], tried: [pattern], ambience: brief.ambient, place,
    setting: job.place ? CHOICES.place[job.place] : place ? PLACES[place].label : cast.place_note,
    wishChangesShots: false, unresolved: brief.unresolved,
  };
  job.scenes = { changed: true, ambient: brief.ambient, shots: brief.beats.map(({ framing, action, sfx }) => ({ framing, action, sfx })) };
  job.pro.brief = brief;
  job.pro.split = brief.beats.map((b) => spokenAs(job, b.says).split(/\s+/).filter(Boolean).length);
  const { companion, second_place } = cast;
  const clean = (v) => v.replace(/["{}\[\]]/g, '').replace(/[.\s]+$/, '');
  job.pro.cues = brief.beats.map(({ face, feel, reply }) => {
    const notes = [face && TYPES[job.type].who === 'person' ? `Face: ${clean(face)}.` : '', feel ? `Voice: ${clean(feel)}.` : ''];
    // Quoted like the main words, so every check that reads what is said reads this too.
    if (reply) notes.push(`First the second voice, ${companion.voice === 'seen' ? 'the other person in the picture' : 'from behind the phone'}, Says: "${spokenAs(job, reply)}"`);
    return notes.filter(Boolean).join(' ');
  });
  job.pro.story = { voice: companion.voice, shots: brief.beats.map(({ other, second }) => ({ other, second })) };
  job.pro.companion = cleanChoices(companion);
  // A second person or place gets its own picture, drawn again only when its description changes.
  const extra = {
    character2: brief.beats.some((b) => b.other) ? companion.person_note || companion.who || 'a friend' : '',
    environment2: brief.beats.some((b) => b.second) ? second_place : '',
  };
  for (const [kind, note] of Object.entries(extra)) {
    const key = note && JSON.stringify([note, kind === 'character2' ? job.pro.companion : '']);
    if (!note) { delete job.sheets[kind]; delete job.notes[kind]; continue; }
    job.notes[kind] = note;
    job.photos[kind] ??= [];
    if (job.sheets[kind]?.for !== key) job.sheets[kind] = { status: 'none', for: key };
  }
}
