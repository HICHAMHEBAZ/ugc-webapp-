// The Pro brief: a strategist, then a script writer, a shot planner and a caster side by side, then a director who
// makes them agree. The method is the Direction Room: a purpose, an insight, an idea with a turn, a hook and beats.
// Code here only orders the workers and cleans what they say; nothing in this file can spend money.
import { shotCount, riskyWords, ownWords, isCare, spokenLimit, wordCount } from './core.mjs';
import { CHOICES, cleanChoices, refuseNote, showsChild } from './persona.mjs';
import { PLACES } from './places.mjs';
import { TONES, presetsFor } from './presets.mjs';
import { TYPES } from './types.mjs';
import { text } from './input.mjs';
import { runDag } from './orchestrator.mjs';

const BEAT = { job: 160, says: 300, feel: 120, why: 240, face: 160, framing: 240, action: 240, sfx: 100, because: 200, therefore: 200, silent: 200 };
const CAST = ['sex', 'age', 'head', 'outfit'];
const fields = (from, limits) => Object.fromEntries(Object.entries(limits).map(([k, max]) => [k, text(from?.[k], max)]));

/** A brief with only the known fields, each cut to size, and exactly one beat per shot. */
export function cleanBrief(input, n) {
  const b = input && typeof input === 'object' ? input : {};
  const place = typeof b.cast?.place === 'string' && (Object.hasOwn(PLACES, b.cast.place) || b.cast.place === 'other') ? b.cast.place : '';
  return {
    purpose: fields(b.purpose, { who: 200, fact: 300, action: 200 }),
    ...fields(b, { insight: 300, idea: 300, stakes: 240, swap: 240, takeaway: 200, proof_beat: 200, ambient: 160 }),
    hook: fields(b.hook, { picture: 240, question: 200, answer: 240 }),
    tone: Object.hasOwn(TONES, b.tone) ? b.tone : 'excited',
    beats: Array.from({ length: n }, (_, i) => fields(b.beats?.[i], BEAT)),
    cast: { ...cleanChoices(b.cast), ...fields(b.cast, { person_note: 240, place_note: 200, why: 240 }), place },
    unresolved: (Array.isArray(b.unresolved) ? b.unresolved : []).slice(0, 4).map((x) => text(x, 160)).filter(Boolean),
  };
}

export const lineOf = (brief) => brief.beats.map((b) => b.says).filter(Boolean).join(' ');

/** What code alone can refuse in a brief. The spoken line is judged separately, by the same check as every line. */
export function briefProblems(job, brief) {
  const out = [];
  const directions = [brief.ambient, ...brief.beats.flatMap((b) => [b.feel, b.face, b.framing, b.action, b.sfx])];
  for (const words of directions) {
    const risky = riskyWords(words, ownWords(job), isCare(job));
    if (risky) out.push(`"${risky}" is a promise you need proof for, also in a direction.`);
  }
  const every = [...directions, brief.idea, brief.cast.person_note, brief.cast.place_note, ...brief.beats.map((b) => b.says)];
  for (const words of every) if (refuseNote(words)) out.push(refuseNote(words));
  if ([brief.cast.person_note, ...directions].some((w) => showsChild(w))) out.push('Only adults may be in the video.');
  if (TYPES[job.type].spoken) {
    if (brief.beats.some((b) => !b.says)) out.push('Every shot needs words.');
    const n = wordCount(lineOf(brief)), most = spokenLimit(job.seconds);
    if (n > most) out.push(`The words are too long for ${job.seconds} seconds: ${n}, and ${most} is the most.`);
  }
  return [...new Set(out)];
}

/** Runs the workers and returns the brief. `check` judges a brief and returns its problems; the director gets one retry. */
export async function writeBrief({ agents, job, images, lessons = [], check }) {
  const n = shotCount(job.seconds), got = {};
  const ask = (step, data, problems) => agents.pro({ step, job, n, images, data, lessons, problems });
  await runDag({
    pro_strategy: async () => { got.strategy = await ask('strategy'); },
    pro_script: async () => { got.script = await ask('script', got.strategy); },
    pro_shots: async () => { got.shots = await ask('shots', got.strategy); },
    // Without a cast the usual choice of person and place still works.
    pro_cast: async () => { got.cast = await ask('cast', got.strategy).catch(() => null); },
    pro_director: async () => {},
  });
  const { strategy, script, shots, cast } = got;
  const draft = {
    ...strategy, tone: script.tone, ambient: shots.ambient, cast: cast ?? {},
    beats: Array.from({ length: n }, (_, i) => ({ ...shots.beats?.[i], ...script.beats?.[i], job: strategy.beats?.[i]?.job })),
  };
  let brief = cleanBrief(draft, n), problems = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fixed = await ask('director', brief, problems);
      // The director settles clashes in the beats; what it leaves empty stays as the writers had it.
      brief = cleanBrief({ ...brief, beats: brief.beats.map((b, i) => ({ ...b, ...Object.fromEntries(Object.entries(fixed.beats?.[i] ?? {}).filter(([, v]) => v)) })) }, n);
    } catch (e) { console.error('pro director', e.message); }
    problems = await check(brief);
    if (!problems.length) break;
  }
  return { brief, problems, photoShowsProduct: strategy.photo_shows_product !== false };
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
  job.pro.cues = brief.beats.map(({ face, feel }) => [
    face && TYPES[job.type].who === 'person' ? `Face: ${face.replace(/[."{}\[\]]+$/, '')}.` : '',
    feel ? `Voice: ${feel.replace(/[."{}\[\]]+$/, '')}.` : '',
  ].filter(Boolean).join(' ').replace(/["{}\[\]]/g, ''));
}
