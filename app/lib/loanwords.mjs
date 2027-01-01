// French words Moroccans really use, kept as French and spelled the way they are said. Pure data and rules, like darija.mjs.
// A voice given "الفانيليا" says news Arabic; a Moroccan says "vanille". The prompt also tells the voice the French word.

/** [the French word, how it is written here, other spellings of the same word, other names it has in a shop's text]. */
const LIST = [
  // flavours and food
  ['vanille', 'ڤانيي', 'فانيليا فانيلا فانيلة ڤانيلا ڤانيليا لافاني لاڤاني ڤاني', 'vanilla'],
  ['citron', 'سيترون', 'سيطرون ستيرون', 'lemon'],
  ['mangue', 'مانگ', 'مانجو مانجا مانغو مانغا مانگو مانگا مانقو', 'mango'],
  ['fraise', 'فريز', 'فريزة', 'strawberry|strawberries'],
  ['framboise', 'فرامبواز', 'فرومبواز', 'raspberry|raspberries'],
  ['banane', 'بنان', 'بانان', 'banana'],
  ['coco', 'كوكو', '', 'coconut|noix de coco'],
  ['pistache', 'بيسطاش', 'بيستاش بيستاشيو', 'pistachio'],
  ['noisette', 'نوازيت', 'نوازات', 'hazelnut'],
  ['caramel', 'كاراميل', 'كراميل كرميل', ''],
  ['chocolat', 'شكلاط', 'شوكولاتة شوكولاته شوكولا شيكولاتة شوكولاطة شوكولات', 'chocolate'],
  ['ananas', 'أناناس', 'اناناس', 'pineapple'],
  ['protéine', 'بروتين', 'بروتيين', 'proteine|protein'],
  ['créatine', 'كرياتين', 'كرياتيين', 'creatine'],
  // scent and care
  ['parfum', 'بارفان', 'برفان بارفام بارفيوم برفيوم بيرفيوم', 'perfume|parfume'],
  ['sérum', 'سيروم', 'سيرم سيرام', 'serum'],
  ['crème', 'كريم', '', 'creme|cream'],
  ['masque', 'ماسك', '', 'mask'],
  ['lotion', 'لوسيون', 'لوشن', ''],
  ['shampoing', 'شامبوان', 'شامبو شمبوان', 'shampoo|shampooing'],
  ['maquillage', 'ماكياج', 'مكياج ميكاب', 'makeup|make-up'],
  ['mascara', 'ماسكارا', 'مسكارا', ''],
  ['vernis', 'ڤيرني', 'فيرني', 'nail polish'],
  ['spray', 'سبراي', 'اسبراي', ''],
  ['vitamine', 'ڤيتامين', 'فيتامين', 'vitamin'],
  ['acide hyaluronique', 'أسيد هيالورونيك', '', 'hyaluronic acid'],
  ['niacinamide', 'نياسيناميد', 'نيسيناميد نياسينامايد', ''],
  ['rétinol', 'ريتينول', 'رتينول', 'retinol'],
  ['collagène', 'كولاجين', 'كولاجان', 'collagene|collagen'],
  ['kératine', 'كيراتين', '', 'keratine|keratin'],
  // clothes, bags, devices
  ['t-shirt', 'تيشورت', 'تيشيرت تيشرت', 'tshirt|tee-shirt|tee shirt'],
  ['casquette', 'كاسكيط', 'كاسكيت', 'baseball cap'],
  ['veste', 'ڤيست', 'فيست', 'jacket'],
  ['bracelet', 'براسلي', '', ''],
  ['chargeur', 'شارجور', 'شارجر', 'charger'],
  ['batterie', 'باتري', 'باطري', 'battery'],
  ['téléphone', 'تيليفون', 'تلفون تليفون', 'telephone|phone'],
  ['qualité', 'كاليتي', 'كواليتي', 'qualite|quality'],
].map(([fr, ar, same, names]) => ({ fr, ar, same: same.split(' ').filter(Boolean), names: [fr, ...names.split('|').filter(Boolean)] }));

/** News-Arabic names of things a Moroccan calls by another word: the writer is asked, because the sentence around may change. */
export const NEWS = {
  فراولة: 'الفريز (fraise)', موز: 'البنان (banane)', فستق: 'البيسطاش (pistache)', بندق: 'النوازيت (noisette)',
  شاحن: 'الشارجور (chargeur)', بطارية: 'الباتري (batterie)', هاتف: 'التيليفون (téléphone)', قبعة: 'الكاسكيط (casquette)', مصل: 'السيروم (sérum)', حقيبة: 'الصاك (sac)',
};

const plainLatin = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const LATIN = new Map(LIST.flatMap((w) => w.names.map((n) => [plainLatin(n), w])));
const SPELLED = new Map(LIST.flatMap((w) => w.same.map((s) => [s, w.ar])));
// و ف, then ب ك ل, then the article. A word is only matched whole behind them.
const BEFORE = '(?<![\\p{L}\\p{M}])([وف]?(?:[بكف]?ال|لل|[بلكف])?)';
const either = (list) => [...list].sort((a, b) => b.length - a.length).join('|');
const VARIANT = new RegExp(`${BEFORE}(${either(SPELLED.keys())})(?![\\p{L}\\p{M}])`, 'gu');
const SAID = new RegExp(`${BEFORE}(${either(LIST.map((w) => w.ar))})(?![\\p{L}\\p{M}])`, 'gu');
const NEWS_WORD = new RegExp(`${BEFORE}(${either(Object.keys(NEWS))})(?![\\p{L}\\p{M}])`, 'gu');
// Latin words next to each other are one name ("Crème de la Mer"): changed only when every word of it is known.
const RUN = /\p{Script=Latin}[\p{Script=Latin}\p{M}'’-]*(?: +\p{Script=Latin}[\p{Script=Latin}\p{M}'’-]*)*/gu;
const ARTICLE = /^(?:(?:la|le|les|the|du|de la)\s+|(?:l|d)['’])/i;

/** One spelling for each French word, in Arabic letters, whichever way it was written. `own` is the product's name: a brand stays. */
export function keepFrench(line, own = '') {
  const brand = plainLatin(own);
  return String(line)
    .replace(RUN, (run) => {
      const article = ARTICLE.exec(run)?.[0] ?? '', key = plainLatin(run.slice(article.length));
      const word = LATIN.get(key);
      // A word of a longer name is the brand only when the name is written out; alone it is the everyday word.
      return word && !(brand.includes(' ') && brand === plainLatin(run)) ? `${article ? 'ال' : ''}${word.ar}` : run;
    })
    .replace(VARIANT, (_, before, w) => before + SPELLED.get(w));
}

/** The French words heard in a line, as they are written there: [{ ar, fr }], each once. */
export function frenchIn(line) {
  const found = new Set([...String(line).matchAll(SAID)].map((m) => m[2]));
  return LIST.filter((w) => found.has(w.ar)).map(({ ar, fr }) => ({ ar, fr }));
}

/** The words of this shop's text that have a French name in Morocco, for the writer. */
export function frenchFor(text) {
  const flat = ` ${plainLatin(String(text)).replace(/[^\p{L}\p{N}'-]+/gu, ' ')} `, known = new Set(frenchIn(keepFrench(text)).map((w) => w.ar));
  return LIST.filter((w) => known.has(w.ar) || w.names.some((n) => flat.includes(` ${plainLatin(n)} `) || flat.includes(` ${plainLatin(n)}s `))).map(({ ar, fr }) => ({ ar, fr }));
}

/** News-Arabic nouns in a line, as [word, what Moroccans say]. */
export const newsIn = (line) => [...new Map([...String(line).matchAll(NEWS_WORD)].map((m) => [m[2], NEWS[m[2]]]))];
