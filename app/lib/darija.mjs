// How a spoken line must read when the language is Moroccan Darija. Pure rules, like core.mjs.
// The word list and spelling rules come from a study of real spoken Darija: people do not talk in formal Arabic,
// and a voice reads digits, Latin letters and ث / ذ wrongly.

import { keepFrench, frenchIn, newsIn } from './loanwords.mjs';
import { unvoiced } from './harakat.mjs';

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

// Where a new thought starts in fast speech. A line without one mark gives the voice nowhere to breathe.
const TURN = /(?<=\p{L})\s+(?=(?:و?شوفي?|و?تخيلي?|عرفتي\s+علاش|ها\s+علاش|و?زيد\s+عليها|و?المهم|زعما|حيت|ومن\s+بعد)(?!\p{L}))/gu;
const ASKS = /^(?:شنو|واش|علاش|كيفاش|فين|شحال|شكون|فوقتاش)(?!\p{L})/u;
export const breathe = (line) => {
  if (/[،,.؟?!؛:]./.test(line)) return line;
  const cut = line.replace(TURN, '، ');
  return ASKS.test(cut) ? cut.replace('،', '؟') : cut;
};

/**
 * The end of a line, where models leave loose words to reach the count: a chat word hanging alone is dropped,
 * and "before the cream" standing alone after a full stop joins the sentence it belongs to.
 */
export const tidyEnd = (line) => line
  .replace(/\s*[،.!؟]\s*(?:عرفتي(?:\s+علاش)?|زعما|شوفي?|تخيلي?|المهم|ديما|و?صافي|ها\s+علاش)\s*[؟?!.]?$/u, '.')
  .replace(/\s*[.!؟]\s+((?:قبل|من\s+بعد|مع|فال?\p{L}+)(?:\s+[\p{L}\p{M}]+){0,3}\s*[.!؟]?)$/u, '، $1');

// A voice cannot see a doubled letter that is not written: ملي came out as "mili" and كيهدن lost its middle.
// Only verbs and words where Moroccans always double it. The first group stays, the second takes the mark.
const AS_VERB = '(?:كا?[يتن]|غا?[يتن]|[يتن])';
const DOUBLED = [
  ['', 'ملي', ''], ['', 'قدام', '(?:ك|كم|ها|و|ي|نا)?'], ['(?:ال)?', 'بنة', ''], ['(?:ما)?(?:' + AS_VERB + ')?', 'قل', ''],
  [AS_VERB + '?', 'خلي', '(?:ك|كم|ني|ها|هم|ه|و|نا|وه|وها)?'], [AS_VERB + '?', 'غطي', '(?:ك|ها|ه|و)?'],
  [AS_VERB, 'شم', '(?:ي|ها|و|وها|يها|يه)?'], ['', 'شم', '(?:ي|ها|يها|يه|وها)'], [AS_VERB + '?', 'حط', '(?:ي|ها|و|وها|يها|يه)?'], [AS_VERB, 'حل', '(?:ي|ها|و|وها|يها|يه)?'],
  ...['رطب', 'خفف', 'هدن', 'نقي', 'نور', 'جرب', 'بدل', 'عمر', 'وجد'].map((w) => [AS_VERB, w, '(?:ي|و|ها|هم|ك|ه|وه|وها|يها|يه)?']),
].map(([before, w, after]) => [new RegExp(`(?<![\\p{L}\\p{M}])([وف]?${before})(${w})(${after})(?![\\p{L}\\p{M}])`, 'gu'), w]);
const SHADDA = '\u0651', AT = { قدام: 2, رطب: 2, خفف: 2, هدن: 2, نقي: 2, نور: 2, جرب: 2, بدل: 2, عمر: 2, وجد: 2, بنة: 2 };
// "ملي" after a number is millilitres, which is said "mili".
const MILLI = /(?<=(?:جوج|خمسة|عشرة|خمسطاش|عشرين|تلاتين|ربعين|خمسين|ستين|سبعين|تمانين|تسعين|مية|ميتين|الف|ألف)\s+)(?:ديال\s+)?ملي(?!\p{L}|\p{M})/gu;
export const double = (line) => DOUBLED.reduce((s, [re, w]) => s.replace(re, (_, before, word, after) => `${before}${word.slice(0, AT[w] ?? 2)}${SHADDA}${word.slice(AT[w] ?? 2)}${after}`), line.replace(MILLI, 'ميلي'));

/** Letters that a voice trained on other Arabic gets wrong, each with the words of this line that hold them. */
const LETTERS = [
  ['ع', 'is a real voiced sound from the throat and is never dropped'], ['ق', 'is a deep q from the back of the throat, never a k and never skipped'],
  ['ج', 'is the soft French j of jour, never dj and never g'], ['ح', 'is a breathy h from the throat, never a plain h'],
];
/** How the voice says the words of this line that it would get wrong, for the prompt. Nothing here is in double quotes: only quoted words are spoken. */
export function sayingLine(said) {
  const line = unvoiced(said);
  const french = frenchIn(line), heard = [...new Set(String(line).match(/[\u0621-\u063A\u0641-\u064A\u0651\u066E-\u06D3]+/g) ?? [])].filter((w) => !french.some((f) => w.endsWith(f.ar)) && !/قول/.test(w)); // قول is said with q or with a hard g
  const letters = LETTERS.map(([l, how]) => [l, how, heard.filter((w) => w.includes(l)).slice(0, 2)]).filter(([, , at]) => at.length).slice(0, 3);
  return [
    `SAYING: short vowels are swallowed the Moroccan way${/\u0651/.test(line) ? ', and a letter marked with a shadda is held twice as long' : ''}.`,
    french.length ? `These are French words, said the way a Moroccan says them in French: ${french.map(({ ar, fr }) => `${ar} is ${fr}`).join(', ')}.` : '',
    ...letters.map(([l, how, at]) => `The ${l} in ${at.join(' and ')} ${how}.`),
  ].filter(Boolean).join(' ');
}

/** The line as it is said, for a voice: ث and ذ, invisible marks, punctuation. Formal words stay, so that the check still names them. */
export const spell = (line, own = '') => double(keepFrench(unvoiced(line), own)
  .replace(/[\u064B-\u0650\u0652-\u0653\u0656-\u065F\u0670\u0640\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]|\p{Extended_Pictographic}|\uFE0F/gu, '').normalize('NFC')
  .replace(/(?:\s*(?:[،,;؛:.…؟?!—–]|(?<=[\s،,;؛:.…؟?!—–])-(?=[\s،,;؛:.…؟?!—–-]|$)))+\s*/g, pause)
  // "Before" takes ما in Moroccan speech.
  .replace(/(?<!\p{L})(و?قبل)\s+لا\s+(?=[يتن]\p{L})/gu, '$1 ما ')
  .replace(/(?<![\p{L}\p{M}])([فب])\s+(?=[\u0621-\u064A])/gu, '$1')
  .replace(/[\u0621-\u063A\u0641-\u065F\u066E-\u06D3]+/g, (w) => {
    const plain = bare(w), lead = /^[وف]/.test(plain) && has(SAID, plain.slice(1)) ? plain[0] : '';
    const said = has(SAID, plain.slice(lead.length));
    if (said) return lead + said;
    return formal(plain) || KEEP.some((k) => same(plain).endsWith(k)) ? w : w.replace(/ث/g, 'ت').replace(/ذ/g, 'د');
  }).trim());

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
  for (const [w, use] of newsIn(clean)) out.push(`Spoken line: "${w}" is the word of the news. Moroccans say "${use}".`);
  if (/(?:^|[.،؟!])\s*و?هناك\s+(?:بزاف|واحد|شي|عدة|العديد|حاجة|ناس|نوع)/u.test(clean)) out.push('Spoken line: "هناك" for "there is" is formal Arabic. In Darija say "كاين".');
  if (/(?:^|[.،؟!])\s*ليه\s[^.،؟!]*[؟?]/u.test(clean)) out.push('Spoken line: "ليه" for "why" is not Moroccan. In Darija say "علاش".');
  const teen = clean.match(TEEN), negation = clean.match(NOT);
  if (teen) out.push(`Spoken line: "${teen[0]}" is formal. Say the number the Moroccan way, like خمسطاش.`);
  if (negation) out.push(`Spoken line: "${negation[1]}" is formal. Negate with ما ...ش.`);
  if (/\p{N}/u.test(said)) out.push('Spoken line: write every number as words, the way it is said.');
  if (/[%٪$€£&+=*\/@#°×]/.test(said)) out.push('Spoken line: write every sign as a word (% is فالمية).');
  const allowed = new Set(['ai', ...(String(own).normalize('NFC').toLowerCase().match(/\p{L}+/gu) ?? [])]);
  const letters = (said.match(/(?:(?!\p{Script=Arabic})\p{L})+/gu) ?? []).filter((w) => !allowed.has(w.toLowerCase()));
  if (letters.length) out.push(`Spoken line: write "${[...new Set(letters)].join(' ')}" in Arabic letters as it sounds in its own language, without translating it. Only the shop's own brand names stay in Latin letters.`);
  return out;
}

/** Words a model gets wrong on skin: cooking fat for skin oil, and a formal word for spots. */
export const careWords = (line) => [[/(?<!\p{L})[وفبل]?(?:ا?ليدام)(?!\p{L})/u, 'ليدام', 'الزيوت'], [/تبقعات/u, 'تبقعات', 'الطبايع'],
  [/(?<!\p{L})[وفبل]?(?:ال|لل)?[إا]شراق[ةه]?(?!\p{L})/u, 'الإشراق', 'كينور الوجه'], [/(?<!\p{L})[وفبل]?(?:ال)?مظهر(?!\p{L})/u, 'مظهر', 'كيخلي ... يبانو قل']]
  .filter(([re]) => re.test(bare(line))).map(([, w, use]) => `Spoken line: "${w}" is the wrong word for skin. Say "${use}".`);

/** Added to the writer's instructions when the shop's language is Darija. */
export const DARIJA_WRITER = `SPOKEN LINE IN MOROCCAN DARIJA. A video model reads it aloud exactly as written. Think in Darija, never translate. Talk like a young Moroccan to a friend.
DO:
- Use: هاد (هاد العلبة), هادا / هادي alone, اللي, ديال, دابا, حيت, باش, إلا, ملي, بحال, بزاف, شوية, غير, خاص, كاين, مزيان, ديما, دغيا.
- Ask with شنو, علاش, كيفاش, فين, شحال, واش. Ask what the buyer really wonders, then answer exactly that. Never open with شنو كيدير, شنو هادا or شنو فيه.
- Verbs: كـ for now (كيرطب, كتدير), غادي for later, ما ...ش for no (ما كيخليش), ماشي before a noun or adjective.
- Speak to one viewer and keep it in every verb: نتا (كتغسل, ديرو) or, for a women's product, نتي (كتغسلي, كتديريه, never the plural كتديروه).
- Join thoughts with و, حيت, ومن بعد, so one runs into the next. Always write the marks: ، at each breath, ؟ after a question, ! on the surprise. The voice takes its rhythm from them.
- Talk like a friend: turn from one thought to the next with what people really say to a friend, one or two of: عرفتي علاش, شوف / شوفي, تخيل / تخيلي, ها علاش, راه (insist), زعما (I mean), المهم (the point).
- Short everyday words, two syllables where you can: they must not trip the tongue. A short complete sentence is better than a full word count; never add loose words at the end (ديما, ديالك, نتي, كل نهار).
- Write what the ear hears: ت for ث, د for ذ (تلاتة, متلج; keep مثلا). Join short words: فالعلبة, للوجه.
- A number, price or % only if the shop gave it, in words, as said: جوج, تلاتة ديال, خمسطاش, عشرين, مية وتسعة وتسعين درهم, خمسة فالمية.
- Keep the word people really use, in its own language. Flavours, scents, ingredients, make-up, clothes and devices are mostly French in Morocco: write the French word in Arabic letters as it sounds, never its news-Arabic name. vanille is الڤانيي (never الفانيليا), fraise الفريز (never الفراولة), mangue المانگ, parfum البارفان, chocolat الشكلاط, chargeur الشارجور (never الشاحن). Use ڤ for v, پ for p and گ for a hard g. Brand names and initials too, as they sound.
- But keep the Moroccan word where there is one: الريحة, النعناع, الخزامة, العسل, اللوز, الحناء, القهوة. A lemon is السيترون or الحامض: الليمون is an orange in Morocco. Orange blossom is الزهر.
- Care words: الحبوب, الحمورية, الطبايع, البشرة, الزيوت, كيرطب, كينقي, كيهدن, كينقص. Skin oil is الزيوت (ليدام is cooking fat), dark spots are الطبايع (never التبقعات), radiance is كينور الوجه (never الإشراق), less visible wrinkles are كيخلي التجاعيد الصغار يبانو قل (never مظهر). A tub, box or jar is العلبة, a bottle القرعة.
DO NOT:
- Use formal Arabic (هذا, الذي, سوف, لأن, جدا, يحتوي, لذلك, أنت) or another dialect (مش, شو, كتير, عشان, كمان, وين, بس).
- Start a present verb without كـ (say كيعطيك, not يعطيك), except after باش, غادي, خاص, يقدر, بغا, ممكن.
- Name two benefits, ingredients or features in a row: keep the one that answers the hook.
- Put two long or technical words side by side: one ingredient at most, with an easy word around it.
- Write digits, signs, Latin letters, vowel marks, brackets, dashes, dots in a row or emoji.
- Say the speaker's own past (جربت, شريت, عييت, كنت), or that something is new or changed, or a dose or price the shop did not write.
- Say المنتج: name the thing (هاد السيروم).
- Repeat a word to fill time, or use ولكن more than once.
- Pad to reach the word count, or close on an empty tail (وصافي, دغيا وصافي). Every clause says something new: another moment from their day, what they feel, when they use it.
- Leave a loose word or half a sentence after the last mark (عرفتي؟, زعما؟, قبل الكريم ديالك). The last words are a full sentence that lands.
- Write a sentence that means nothing when read alone, or give a thing a verb it cannot do (a flavour does not drink).
Tone and rhythm to match (never copy the words or facts). The first is a whole 6 second video, the others fill 10 seconds:
  "واش أتاي ديالك كيبرد دغيا؟ هاد الكاس كيخليه سخون حتى تكملو."
  "واش أتاي ديالك ديما كيبرد قبل ما تكملو؟ هاد الكاس كتعمرو مع الفطور، وملي كترجع ليه من بعد كتلقاه باقي سخون. صافي، هادا ديال المكتب."
  "علاش الكوزينة ديما مخربقة؟ حيت كلشي مخلط وما كتلقى والو فبلاصتو، وهاد العلبة كتجمع ليك كلشي، غير حلها وخود اللي بغيتي بلا ما تقلب."
  "هاد الجاكيط، نلبسوها بالكحل ولا بالبيج؟ شوفي، غير قلبيها وكترجع لون آخر، جوج جاكيطات فوحدة. نتي شنو تختاري، الكحل ولا البيج؟"`;
