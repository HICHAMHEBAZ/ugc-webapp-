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
const WOMAN = {
  hair: ['long straight black hair, middle parting', 'shoulder-length wavy dark brown hair', 'thick curly black hair to the shoulders', 'chestnut hair in a loose low bun', 'short dark bob tucked behind one ear', 'long wavy hair with copper-brown ends', 'a plain sand-coloured hijab', 'a deep green hijab, loosely draped'],
  brows: ['full dark brows', 'fine arched brows', 'straight soft brows'],
  clothes: ['an oversized cream knit sweater, straight blue jeans, white sneakers', 'a terracotta linen shirt, wide beige trousers, tan leather sandals', 'a plain black T-shirt, light wash jeans, white sneakers', 'an emerald Moroccan kaftan with simple braided trim, flat babouches', 'a navy ribbed top, a long khaki skirt, flat brown shoes', 'a mustard hooded sweatshirt, black straight trousers, grey sneakers', 'a white cotton blouse, high-waisted olive trousers, black flats'],
};
const MAN = {
  hair: ['short black hair with a clean fade', 'curly dark hair, medium on top', 'close-cropped hair', 'wavy brown hair pushed back', 'shoulder-length dark hair tied back', 'short salt-and-pepper hair'],
  brows: ['thick straight brows', 'heavy dark brows', 'light relaxed brows'],
  beard: ['clean-shaven', 'light stubble', 'short boxed beard', 'full trimmed beard', 'moustache and stubble'],
  clothes: ['a plain black T-shirt, straight blue jeans, white sneakers', 'an olive overshirt over a white T-shirt, dark trousers, brown boots', 'a grey hooded sweatshirt, black joggers, grey sneakers', 'a white linen shirt with rolled sleeves, beige chinos, tan loafers', 'a navy crew-neck sweater, stone chinos, white sneakers', 'a sand-coloured Moroccan gandoura, yellow babouches'],
};

const SAYS_MAN = /(^|[^\p{L}])(man|male|guy|boy|homme|garçon|رجل|راجل|ولد)($|[^\p{L}])/iu;
const SAYS_WOMAN = /(^|[^\p{L}])(woman|female|girl|lady|femme|fille|امرأة|مرا|بنت)($|[^\p{L}])/iu;
const MOSTLY_WOMEN = /earring|necklace|bracelet|jewel|lipstick|make-?up|mascara|serum|dress|handbag|boucles? d|collier|maquillage|\brobe\b|sac à main/i;
const MOSTLY_MEN = /\bbeard\b|\bbarbe\b|for men\b|pour homme/i;

/** `pick` is replaceable so tests can repeat a choice. */
export function newPerson({ who = 'person', note = '', product = '', pick = (list) => list[randomInt(list.length)], age = () => randomInt(20, 46) } = {}) {
  // The shop's own words win; then what the product suggests; otherwise either.
  const sex = SAYS_WOMAN.test(note) ? 'woman' : SAYS_MAN.test(note) ? 'man' : MOSTLY_MEN.test(product) ? 'man' : MOSTLY_WOMEN.test(product) ? 'woman' : pick(['woman', 'man']);
  const set = sex === 'woman' ? WOMAN : MAN;
  const years = age();
  const skin = pick(COMMON.skin);
  const wish = note.trim() ? ` The shop asks for this, and it wins over any detail above: ${note.trim()}. Still an adult.` : '';
  const real = 'Real photograph, 85 mm lens, soft even studio light, seamless medium neutral grey backdrop. Natural skin with visible pores, fine hairs and small imperfections, real fabric weave and creases. No retouching, no plastic or painted look, no text, no labels, no borders, no watermark.';

  if (who === 'hands') {
    const description = `Hands of an adult ${sex} aged ${years}, ${skin}, short natural nails, no rings, bracelets or watch.${wish}`;
    return { description, prompt: `Photorealistic hand reference sheet, one wide image with three equal panels side by side showing the same two hands: top view, a relaxed holding grip, side view. ${description} Exactly two hands with five fingers each in every panel. ${real}` };
  }

  const look = [pick(COMMON.face), pick(COMMON.eyes), pick(set.brows), skin, pick(set.hair), ...(sex === 'man' ? [pick(set.beard)] : []), pick(COMMON.mark), pick(COMMON.build)].join(', ');
  const description = `Invented adult ${sex} aged ${years}: ${look}. Wears ${pick(set.clothes)}. No earrings, necklace, bracelet, rings or watch, so only the product is ever worn or shown. Resting face: calm, a hint of a smile.${wish}`;
  return {
    description,
    prompt: `Photorealistic character reference sheet, one wide 16:9 image with three panels side by side of the same single person in the same clothes. Left panel, one quarter of the width: full-body front view, whole head and shoes in frame, standing relaxed, arms at the sides. Second panel, one quarter of the width: full-body back view, same pose. Right panel, half of the width: large head-and-shoulders portrait facing the camera, eyes to camera, slight closed-mouth smile. ${description} Not a celebrity or any real person. ${real}`,
  };
}
