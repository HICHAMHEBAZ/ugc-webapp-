// How a spoken line must read when the language is Moroccan Darija. Pure rules, like core.mjs.
// The word list and spelling rules come from a study of real spoken Darija: people do not talk in formal Arabic,
// and a voice reads digits, Latin letters and ث / ذ wrongly.

export const isDarija = (language) => /darija|derija|dardja|darja|derja|دارجة|الدارجة|moroccan\s+arabic|arabe\s+marocain|^\s*(?:moroccan|marocain|(?:اللهجة\s+)?المغربية)\s*$/i.test(String(language ?? ''));

/** Formal Arabic word -> what a Moroccan actually says. */
export const FORMAL = {
  الذي: 'اللي', التي: 'اللي', الذين: 'اللي', هذا: 'هاد', هذه: 'هاد', هؤلاء: 'هادو', ذلك: 'داكشي', تلك: 'هاديك',
  الآن: 'دابا', سوف: 'غادي', سيكون: 'غادي يكون', سيتم: 'غادي', لن: 'ما غاديش', لم: 'ما ... ش', ليس: 'ماشي', ليست: 'ماشي',
  ماذا: 'شنو', لماذا: 'علاش', أين: 'فين', هل: 'واش', عندما: 'ملي', إذا: 'إلا', لأن: 'حيت', لأنه: 'حيت', لأنها: 'حيت', لكي: 'باش',
  أيضا: 'حتى', كذلك: 'حتى', ثم: 'ومن بعد', حيث: 'فين', كما: 'بحال', بينما: 'و', نحن: 'حنا', إن: 'راه', أن: 'بلي', أنه: 'بلي',
  بالتالي: 'المهم', جدا: 'بزاف', فقط: 'غير', يجب: 'خاص', يوجد: 'كاين', توجد: 'كاينة', يستطيع: 'يقدر', تستطيع: 'تقدر', نستطيع: 'نقدرو',
  يريد: 'بغا', تريد: 'بغيتي', نريد: 'بغينا', لدينا: 'عندنا', بواسطة: 'ب',
};

const bare = (s) => String(s).replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '');
const same = (s) => s.replace(/[أإآٱ]/g, 'ا').replace(/ى$/, 'ي');
const words = (s) => bare(s).match(/[\u0621-\u06D3]+/g) ?? [];
// أن and إن lose their meaning without the hamza, so they only match as written.
const exactOnly = (w) => w === 'أن' || w === 'إن';
const LOOKUP = new Map(Object.entries(FORMAL).map(([w, use]) => [exactOnly(w) ? w : same(w), use]));
const KEEP = ['الذكاء', 'ذكاء', 'مثلا', 'استثناء', 'الاستثناء'].map(same);

function formal(word) {
  const use = LOOKUP.get(word) ?? (exactOnly(word) ? undefined : LOOKUP.get(same(word)));
  if (use) return use;
  // Behind a joined و or ف the word must be spelled exactly: فلان and فلم are ordinary words.
  const rest = /^[وف]/.test(word) ? word.slice(1) : '';
  return (word !== 'فلم' && rest && Object.hasOwn(FORMAL, rest) ? FORMAL[rest] : null);
}

/**
 * What is wrong with a spoken Darija line, as instructions the writer can act on. Empty means it passes.
 * `own` is the shop's own text: a Latin word from it (a brand name) is allowed.
 */
export function checkDarija(line, own = '') {
  const out = [];
  // إن شاء الله is everyday speech.
  for (const w of new Set(words(String(line).replace(/[إا]ن\s+شاء\s+الله/g, ' ')))) {
    const use = formal(w);
    if (use) out.push(`Spoken line: "${w}" is formal Arabic. In Darija say "${use}".`);
    else if (/[ثذ]/.test(w) && !KEEP.some((k) => same(w).endsWith(k))) out.push(`Spoken line: write "${w}" as it is said, with ت or د.`);
  }
  const negation = bare(line).match(/(?:^|[\s،.؟!])(لا\s+[يتن][\u0621-\u06D3]{2,})/);
  if (negation) out.push(`Spoken line: "${negation[1]}" is formal. Negate with ما ...ش.`);
  if (/[0-9\u0660-\u0669]/.test(line)) out.push('Spoken line: write every number as words, the way it is said.');
  const allowed = new Set(['ai', ...(String(own).toLowerCase().match(/[a-zà-ÿ]+/g) ?? [])]);
  const latin = (String(line).match(/[A-Za-zÀ-ÿ]+/g) ?? []).filter((w) => !allowed.has(w.toLowerCase()));
  if (latin.length) out.push(`Spoken line: write in Arabic letters, not "${[...new Set(latin)].join(' ')}". Only the shop's own brand names stay in Latin letters.`);
  return out;
}

/** Added to the writer's instructions when the shop's language is Darija. */
export const DARIJA_WRITER = `SPOKEN LINE IN MOROCCAN DARIJA. Write it as a Moroccan says it to a friend, never formal Arabic:
- Arabic letters. ت for ث and د for ذ (keep مثلا). No vowel marks. Join short words: فالعلبة, للكوزينة, بلا ما.
- اللي, هاد, دابا, شنو, علاش, حيت, إلا, باش, بزاف, غير, خاص, كاين. Verbs with كـ for now and غادي for later. Negate with ما ...ش or ماشي.
- French and English nouns keep their French article as said (لي). Numbers and prices in words.
- A good hook asks and answers itself: شنو كيدير؟ then the answer. Use واحد for something new.
- At most one of راه, زعما, دابا in one short line, and only where a person would really say it. Comma where you breathe.`;
