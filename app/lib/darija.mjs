// How a spoken line must read when the language is Moroccan Darija. Pure rules, like core.mjs.
// The word list and spelling rules come from a study of real spoken Darija: people do not talk in formal Arabic,
// and a voice reads digits, Latin letters and ث / ذ wrongly.

export const isDarija = (language) => {
  const l = String(language ?? '');
  if (/alg[eé]r|tunis|جزائري|تونسي/i.test(l) && !/moroc|maroc|مغرب/i.test(l)) return false;
  return /dar[ie]?d?ji?a|der[ie]?ja|dardja|دارجة|(?:moroccan|marocaine?)\s+(?:arabic|dialect\w*)|(?:arabe|dialecte)\s+marocain|\bar[-_]ma\b|\bary\b|^\s*(?:moroccan|marocaine?|(?:(?:اللهجة|العامية)\s+)?المغربية)\s*(?:$|[,(])/i.test(l);
};

/** Formal Arabic word -> what a Moroccan actually says. */
export const FORMAL = {
  الذي: 'اللي', التي: 'اللي', الذين: 'اللي', هذا: 'هاد before a noun, هادا alone', هذه: 'هاد before a noun, هادي alone', هؤلاء: 'هادو', ذلك: 'داك before a noun, داكشي alone', تلك: 'ديك',
  الآن: 'دابا', سوف: 'غادي', سيكون: 'غادي يكون', سيتم: 'غادي', لن: 'ما غاديش', لم: 'ما ... ش', ليس: 'ماشي', ليست: 'ماشي',
  ماذا: 'شنو', لماذا: 'علاش', أين: 'فين', هل: 'واش', عندما: 'ملي', إذا: 'إلا', لأن: 'حيت', لأنه: 'حيت', لأنها: 'حيت', لكي: 'باش',
  أيضا: 'حتى', كذلك: 'حتى', ثم: 'ومن بعد', كما: 'بحال', بينما: 'و', نحن: 'حنا', إن: 'راه', أن: 'بلي or باش', أنه: 'بلي',
  بالتالي: 'المهم', جدا: 'بزاف', فقط: 'غير', يجب: 'خاص', يوجد: 'كاين', توجد: 'كاينة', يستطيع: 'يقدر', تستطيع: 'تقدر', نستطيع: 'نقدرو',
  أربع: 'ربعة ديال', قارورة: 'قرعة', شيء: 'حاجة or شي (كل شيء is كلشي)', أشياء: 'حوايج', أريد: 'بغيت', متى: 'فوقتاش', يريد: 'بغا', تريد: 'بغيتي', نريد: 'بغينا', لدينا: 'عندنا', بواسطة: 'ب',
  أنت: 'نتا', أنتم: 'نتوما', لذلك: 'داكشي علاش', لأنك: 'حيت', لأنهم: 'حيت', لأني: 'حيت', لأننا: 'حيت', أنك: 'بلي', أنها: 'بلي', أنهم: 'بلي', إنه: 'راه', إنها: 'راها',
  مثل: 'بحال', كأن: 'بحال إلا', كأنه: 'بحال إلا', كأنها: 'بحال إلا', كأنك: 'بحال إلا', كثير: 'بزاف', كثيرا: 'بزاف', كثيرة: 'بزاف', الكثير: 'بزاف', قليلا: 'شوية', دائما: 'ديما',
  جيد: 'مزيان', جيدة: 'مزيانة', أمس: 'البارح', منذ: 'من', حينما: 'ملي', أثناء: 'فاش', يمكنك: 'تقدر', لدي: 'عندي', لديك: 'عندك (or لهاديك)', لديه: 'عندو', لديها: 'عندها', لست: 'ماشي',
  قنينة: 'قرعة', زجاجة: 'قرعة', يحتوي: 'فيه', تحتوي: 'فيها', كيحتوي: 'فيه', كتحتوي: 'فيها', يستخدم: 'كيستعمل', تستخدم: 'كتستعمل', استخدام: 'استعمال', أحب: 'كنبغي', شيئا: 'شي حاجة',
  عشرون: 'عشرين', ثلاثون: 'تلاتين', أربعون: 'ربعين', خمسون: 'خمسين', ستون: 'ستين', سبعون: 'سبعين', ثمانون: 'تمانين', تسعون: 'تسعين', مئة: 'مية', مائة: 'مية', مئتين: 'ميتين', مائتين: 'ميتين', ثمانية: 'تمنية', اثنان: 'جوج',
};

/**
 * Words of other Arabic dialects that a model mixes into Darija -> the Moroccan word. Matched whole, or behind و.
 * Kept to words that have no everyday Moroccan meaning.
 */
export const FOREIGN = {
  عايز: 'بغيت', عايزة: 'بغيت', بدي: 'بغيت', بدك: 'بغيتي', ليش: 'علاش', ازاي: 'كيفاش', إزاي: 'كيفاش', شلون: 'كيفاش',
  دلوقتي: 'دابا', هلق: 'دابا', هلأ: 'دابا', كده: 'هكا', هيك: 'هكا', كمان: 'حتى', برضو: 'حتى', عشان: 'حيت', علشان: 'باش', أوي: 'بزاف',
  كتير: 'بزاف', مش: 'ماشي', مو: 'ماشي', بتاع: 'ديال', بتاعة: 'ديال', ده: 'هاد', دي: 'هاد', هيدا: 'هاد',
  كويس: 'مزيان', كويسة: 'مزيانة', منيح: 'مزيان', لسه: 'مازال', ايش: 'شنو', إيش: 'شنو', شو: 'شنو',
  كتسوي: 'كتدير', كيسوي: 'كيدير', تسوي: 'دير', يسوي: 'يدير', كتهون: 'كتنقص', كتهونهم: 'كتنقصهم', كيهون: 'كينقص',
  رح: 'غادي', راح: 'غادي', يلي: 'اللي', هون: 'هنا',
  وين: 'فين', اشلون: 'كيفاش', هسه: 'دابا', هسا: 'دابا', لسا: 'مازال', لسة: 'مازال', بس: 'غير or ولكن', بص: 'شوف', زي: 'بحال', مشان: 'باش', معلش: 'ماشي مشكل', النهاردة: 'اليوم', امبارح: 'البارح', بكرة: 'غدا',
  هيدي: 'هادي', بدنا: 'بغينا', أبغى: 'بغيت', ابغى: 'بغيت', بتاعك: 'ديالك', بتاعي: 'ديالي', بيعمل: 'كيدير', بتعمل: 'كتدير', بيخلي: 'كيخلي', بتخلي: 'كتخلي', بيكون: 'كيكون',
};

const bare = (s) => String(s).replace(/[\u064B-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '');
const same = (s) => s.replace(/[أإآٱ]/g, 'ا').replace(/ى$/, 'ي');
const words = (s) => bare(s).match(/[\u0621-\u063A\u0641-\u064A\u066E-\u06D3]+/g) ?? [];
// These lose their meaning without the hamza (كأن would swallow كان), so they only match as written.
const EXACT = new Set(['أن', 'إن', 'كأن']);
const LOOKUP = new Map(Object.entries(FORMAL).map(([w, use]) => [EXACT.has(w) ? w : same(w), use]));
const find = (w) => LOOKUP.get(w) ?? (EXACT.has(w) ? undefined : LOOKUP.get(same(w)));
const KEEP = ['الذكاء', 'ذكاء', 'مثلا', 'استثناء', 'الاستثناء'].map(same);
// Everyday words that only look like و or ف joined to a listed word.
const WHOLE = new Set(['فلم', 'فلان', 'ويلي', 'ودي', 'ومو', 'ولدي']);
const has = (map, w) => (Object.hasOwn(map, w) ? map[w] : undefined);
// Only these take ب ل ك, and only these take the article; for the rest a prefix would hit real words (بكم, لديك, كالم).
const THIS = /^[وف]?[بلك](هذا|هذه|ذلك|تلك|الذي|التي)$/;
const NOUN = /^[وف]?(?:[بكف]?ال|لل|[بلف])(شيء|أشياء|اشياء|قارورة|قنينة|زجاجة)$/;

function formal(word) {
  if (WHOLE.has(word)) return null;
  const rest = word.slice(1);
  return find(word)
    // Behind ف the hamza must be written: فلان is not ف + لأن.
    ?? (word[0] === 'و' ? find(rest) : word[0] === 'ف' ? has(FORMAL, rest) : undefined)
    ?? find(word.match(THIS)?.[1] ?? word.match(NOUN)?.[1] ?? '') ?? null;
}
const foreign = (word) => (WHOLE.has(word) ? null : has(FOREIGN, word) ?? (word[0] === 'و' ? has(FOREIGN, word.slice(1)) : undefined) ?? null);

/** Same word, same meaning, only written in the formal way: corrected without asking the writer again. */
const SAID = { حيث: 'حيت', لك: 'ليك', لكم: 'ليكم', هذي: 'هادي', هذاك: 'هاداك', هذيك: 'هاديك', هذو: 'هادو', هذوك: 'هادوك', هذشي: 'هادشي', هكذا: 'هكا' };

// One mark for each pause: a voice stalls on "...", dashes and doubled marks.
const pause = (m, at, all) => {
  const end = at + m.length === all.length;
  if (!at) return '';
  return (/[؟?]/.test(m) ? '؟' : m.includes('!') ? '!' : end || m.trim() === '.' ? '.' : '،') + (end ? '' : ' ');
};

/** The line as it is said, for a voice: ث and ذ, invisible marks, punctuation. Formal words stay, so that the check still names them. */
export const spell = (line) => String(line)
  .replace(/[\u064B-\u0650\u0652-\u0653\u0656-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]|\p{Extended_Pictographic}|\uFE0F/gu, '').normalize('NFC')
  .replace(/(?:\s*(?:[،,;؛:.…؟?!—–]|(?<=[\s،,;؛:.…؟?!—–])-(?=[\s،,;؛:.…؟?!—–-]|$)))+\s*/g, pause)
  .replace(/(?<![\p{L}\p{M}])([فب])\s+(?=[\u0621-\u064A])/gu, '$1')
  .replace(/[\u0621-\u063A\u0641-\u065F\u066E-\u06D3]+/g, (w) => {
    const plain = bare(w), lead = /^[وف]/.test(plain) && has(SAID, plain.slice(1)) ? plain[0] : '';
    const said = has(SAID, plain.slice(lead.length));
    if (said) return lead + said;
    return formal(plain) || KEEP.some((k) => same(plain).endsWith(k)) ? w : w.replace(/ث/g, 'ت').replace(/ذ/g, 'د');
  }).trim();

const TEEN = /(?<!\p{L})[وفب]?(?:(?:[أا]حد|[إا][ثت]ن[اي]|[ثت]لا[ثت]ة|[أا]ربعة|خمسة|ستة|سبعة|[ثت]مانية|تسعة)\s+عشر|(?:[إا]حدى|[إا][ثت]نت[اي]|[ثت]لا[ثت]|[أا]ربع|خمس|ست|سبع|[ثت]ماني?|تسع)\s+عشرة)(?!\p{L})/u;
// "لا" before ي ت ن is formal negation, except in neither-nor (لا نهار لا ليل) and before a pronoun. ولا is Moroccan for "or".
const NOT = /(?:^|[^\p{L}])(ف?لا\s+(?!نت(?:ا|ي|وما)(?!\p{L})|تاني)[يتن]\p{L}{2,}(?!\p{L})(?!\s+و?لا(?!\p{L})))/u;

/**
 * What is wrong with a spoken Darija line, as instructions the writer can act on. Empty means it passes.
 * `own` is the product's name: a Latin word from it (a brand) is allowed.
 */
export function checkDarija(line, own = '') {
  const out = [], said = bare(String(line).normalize('NFC'));
  // إن شاء الله is everyday speech.
  const clean = said.replace(/[إا]ن\s+شاء\s+الله/g, ' ');
  for (const w of new Set(words(clean))) {
    const use = formal(w), other = foreign(w);
    if (other) out.push(`Spoken line: "${w}" is not Moroccan. In Darija say "${other}".`);
    else if (use) out.push(`Spoken line: "${w}" is formal Arabic. In Darija say "${use}".`);
    else if (/[ثذ]/.test(w) && !KEEP.some((k) => same(w).endsWith(k))) out.push(`Spoken line: write "${w}" as it is said, with ت or د.`);
  }
  if (/(?:^|[.،؟!])\s*و?هناك\s+(?:بزاف|واحد|شي|عدة|العديد|حاجة|ناس|نوع)/u.test(clean)) out.push('Spoken line: "هناك" for "there is" is formal Arabic. In Darija say "كاين".');
  if (/(?:^|[.،؟!])\s*ليه\s[^.،؟!]*[؟?]/u.test(clean)) out.push('Spoken line: "ليه" for "why" is not Moroccan. In Darija say "علاش".');
  const teen = clean.match(TEEN), negation = clean.match(NOT);
  if (teen) out.push(`Spoken line: "${teen[0]}" is formal. Say the number the Moroccan way, like خمسطاش.`);
  if (negation) out.push(`Spoken line: "${negation[1]}" is formal. Negate with ما ...ش.`);
  if (/\p{N}/u.test(said)) out.push('Spoken line: write every number as words, the way it is said.');
  if (/[%٪$€£&+=*\/@#°×]/.test(said)) out.push('Spoken line: write every sign as a word (% is فالمية).');
  const allowed = new Set(['ai', ...(String(own).normalize('NFC').toLowerCase().match(/\p{L}+/gu) ?? [])]);
  const letters = (said.match(/(?:(?!\p{Script=Arabic})\p{L})+/gu) ?? []).filter((w) => !allowed.has(w.toLowerCase()));
  if (letters.length) out.push(`Spoken line: write in Arabic letters, not "${[...new Set(letters)].join(' ')}". Only the shop's own brand names stay in Latin letters.`);
  return out;
}

/** Added to the writer's instructions when the shop's language is Darija. */
export const DARIJA_WRITER = `SPOKEN LINE IN MOROCCAN DARIJA. A video model reads it aloud exactly as written. Think in Darija, never translate. Talk like a young Moroccan to a friend.
DO:
- Use: هاد (هاد العلبة), هادا / هادي alone, اللي, ديال, دابا, حيت, باش, إلا, ملي, بحال, بزاف, شوية, غير, خاص, كاين, مزيان, ديما, دغيا.
- Ask with شنو, علاش, كيفاش, فين, شحال, واش. The best hook asks, then answers itself: شنو كيدير؟ ...
- Verbs: كـ for now (كيرطب, كتدير), غادي for later, ما ...ش for no (ما كيخليش), ماشي before a noun or adjective.
- Speak to one viewer and keep it: نتا (كتغسل) or, for a women's product, نتي (كتغسلي).
- Join thoughts with و, حيت, ومن بعد, وزيد عليها, so one runs into the next. Commas inside, one full stop at the end of a thought.
- Add one or two of these, each once: راه (insist), زعما (I mean), مثلا (example), واحد الـ (a thing you bring up), المهم (the point).
- Write what the ear hears: ت for ث, د for ذ (تلاتة, متلج; keep مثلا). Join short words: فالعلبة, للوجه.
- A number, price or % only if the shop gave it, in words, as said: جوج, تلاتة ديال, خمسطاش, عشرين, مية وتسعة وتسعين درهم, خمسة فالمية.
- Loanwords Moroccans really say, in Arabic letters, spelled one way: السيروم, الكريم, الروتين. Brand names and initials too, as they sound.
- Care words: الحبوب, الحمورية, الطبايع, البشرة, الزيوت, كيرطب, كينقي, كيهدن, كينقص. A tub, box or jar is العلبة, a bottle القرعة.
DO NOT:
- Use formal Arabic (هذا, الذي, سوف, لأن, جدا, يحتوي, لذلك, أنت) or another dialect (مش, شو, كتير, عشان, كمان, وين, بس).
- Start a present verb without كـ (say كيعطيك, not يعطيك), except after باش, غادي, خاص, يقدر, بغا, ممكن.
- Name more than two things in a row. Pick the two that matter and give each its own verb.
- Put two long or technical words side by side: one ingredient at most, with an easy word around it.
- Write digits, signs, Latin letters, vowel marks, brackets, dashes, dots in a row or emoji.
- Say the speaker's own past (جربت, شريت, عييت, كنت), or that something is new or changed, or a dose or price the shop did not write.
- Say المنتج: name the thing (هاد السيروم).
- Repeat a word to fill time, or use ولكن more than once.
Tone, length and rhythm to match (never copy the words or facts):
  "واش أتاي ديالك ديما كيبرد قبل ما تكملو؟ شوف هاد الكاس، كتعمرو الصباح وكيبقى سخون، وزيد عليها راه خفيف فاليد، زعما تقدر تهزو معاك فين ما مشيتي."
  "علاش الكوزينة ديما مخربقة؟ حيت كلشي مخلط وما كتلقى والو فبلاصتو، وهاد العلبة كتجمع ليك كلشي فبلاصة وحدة، غير حلها وخود اللي بغيتي بلا ما تقلب، وصافي."
  "شنو كيدير هاد السيروم؟ كيرطب ليك الوجه، وراه خفيف بحال الما، كيدخل دغيا فالبشرة وما كيلصقش، غير ديرو من بعد ما تغسل وجهك وخرج نيشان، وصافي."`;
