// A new invented adult for every job, on a sheet laid out like the first presenter's: front, back, large face.
// Code writes the prompt, not an agent, so the people really differ and every sheet has the same layout.
import { randomInt } from 'node:crypto';

const COMMON = {
  skin: ['fair skin with freckles', 'light olive skin', 'warm medium skin', 'tan sun-touched skin', 'medium-brown skin', 'deep brown skin'],
  eyes: ['dark brown eyes', 'light brown eyes', 'hazel eyes', 'green-brown eyes', 'deep-set black-brown eyes'],
  face: ['oval face, straight nose', 'round face with full cheeks', 'square jaw, broad nose', 'long face with high cheekbones', 'heart-shaped face with a small chin', 'strong nose with a slight bump, wide mouth'],
  mark: ['a small mole on one cheek', 'slightly uneven front teeth', 'a few blemishes on the forehead', 'soft under-eye shadows', 'a beauty mark above the lip', 'one dimple deeper than the other'],
  build: ['slim build', 'average build', 'athletic build', 'fuller figure', 'tall and lean', 'short and sturdy'],
};
const HIJABS = ['a plain sand-coloured hijab', 'a deep green hijab, loosely draped'];
const WOMAN = {
  hair: ['long straight black hair, middle parting', 'shoulder-length wavy dark brown hair', 'thick curly black hair to the shoulders', 'chestnut hair in a loose low bun', 'short dark bob tucked behind one ear', 'long wavy hair with copper-brown ends'],
  brows: ['full dark brows', 'fine arched brows', 'straight soft brows'],
  outfit: {
    casual: ['an oversized cream knit sweater, straight blue jeans, white sneakers', 'a plain black T-shirt, light wash jeans, white sneakers', 'a mustard hooded sweatshirt, black straight trousers, grey sneakers'],
    smart: ['a terracotta linen shirt, wide beige trousers, tan leather sandals', 'a navy ribbed top, a long khaki skirt, flat brown shoes', 'a white cotton blouse, high-waisted olive trousers, black flats'],
    traditional: ['an emerald Moroccan kaftan with simple braided trim, flat babouches', 'a plain ivory Moroccan djellaba with fine stitched edges, flat babouches'],
  },
};
const MAN = {
  hair: ['short black hair with a clean fade', 'curly dark hair, medium on top', 'close-cropped hair', 'wavy brown hair pushed back', 'shoulder-length dark hair tied back', 'short salt-and-pepper hair'],
  brows: ['thick straight brows', 'heavy dark brows', 'light relaxed brows'],
  beard: ['clean-shaven', 'light stubble', 'short boxed beard', 'full trimmed beard', 'moustache and stubble'],
  outfit: {
    casual: ['a plain black T-shirt, straight blue jeans, white sneakers', 'a grey hooded sweatshirt, black joggers, grey sneakers', 'an olive overshirt over a white T-shirt, dark trousers, brown boots'],
    smart: ['a white linen shirt with rolled sleeves, beige chinos, tan loafers', 'a navy crew-neck sweater, stone chinos, white sneakers'],
    traditional: ['a sand-coloured Moroccan gandoura, yellow babouches', 'a plain grey Moroccan djellaba, tan babouches'],
  },
};
// For a try-on the garment is the product, so the sheet wears the plainest thing that will not compete with it.
const TRY_ON_BASE = 'a plain fitted white T-shirt, plain light grey trousers and plain white sneakers';

/** What the shop may choose. Anything else, or nothing, means Auto. */
export const CHOICES = {
  sex: { woman: 'Woman', man: 'Man' },
  age: { '20s': '20s', '30s': '30s', '40s': '40s', '50s': '50 and over' },
  skin: Object.fromEntries(COMMON.skin.map((s, i) => [`s${i + 1}`, s])),
  head: { hair: 'Hair', hijab: 'Hijab' },
  outfit: { casual: 'Casual', smart: 'Smart', traditional: 'Traditional Moroccan' },
  nails: { natural: 'Natural', polished: 'Polished' },
  place: { kitchen: 'Kitchen', bathroom: 'Bathroom', bedroom: 'Bedroom', shop: 'Shop', workshop: 'Workshop' },
};
const AGES = { '20s': [20, 30], '30s': [30, 40], '40s': [40, 50], '50s': [50, 66] };
const NAILS = { natural: 'short natural nails', polished: 'short neatly polished nails in a soft neutral shade' };

/** Keeps only known choices. */
export const cleanChoices = (input) => Object.fromEntries(Object.entries(CHOICES)
  .filter(([k, list]) => Object.hasOwn(list, String(input?.[k] ?? '')))
  .map(([k]) => [k, String(input[k])]));

const word = (list) => new RegExp(`(^|[^\\p{L}])(${list})($|[^\\p{L}])`, 'iu');
const SAYS_MAN = word('man|male|guy|boy|homme|garçon|رجل|راجل|ولد');
const SAYS_WOMAN = word('woman|female|girl|lady|femme|fille|امرأة|مرا|بنت');
const SAYS_CHILD = word("child|children|kids?|bab(?:y|ies)|toddlers?|infants?|newborns?|pre-?teens?|teens?|teen-?age(?:rs?|d)?|boys?|school-?(?:boys?|girls?)|(?:little|young|small) girls?|minors?|underage|enfants?|bébés?|ados?|adolescente?s?|gamine?s?|fillettes?|garçons?|petite? (?:fille|garçon)|jeune (?:fille|garçon)|طفل|طفلة|طفلين|أطفال|اطفال|دراري|رضيع|صبي|صبية|مراهق|مراهقة|مراهقين|(?:بنت|ولد|بنيتة|وليد) (?:صغير|صغيرة)|بنيتة|دري صغير");
// Words about who a product is for, or about an adult's own family, put no child in the picture.
const NOT_IN_FRAME = /\b(?:for|pour)\s+(?:(?:your|the|les|vos|des)\s+)?(?:kids?|children|bab(?:y|ies)|enfants?|bébés?)\b|\b(?:mother|father|mum|mom|dad|parent|mère|père|maman|papa)\s+(?:of|de|d')\s*(?:\w+\s+)?(?:kids?|children|child|bab(?:y|ies)|enfants?)\b|(?:ل|لل)(?:أ|ا)?طفال/giu;
const YOUNG_IN_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)[- ]years?[- ]old\b|(?<!(?:depuis|pendant)\s)\b(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|dix-sept|dix-huit|dix-neuf) ans\b/i;
const latinDigits = (s) => String(s ?? '').replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660);
const MOSTLY_WOMEN = /earring|necklace|bracelet|jewel|lipstick|make-?up|mascara|serum|dress|handbag|boucles? d|collier|maquillage|\brobe\b|sac à main/i;
const MOSTLY_MEN = /\bbeard\b|\bbarbe\b|for men\b|pour homme/i;
const AT_EAR_OR_NECK = /earring|creole|\bstuds?\b|\bhoops?\b|necklace|pendant|choker|boucles? d|collier|pendentif|أقراط|حلق|قلادة/i;
const AGE_SAID = /\b(?:aged?|âgée? de)\s*(\d{1,2})\b|(?<!\d)(\d{1,2})\s*[- ]?(?:years?[- ]old|years?\b(?!\s+(?:of|in)\b)|yo\b|ans\b(?!\s+d['e])|سنة|عام)/i;
const DECADES = { twenties: '20s', thirties: '30s', forties: '40s', fifties: '50s', sixties: '50s', vingtaine: '20s', trentaine: '30s', quarantaine: '40s', cinquantaine: '50s' };
// A random detail is left out when the shop's own words already settle it.
const SAID = {
  hair: /hair|cheveux|hijab|veil|voile|شعر|حجاب/i,
  beard: /beard|barbe|shave|stubble|moustache|لحية/i,
  clothes: /wear|dress|shirt|jacket|kaftan|caftan|gandoura|djellaba|hoodie|sweater|porte|habillé|لابس|قفطان|جلابة/i,
  skin: /\bskin\b|\bpeau\b|بشرة/i,
  eyes: /\beyes?\b|\byeux\b|عيني?ن/i,
  build: /\bbuild\b|slim|curvy|plus[- ]size|athletic|\btall\b|\bshort and\b|mince|ronde|نحيف/i,
};

/** Why the shop's words cannot be used, or ''. Only adults are ever drawn. */
export function refuseNote(note) {
  const said = latinDigits(note).replace(NOT_IN_FRAME, ' ');
  const age = AGE_SAID.exec(said);
  return SAYS_CHILD.test(said) || YOUNG_IN_WORDS.test(said) || (age && Number(age[1] ?? age[2]) < 20) ? 'The presenter must be an adult, 20 or older. Change "Who is in it?".' : '';
}

/** The choices as a sentence, for the sheet agent when a model photo is attached. */
export function choiceWords(choices, type) {
  const c = cleanChoices(choices);
  return [
    c.sex && `a ${c.sex}`, c.age && `aged ${c.age === '50s' ? '50 or over' : `in their ${c.age}`}`, c.skin && CHOICES.skin[c.skin],
    c.head === 'hijab' && 'wearing a plain hijab', c.head === 'hair' && 'hair uncovered',
    type === 'clothing_tryon' ? `wearing ${TRY_ON_BASE}` : c.outfit && `${CHOICES.outfit[c.outfit].toLowerCase()} clothes`,
    c.nails && NAILS[c.nails],
  ].filter(Boolean).join(', ');
}

/** `pick` is replaceable so tests can repeat a choice. */
export function newPerson({ who = 'person', type = '', note = '', product = '', choices = {}, pick = (list) => list[randomInt(list.length)], age } = {}) {
  const c = cleanChoices(choices);
  // What was chosen wins, then the shop's own words, then what the product suggests.
  const sex = c.sex ?? (SAYS_WOMAN.test(note) ? 'woman' : SAYS_MAN.test(note) ? 'man' : MOSTLY_MEN.test(product) ? 'man' : MOSTLY_WOMEN.test(product) ? 'woman' : pick(['woman', 'man']));
  const set = sex === 'woman' ? WOMAN : MAN;
  const said = AGE_SAID.exec(note), decade = AGES[c.age ?? DECADES[Object.keys(DECADES).find((d) => note.toLowerCase().includes(d))]];
  const years = !c.age && said ? Math.min(80, Math.max(20, Number(said[1] ?? said[2])))
    : decade ? (age ?? (() => randomInt(...decade)))() : (age ?? (() => randomInt(20, 46)))();
  const skin = c.skin ? CHOICES.skin[c.skin] : SAID.skin.test(note) ? '' : pick(COMMON.skin);
  const wish = note.trim() ? ` The shop asks for this, and it wins over any detail above except age: ${note.trim()}. The person is an adult of 20 or older.` : '';
  const real = 'Real photograph, 85 mm lens, soft even light, seamless medium neutral grey backdrop. Natural skin with visible pores, fine hairs and small imperfections, real fabric weave and creases. No retouching, no plastic or painted look, no text, no labels, no borders, no watermark.';

  if (who === 'hands') {
    const description = `Hands of an adult ${sex} aged ${years}, ${[skin, NAILS[c.nails ?? 'natural']].filter(Boolean).join(', ')}, bare fingers and wrists.${wish}`;
    return { description, prompt: `Photorealistic hand reference sheet, one wide image with three equal panels side by side showing the same two hands: top view, a relaxed holding grip, side view. ${description} Exactly two hands with five fingers each in every panel. ${real}` };
  }

  // A head cover would hide an earring or a chain, so it is drawn for those only when the shop asks.
  const covers = sex !== 'woman' || c.head === 'hair' ? [] : c.head === 'hijab' ? HIJABS : AT_EAR_OR_NECK.test(product) ? [] : HIJABS;
  const hair = SAID.hair.test(note) && !c.head ? '' : pick(c.head === 'hijab' && sex === 'woman' ? HIJABS : [...set.hair, ...covers]);
  const unless = (key, value) => (SAID[key].test(note) ? '' : value());
  const look = [pick(COMMON.face), unless('eyes', () => pick(COMMON.eyes)), pick(set.brows), skin, hair,
    sex === 'man' ? unless('beard', () => pick(set.beard)) : '', pick(COMMON.mark), unless('build', () => pick(COMMON.build))].filter(Boolean).join(', ');
  const clothes = type === 'clothing_tryon' ? TRY_ON_BASE
    : c.outfit ? pick(set.outfit[c.outfit]) : SAID.clothes.test(note) ? '' : pick(Object.values(set.outfit).flat());
  const description = `Invented adult ${sex} aged ${years}: ${look}. ${clothes ? `Wears ${clothes}. ` : ''}Bare ears, neck, wrists and fingers. Resting face: calm, a hint of a smile.${wish}`;
  return {
    description,
    prompt: `Photorealistic character reference sheet, one wide 16:9 image with three panels side by side of the same single person in the same clothes. Left panel, one quarter of the width: full-body front view, whole head and shoes in frame, standing relaxed, arms at the sides. Second panel, one quarter of the width: full-body back view, same pose. Right panel, half of the width: large head-and-shoulders portrait facing the camera, eyes to camera, slight closed-mouth smile. ${description} Not a celebrity or any real person. ${real}`,
  };
}
