// Vowel marks (harakat) for the words the video model says, so that a voice reads Darija the Moroccan way.
// The lines the shop sees, edits and approves stay plain: marks go only on the quoted words of the prompt.
// Words from the lexicon come first; a model is asked once for the others, and every marked word is checked.

/** Every mark, the shadda too. */
export const MARKS = /[\u064B-\u065F\u0670]/g;
/** Without the vowel marks. A doubled letter (shadda) is part of how the line is written, so it stays. */
export const unvoiced = (s) => String(s ?? '').replace(/[\u064B-\u0650\u0652-\u065F\u0670]/g, '');
const strip = (s) => String(s).normalize('NFC').replace(MARKS, '');

/** Common words, marked the Moroccan way. */
export const LEXICON = Object.fromEntries(['كتْرشّ', 'العْطر', 'كيهدّن', 'الحْموريّة', 'تْمنية', 'وتْلاتين', 'غْرام', 'كلّشي', 'العلْبة', 'بزّاف', 'دغْيا', 'البشْرة', 'شْحال', 'عْلاش', 'قْبل', 'خْفيف', 'دْيالك', 'القرْعة']
  .map((w) => [strip(w), w.normalize('NFC')]));

/** Why a marked word cannot be filmed in place of the plain one, or null. */
export function badMark(plain, marked) {
  const m = String(marked).normalize('NFC');
  if (strip(m) !== strip(plain)) return 'letters changed';
  if (/[\u064B-\u064D\u0653-\u065F\u0670]/.test(m)) return 'tanwin or rare mark';
  if (/^[\u064B-\u0652]/.test(m) || /[\u064E-\u0650\u0652]{2}|\u0651\u0652/.test(m)) return 'stacked marks';
  if (/[\u064E-\u0650\u0652]/.test(m.match(/[\u064B-\u0652]+$/)?.[0] ?? '')) return 'mark on last letter';
  if (/[اآىة][\u064B-\u0652]/.test(m)) return 'mark on a carrier';
  if (/\u064E(?=ا)|\u0650(?=ي(?![\u064E-\u0652]))|\u064F(?=و(?![\u064E-\u0652]))/.test(m)) return 'redundant mark';
  if (/\u0651/.test(plain) && !/\u0651/.test(m)) return 'lost an existing shadda';
  if ((m.match(/[\u064E-\u0650]/g) ?? []).length > 1) return 'more than one short vowel';
  if ((m.match(MARKS) ?? []).length > 3) return 'too many marks';
  return null;
}

const WORD = /[\u0621-\u063A\u0641-\u065F\u066E-\u06D3]+/g;
/** The line with each known word marked. `map` goes from the word without marks to the word with them. */
export function voiced(line, map) {
  if (!map) return line;
  const out = String(line).replace(WORD, (w) => {
    const key = strip(w), marked = Object.hasOwn(map, key) ? map[key] : undefined;
    return marked && !badMark(w, marked) ? marked : w;
  });
  return strip(out) === strip(line) ? out : line;
}

/**
 * The marks for the words of this line, added to what is already `known`. Only words that are in neither the lexicon nor
 * `known` are asked about, once. Without an answer they are filmed plain: marks never hold a video back.
 */
export async function marksFor(agents, line, known = {}) {
  const map = { ...LEXICON, ...known };
  const words = [...new Set((String(line).match(WORD) ?? []).map(strip))].filter((w) => w && !Object.hasOwn(map, w));
  if (!words.length || !agents.marks) return map;
  let found = [];
  try { found = (await agents.marks({ line: unvoiced(line), words })).words ?? []; }
  catch (e) { console.error('marks', e.message); }
  for (const w of words) map[w] = w;
  for (const x of found) {
    const key = strip(x?.plain ?? '');
    if (words.includes(key) && !badMark(key, x.marked)) map[key] = String(x.marked).normalize('NFC');
  }
  return map;
}
