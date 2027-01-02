// The Pro brief: a strategist sets one main idea, then the words and the shots are written side by side from it, and each
// is read by its own reviewer. Only a part with a fault is written again, by the worker that wrote it.
// Code here only orders the workers and cleans what they say; nothing in this file can spend money.
import { LENGTHS, fit, inventedIn, shotCount, shotsFor, riskyWords, ownWords, isCare, spokenLimit, wordCount, FILM, ABSENT_IN_SHOT } from './core.mjs';
import { CHOICES, cleanChoices, refuseNote, showsChild } from './persona.mjs';
import { PLACES } from './places.mjs';
import { TONES, isSelfie, framings } from './filming.mjs';
import { agree, shotNotes, sameFraming, faceless, ON_SCREEN } from './skeleton.mjs';
import { wrongShots, WRONG } from './usage.mjs';
import { TYPES } from './types.mjs';
import { text } from './input.mjs';
import { shapeOf, rolesFor, goalProblems, ideaOfBrief } from './story.mjs';

const BEAT = { job: 160, says: 300, reply: 120, feel: 120, why: 240, face: 160, framing: 320, action: 320, sfx: 100, because: 200, therefore: 200, silent: 240 };
const CAST = ['sex', 'age', 'head', 'outfit'];
// Cut at a whole word: an action cut in the middle of one reached a real script.
const fields = (from, limits) => Object.fromEntries(Object.entries(limits).map(([k, max]) => [k, fit(text(from?.[k], max * 4), max)]));

const yes = (v) => v === true || v === 'yes';
const VOICES = ['none', 'off', 'seen'];

/** The second person, held to what this length and this kind of video can carry. */
function companionOf(c, job) {
  const type = TYPES[job.type];
  // Two voices need time to be told apart: under 9 seconds one person speaks.
  let voice = type.spoken && job.seconds >= 9 && VOICES.includes(c?.voice) ? c.voice : 'none';
  if (voice === 'seen' && (shapeOf(job.seconds).seen < 2 || type.who !== 'person')) voice = 'off';
  if (voice === 'none') return { voice, who: '', person_note: '' };
  return { voice, ...cleanChoices(c), ...fields(c, { who: 80, person_note: 240 }) };
}

/** A brief with only the known fields, each cut to size, and exactly one beat per shot. */
export function cleanBrief(input, job, n = shotsFor(job)) {
  const b = input && typeof input === 'object' ? input : {};
  const companion = companionOf(b.cast?.companion, job), shape = shapeOf(job.seconds);
  const second_place = shape.places > 1 ? text(b.cast?.second_place, 200) : '';
  const roles = rolesFor(job.seconds, Array.from({ length: n }, (_, i) => b.beats?.[i]?.role), n);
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

/** Six angles to choose from, two for each length. Refused ones are asked for once more. */
export async function writeAngles({ agents, job, images, avoid = [] }) {
  const kept = [], problems = [];
  for (let attempt = 0; attempt < 2 && kept.length < 6; attempt++) {
    const got = await agents.pro({ step: 'angles', job, n: shotCount(job.seconds), images, problems, avoid: [...avoid, ...kept.map((a) => a.idea)] })
      .catch((e) => { if (kept.length) return null; throw e; });
    for (const option of Array.isArray(got?.options) ? got.options : []) {
      const length = LENGTHS.find((l) => l.id === option?.length);
      const angle = { ...fields(option, OPTION), ...(length ? { seconds: length.seconds } : {}) };
      const problem = angleProblem(job, angle);
      if (problem) problems.push(problem);
      else if (angle.idea && kept.length < 6 && !kept.some((a) => a.idea === angle.idea)) kept.push({ ...angle, title: angle.title || angle.idea.slice(0, 40) });
    }
  }
  if (!kept.length) throw new Error(problems[0] ?? 'No angle came back.');
  // Shortest first, so the shop reads them as Short, Medium and Long.
  return kept.sort((a, b) => (a.seconds ?? 0) - (b.seconds ?? 0));
}

export const lineOf = (brief) => brief.beats.map((b) => b.says).filter(Boolean).join(' ');
/** Everything heard, both voices, in the order it is said: in a shot the second voice speaks first. */
export const heardIn = (brief) => brief.beats.flatMap((b) => [b.reply, b.says]).filter(Boolean).join(' ');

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
  if (brief.beats.some((b) => [b.framing, b.action, b.sfx, b.face, b.silent].some((w) => ON_SCREEN.test(w)))) out.push('The video has no captions or text on screen: show it with the product or a gesture.');
  // The finished script is refused for these, after the pictures are paid: they are refused here, where the writers can still fix them.
  for (const words of directions) {
    const film = String(words ?? '').match(FILM)?.[0];
    if (film) out.push(`Remove "${film}": the look is a plain phone video.`);
    if (ABSENT_IN_SHOT.test(words ?? '')) out.push('Say what is in the picture, not what is missing from it.');
  }
  // Said here, before the pictures are paid for: the script check would refuse it after.
  const invented = inventedIn(job, brief.beats.map((b) => `${b.framing}. ${b.action}. ${b.sfx}`).join(' '));
  if (invented) out.push(`Shots: "${invented}" is not in your description.`);
  out.push(...wrongShots(job, brief.beats.map((b) => `${b.action}. ${b.silent}`)));
  const [outside, why] = OUTSIDE[TYPES[job.type].who] ?? [];
  if (outside && brief.beats.some((b) => [b.framing, b.action].some((w) => outside.test(w)))) out.push(why);
  if ([brief.cast.person_note, companion.age, ...directions].some((w) => showsChild(w))) out.push('Only adults may be in the video.');
  if (TYPES[job.type].spoken) {
    if (brief.beats.some((b) => !b.says && !b.reply)) out.push('Every shot needs words.');
    // A second person who is chosen and then given nothing would be dropped without a word.
    const heard = brief.beats.some((b) => b.reply);
    if (companion.voice === 'off' && !heard) out.push('The voice from behind the phone has nothing to say: write its words in one shot, or choose "Nobody else".');
    if (companion.voice === 'seen' && !heard && !brief.beats.some((b) => b.other)) out.push('The second person is in no shot: write their words or put them in the picture, or choose "Nobody else".');
    const n = wordCount(heardIn(brief)), most = spokenLimit(job.seconds, job.pace);
    if (n > most) out.push(`The words are too long for ${job.seconds} seconds: ${n}, and ${most} is the most.`);
  }
  return [...new Set([...out, ...goalProblems(brief)])];
}

const ARABIC = /[\u0600-\u06FF]/;
/** What makes a video weaker without being wrong: told to the planner of the shots, never a reason to hold the brief back. */
export function craftNotes(job, brief) {
  const out = shotNotes(brief.beats), selfie = isSelfie({ ...job, pro: { ...job.pro, story: { voice: brief.cast.companion.voice } } });
  brief.beats.forEach((b, i) => {
    if ([b.feel, b.face, b.framing, b.action, b.sfx].some((w) => ARABIC.test(w))) out.push(`Shot ${i + 1}: write feel, face, framing, action and sfx in English. Only the spoken words are in the product's language.`);
    if (selfie && /\b(both|two|left) hands?\b/i.test(b.action)) out.push(`Shot ${i + 1}: the left hand holds the phone. Only the right hand can act.`);
  });
  return out;
}

const isUse = (p) => p.startsWith(WRONG);
/** What each reviewer reads: the part its worker wrote, and for the shots also the words they must agree with. */
const WORK = {
  strategy: (b) => ({ purpose: b.purpose, question: b.hook?.question, idea: b.idea, takeaway: b.takeaway, proof: b.proof_beat }),
  script: (b) => b.beats.map(({ reply, says }, i) => `Shot ${i + 1}: ${[reply && `(the second voice) ${reply}`, says].filter(Boolean).join(' ')}`).join('\n'),
  shots: (b) => b.beats.map(({ framing, action, face, silent, says }, i) => `Shot ${i + 1}: ${[framing, action, face && `Face: ${face}`].filter(Boolean).join('. ')}. Understood with the sound off: ${silent}. Words said: "${says}"`).join('\n'),
};
const person = (c) => ({ voice: c.companion_voice, who: c.companion_who, sex: c.companion_sex, age: c.companion_age, head: c.companion_head, outfit: c.companion_outfit, person_note: c.companion_note });
/** An answer that leaves a field empty keeps what was there. */
const over = (before, now) => ({ ...before, ...Object.fromEntries(Object.entries(now ?? {}).filter(([, v]) => v !== '')) });

/**
 * Runs the workers and returns the brief. `check` judges a brief and returns what blocks it; `review` answers for one
 * worker with the faults its reviewer sees. Whatever is wrong goes back together, once; what is left is shown to the person.
 */
export async function writeBrief({ agents, job, images, lessons = [], check, review = async () => [] }) {
  const n = shotCount(job.seconds);
  const ask = (step, data, problems) => agents.pro({ step, job, n, images, data, lessons, problems });
  const look = (step, b) => review(step, ideaOfBrief(b), WORK[step](b)).catch((e) => { console.error('review', e.message); return []; });

  let strategy = await ask('strategy');
  // A wrong main idea would be wrong in everything after it, so it is read before anyone builds on it.
  const shape = (s) => cleanBrief(s, job, n);
  const onScreen = (b) => [b.proof_beat, b.hook?.picture].some((w) => ON_SCREEN.test(w ?? ''));
  const wrong = [...(onScreen(strategy) ? ['The video has no captions or text on screen: show the proof with the product itself.'] : []), ...(angleProblem(job, { idea: strategy.idea }) ? [angleProblem(job, { idea: strategy.idea })] : []), ...goalProblems({ ...shape(strategy), beats: [] }), ...await look('strategy', shape(strategy))];
  if (wrong.length) strategy = await ask('strategy', strategy, wrong).catch(() => strategy);
  // Asked twice for words on the picture: the planner of the shots then finds the proof itself.
  if (onScreen(strategy)) strategy = { ...strategy, proof_beat: '', hook: { ...strategy.hook, picture: '' } };
  const cast = strategy.cast;

  let [script, shots] = await Promise.all([ask('script', strategy), ask('shots', strategy)]);
  const join = () => cleanBrief({
    ...strategy, tone: script.tone, ambient: shots.ambient,
    cast: cast ? { ...cast, companion: cast.companion ?? person(cast), second_place: cast.second_place ?? cast.second_place_note } : {},
    beats: Array.from({ length: n }, (_, i) => ({ ...shots.beats?.[i], ...script.beats?.[i], job: strategy.beats?.[i]?.job, role: strategy.beats?.[i]?.role })),
  }, job, n);
  const again = async (step, before, problems) => {
    if (!problems.length) return before;
    try {
      const now = await ask(step, { ...strategy, beats: brief.beats }, problems);
      return { ...over(before, now), beats: Array.from({ length: n }, (_, i) => over(before.beats?.[i], now.beats?.[i])) };
    } catch (e) { console.error(`pro ${step}`, e.message); return before; }
  };

  let brief, problems, notes = { script: [], shots: [] };
  for (let pass = 0; ; pass++) {
    brief = join();
    const craft = craftNotes(job, brief);
    const [refused, words, pictures] = await Promise.all([check(brief), look('script', brief), look('shots', brief)]);
    problems = refused;
    notes = { script: words, shots: [...pictures, ...craft] };
    if (pass || (!problems.length && !notes.script.length && !notes.shots.length)) break;
    // The words are judged alone only when nothing else is wrong, so then only their writer is asked.
    const both = briefProblems(job, brief).length ? problems : problems.filter(isUse);
    [script, shots] = await Promise.all([again('script', script, [...problems.filter((p) => !isUse(p)), ...notes.script]), again('shots', shots, [...both, ...notes.shots])]);
  }
  // Two shots framed alike look like one: the second takes the usual distance of its place.
  const usual = framings({ ...job, pro: { ...job.pro, story: { voice: brief.cast.companion.voice } } }, n);
  brief.beats.forEach((b, i) => { if (i && (!b.framing || sameFraming(b.framing, brief.beats[i - 1].framing)) && !sameFraming(usual[i], brief.beats[i - 1].framing)) b.framing = usual[i]; });
  brief.beats = agree(heardIn(brief), brief.beats);
  // A direction left in Arabic would be read as something to say.
  for (const b of brief.beats) for (const k of ['feel', 'face']) if (ARABIC.test(b[k])) b[k] = '';
  const left = [...notes.script.map((x) => `Words: ${x}`), ...notes.shots.map((x) => (x.startsWith('Shot ') ? x : `Pictures: ${x}`))];
  return { brief, problems, review: { reaches: !left.length, notes: left }, photoShowsProduct: strategy.photo_shows_product !== false };
}

/** An approved brief becomes the direction, the shots and the per-shot cues the rest of the studio already reads. */
export function applyBrief(job, brief, spokenAs) {
  const cast = brief.cast;
  // What the professional chose on the form wins over the caster.
  job.choices = { ...Object.fromEntries(CAST.filter((k) => cast[k]).map((k) => [k, cast[k]])), ...job.pro.chosen };
  job.notes.character = job.pro.note || cast.person_note;
  const place = job.place || !cast.place || cast.place === 'other' ? null : cast.place;
  job.direct = {
    status: 'ready', idea: brief.idea, insight: brief.insight, tone: brief.tone, way: 0, ideaBy: 'you',
    concepts: [], ambience: brief.ambient, place,
    setting: job.place ? CHOICES.place[job.place] : place ? PLACES[place].label : cast.place_note,
    unresolved: brief.unresolved,
  };
  job.scenes = { changed: true, ambient: brief.ambient, shots: brief.beats.map(({ framing, action, sfx }) => ({ framing, action, sfx })) };
  job.pro.brief = brief;
  job.pro.split = brief.beats.map((b) => spokenAs(job, b.says).split(/\s+/).filter(Boolean).length);
  const { companion, second_place } = cast;
  const clean = (v) => v.replace(/["{}\[\]]/g, '').replace(/[.\s]+$/, '');
  job.pro.cues = brief.beats.map(({ face, feel, reply, framing }) => {
    // A close shot of the product has no face in it to direct.
    const notes = [face && !faceless(framing) && TYPES[job.type].who === 'person' ? `Face: ${clean(face)}.` : '', feel ? `Voice: ${clean(feel)}.` : ''];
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
