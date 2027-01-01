// A new invented adult for every job, on a sheet of three views: front from the shoulders down, back, large face.
// The face is on the sheet once, large, so the video model has one face to copy and not a small second one.
// Code writes the prompt, not an agent, so the people really differ and every sheet has the same layout.
import { randomInt } from 'node:crypto';
import { PHOTO_LOOK } from './core.mjs';

/** Where everyone who is drawn comes from. The shop's words choose the rest. */
export const ORIGIN = 'Mediterranean North African';

const COMMON = {
  skin: ['light olive skin', 'light beige skin with a few freckles', 'olive skin', 'warm golden skin', 'tan sun-touched skin', 'warm light-brown skin'],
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
    casual: ['an oversized cream knit sweater, straight blue jeans, white sneakers', 'a plain black T-shirt, light wash jeans, white sneakers', 'a mustard hooded sweatshirt, black straight trousers, grey sneakers', 'a washed denim shirt over a white top, black jeans, white sneakers', 'a soft pink sweatshirt, grey joggers, white sneakers', 'a striped navy and white long-sleeved top, beige jeans, canvas shoes'],
    smart: ['a terracotta linen shirt, wide beige trousers, tan leather sandals', 'a navy ribbed top, a long khaki skirt, flat brown shoes', 'a white cotton blouse, high-waisted olive trousers, black flats'],
    traditional: ['an emerald Moroccan kaftan with simple braided trim, flat babouches', 'a plain ivory Moroccan djellaba with fine stitched edges, flat babouches'],
  },
};
const MAN = {
  hair: ['short black hair with a clean fade', 'curly dark hair, medium on top', 'close-cropped hair', 'wavy brown hair pushed back', 'shoulder-length dark hair tied back', 'short salt-and-pepper hair'],
  brows: ['thick straight brows', 'heavy dark brows', 'light relaxed brows'],
  beard: ['clean-shaven', 'light stubble', 'short boxed beard', 'full trimmed beard', 'moustache and stubble'],
  outfit: {
    casual: ['a plain black T-shirt, straight blue jeans, white sneakers', 'a grey hooded sweatshirt, black joggers, grey sneakers', 'an olive overshirt over a white T-shirt, dark trousers, brown boots', 'a washed denim shirt, black jeans, white sneakers', 'a burgundy sweatshirt, beige trousers, white sneakers', 'a striped navy and white long-sleeved top, blue jeans, canvas shoes'],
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
  // Only text counts: a request body can hold an object that throws when turned into a string.
  .filter(([k, list]) => typeof input?.[k] === 'string' && Object.hasOwn(list, input[k]))
  .map(([k]) => [k, input[k]]));

const word = (list) => new RegExp(`(^|[^\\p{L}])(${list})($|[^\\p{L}])`, 'iu');
const AR = '(?:وال|بال|فال|لل|ال|و|ب|ل)?'; // Arabic writes "the" and "and" onto the word
const SAYS_MAN = word(`man|male|guy|boy|gentleman|grandfather|beard(?:ed)?|homme|garçon|barbe|grand-père|${AR}(?:رجل|راجل|ولد|لحية)`);
const SAYS_WOMAN = word(`woman|female|girl|lady|grandmother|hijab(?:i)?|femme|fille|dame|grand-mère|voilée|${AR}(?:امرأة|مرأة|مرا|بنت|محجبة)`);
const COVERED = /hijab|\bveil|voile|حجاب|محجبة/i;
const SAYS_CHILD = word("lycéen(?:ne)?s?|collégien(?:ne)?s?|écoli[eè]re?s?|high[- ]school(?:er)?s?|child|children|kids?|bab(?:y|ies)|toddlers?|infants?|newborns?|pre-?teens?|teens?|teen-?age(?:rs?|d)?|boys?|school-?(?:boys?|girls?)|(?:little|young|small) girls?|minors?|underage|enfants?|bébés?|ados?|adolescente?s?|gamine?s?|(?:\\d(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)[- ]graders?|fillettes?|garçons?|petite? (?:fille|garçon)|jeune (?:fille|garçon)|طفل|طفلة|طفلين|أطفال|اطفال|دراري|رضيع|صبي|صبية|مراهق|مراهقة|مراهقين|(?:بنت|ولد|بنيتة|وليد) (?:صغير|صغيرة)|بنيتة|دري صغير");
// Words about who a product is for, or about an adult's own family, put no child in the picture.
const NOT_IN_FRAME = /\bbaby[- ](?:blue|pink)\b|\bminor(?=\s+(?:scratch|flaw|defect|issue|detail))|\b(?:for|pour)\s+(?:(?:your|the|les|vos|des)\s+)?(?:kids?|children|bab(?:y|ies)|enfants?|bébés?)\b|\b(?:mother|father|mum|mom|dad|parent|mère|père|maman|papa)\s+(?:of|de|d')\s*(?:\w+\s+)?(?:kids?|children|child|bab(?:y|ies)|enfants?)\b|(?:ل|لل)(?:أ|ا)?طفال/giu;
const YOUNG_IN_WORDS = /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)[- ]years?[- ]old\b|\baged? (?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b|(?<!(?:depuis|pendant|il y a)\s)\b(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|dix-sept|dix-huit|dix-neuf) ans\b/i;
const latinDigits = (s) => String(s ?? '').replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x660);
const MOSTLY_WOMEN = /earring|necklace|bracelet|jewel|lipstick|make-?up|mascara|serum|dress|handbag|boucles? d|collier|maquillage|\brobe\b|sac à main/i;
const MOSTLY_MEN = /\bbeard\b|\bbarbe\b|for men\b|pour homme/i;
const AT_EAR_OR_NECK = /earring|creole|\bstuds?\b|\bhoops?\b|necklace|pendant|choker|boucles? d|collier|pendentif|أقراط|حلق|قلادة/i;
// How long a shop has been open, a warranty or an anniversary is nobody's age.
const AGE_SAID = /\b(?:aged?|âgée? de)\s*:?\s*(\d{1,2})\b|(?<!\d)(\d{1,2})\s*[- ]?(?:(?:years?|yrs?)[- ]old\b|yr\b|y\/?o\b|سنة|عام)|(?<!\b(?:for|depuis|il y a|pendant|over|since|after)\s)(?<!\d)(\d{1,2})\s*[- ]?(?:years?\b(?!\s+(?:of|in|anniversary|warranty|guarantee|experience)\b)|ans\b(?!\s+(?:d['e]|garantie)))/i;
// "a girl of 12", "her daughter, 9": an age with no word for years.
const AGE_AFTER = /\b(?:girl|daughter|son|niece|nephew|fille|fils)(?:\s+(?:of|de)|,)\s+(\d{1,2})\b(?!\s*(?:cm|mm|m|g|kg|%|s|sec\w*|x)\b)/i;
const BORN = /\b(?:born|née?)\s+(?:in|en)\s+(\d{4})\b/i;
const ageIn = (m) => m && Number(m[1] ?? m[2] ?? m[3]);
const DECADES = { twenties: '20s', thirties: '30s', forties: '40s', fifties: '50s', sixties: '50s', vingtaine: '20s', trentaine: '30s', quarantaine: '40s', cinquantaine: '50s' };
// A random detail is left out when the shop's own words already settle it.
const SAID = {
  hair: /\bhair|cheveux|hijab|\bveil|voile|شعر|حجاب|محجبة/i,
  beard: /beard|barbe|shave|stubble|moustache|لحية/i,
  // "porte" is also a door, and wearing the product is not a choice of clothes.
  clothes: /\bwear(?:s|ing)?\b(?!\s+(?:a |an |the )?(?:ring|necklace|bracelet|earrings?|pendant|product))|\bdress|shirt|jacket|kaftan|caftan|gandoura|djellaba|hoodie|sweater|\bporte (?:une? |des? |sa |son )(?:robe|chemise|caftan|djellaba|pull|veste|gandoura|t-shirt|costume|tenue)|habillé|لابس|قفطان|جلابة/i,
  skin: /\bskin\b|\bpeau\b|بشرة/i,
  eyes: /\beyes?\b|\byeux\b|عيني?ن/i,
  build: /\bbuild\b(?!ing)|slim|curvy|plus[- ]size|athletic|\btall\b|\bshort and\b|mince|ronde|نحيف/i,
};

/** Why the shop's words cannot be used, or ''. Only adults are ever drawn. */
export function refuseNote(note) {
  const said = latinDigits(note).replace(NOT_IN_FRAME, ' ');
  const age = AGE_SAID.exec(said), after = AGE_AFTER.exec(said), born = BORN.exec(said);
  return SAYS_CHILD.test(said) || YOUNG_IN_WORDS.test(said) || (age && ageIn(age) < 20) || (after && Number(after[1]) < 20) || (born && new Date().getFullYear() - Number(born[1]) < 20) ? 'The presenter must be an adult, 20 or older. Change "Who is in it?".' : '';
}

// "the kids' mug", "a children's book": whose product it is. "The baby's hand" is still a baby.
const FOR_CHILDREN = /\b(?:kids?|child(?:ren)?|bab(?:y|ies)|toddlers?)(?:['’]s?|s['’])\s+(?!(?:own|little|small|tiny|hands?|fingers?|face|head|hair|arms?|legs?|feet|foot|skin|eyes?|mouth|lips|body)\b)/gi;
/** Whether a picture or video prompt puts a child in the frame. Spoken words and the product's own name show nobody. */
export function showsChild(prompt, productName = '') {
  let seen = String(prompt ?? '').replace(/"[^"]*"/g, ' ').replace(FOR_CHILDREN, ' ');
  if (productName) seen = seen.toLowerCase().split(productName.toLowerCase()).join(' ');
  return Boolean(refuseNote(seen));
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
export function newPerson({ who = 'person', type = '', note = '', wish: asked = '', product = '', choices = {}, pick = (list) => list[randomInt(list.length)], age } = {}) {
  const c = cleanChoices(choices);
  // What was chosen wins, then the shop's own words, then what the product suggests.
  const named = (text) => (SAYS_WOMAN.test(text) ? 'woman' : SAYS_MAN.test(text) ? 'man' : null);
  const sex = c.sex ?? (c.head === 'hijab' ? 'woman' : named(note) ?? named(asked) ?? (MOSTLY_MEN.test(product) ? 'man' : MOSTLY_WOMEN.test(product) ? 'woman' : pick(['woman', 'man'])));
  const set = sex === 'woman' ? WOMAN : MAN;
  const said = AGE_SAID.exec(note), decade = AGES[c.age ?? DECADES[Object.keys(DECADES).find((d) => note.toLowerCase().includes(d))]];
  const years = !c.age && said ? Math.min(80, Math.max(20, ageIn(said)))
    : decade ? (age ?? (() => randomInt(...decade)))() : (age ?? (() => randomInt(20, 46)))();
  const skin = c.skin ? CHOICES.skin[c.skin] : SAID.skin.test(note) ? '' : pick(COMMON.skin);
  const words = note.trim().replace(/[\s.,;:]+$/, '');
  // A button the shop pressed is kept: words that say otherwise are passed on without claiming to win.
  const against = (c.sex === 'man' && named(words) === 'woman') || (c.sex === 'woman' && named(words) === 'man')
    || (c.head === 'hair' && COVERED.test(words)) || (c.head === 'hijab' && /\bhair|cheveux|شعر/i.test(words)) || (Boolean(c.outfit) && SAID.clothes.test(words));
  const wish = !words ? '' : ` The shop ${against ? `also says: ${words}. Where this differs from a detail above, keep the detail above.` : `asks for this, and it wins over any detail above except age and origin: ${words}.`} The person is an adult of 20 or older.`;
  const real = `${PHOTO_LOOK} Plain light wall behind. Natural skin with visible pores, fine hairs and small imperfections, real fabric weave and creases. Unretouched photograph, clean plain backdrop to every edge.`;

  if (who === 'hands') {
    const description = `Hands of a ${ORIGIN} adult ${sex} aged ${years}, ${[skin, NAILS[c.nails ?? 'natural']].filter(Boolean).join(', ')}, bare fingers and wrists.${wish}`;
    return { description, short: wish ? '' : `adult ${sex} of ${years}, ${NAILS[c.nails ?? 'natural']}`, prompt: `Photorealistic hand reference sheet, one wide image with three equal panels side by side showing the same two hands: top view, a relaxed holding grip, side view. ${description} Exactly two hands with five fingers each in every panel. ${real}` };
  }

  // A head cover would hide an earring or a chain, so it is drawn for those only when the shop asks.
  const veiled = !c.head && COVERED.test(asked);
  const covers = sex !== 'woman' || c.head === 'hair' ? [] : c.head === 'hijab' || veiled ? HIJABS : AT_EAR_OR_NECK.test(product) ? [] : HIJABS;
  const hair = SAID.hair.test(note) && !c.head ? '' : pick((c.head === 'hijab' || veiled) && sex === 'woman' ? HIJABS : [...set.hair, ...covers]);
  const unless = (key, value) => (SAID[key].test(note) ? '' : value());
  const look = [pick(COMMON.face), unless('eyes', () => pick(COMMON.eyes)), pick(set.brows), skin, hair,
    sex === 'man' ? unless('beard', () => pick(set.beard)) : '', pick(COMMON.mark), unless('build', () => pick(COMMON.build))].filter(Boolean).join(', ');
  const clothes = type === 'clothing_tryon' ? TRY_ON_BASE
    : c.outfit ? pick(set.outfit[c.outfit]) : SAID.clothes.test(note) ? '' : pick(Object.values(set.outfit).flat());
  const description = `Invented ${ORIGIN} adult ${sex} aged ${years}: ${look}. ${clothes ? `Wears ${clothes}. ` : ''}${COVERED.test(`${hair} ${words}`) && c.head !== 'hair' ? 'Bare wrists and fingers.' : 'Bare ears, neck, wrists and fingers.'} Resting face: calm, a hint of a smile.${wish}`;
  return {
    description,
    // What the video prompt says about them. With a wish from the shop the sheet alone speaks, so nothing disagrees.
    short: wish ? '' : [`adult ${sex} of ${years}`, hair, clothes && type !== 'clothing_tryon' ? `wearing ${clothes}` : ''].filter(Boolean).join(', '),
    prompt: `Photorealistic character reference sheet, one wide 16:9 image with three panels side by side of the same single person in the same clothes. Left panel, one quarter of the width: front view of the outfit, framed from the collar down to the shoes like a clothing photo, the top edge of the panel cropping the picture at the base of the neck, standing relaxed, arms at the sides. Second panel, one quarter of the width: full-body back view from the hair to the shoes, same pose. Right panel, half of the width: large close-up from the shoulders up, facing the camera, eyes to camera, slight closed-mouth smile; the only place where the face is seen. ${description} Not a celebrity or any real person. ${real}`,
  };
}
