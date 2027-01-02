// The usage card: where this product goes, how it is used and what the photo holds. The reader fills it from the photo and
// the shop's text, a person can correct it, and every later worker and check gets the same card. The format says how a
// video is filmed; this card says what is done with the product, and it wins.
import { fit } from './core.mjs';
import { text } from './input.mjs';

/** Where a product is used: the words shown to the shop and given to every worker. */
export const AREAS = {
  hair: 'On the hair or scalp', face: 'On the face', lips: 'On the lips', eyes: 'On the eyes, lashes or brows', hands: 'On the hands or nails', body: 'On the body or skin',
  scent: 'Sprayed on the neck, wrists or clothes', mouth: 'Eaten or drunk', worn: 'Worn or carried', home: 'On an object, a surface or food', none: 'Only held, shown or put in its place',
};
/** Used on the body: then the proof is filmed where it goes, not only in the hand. */
export const onBody = (area) => ['hair', 'face', 'lips', 'eyes', 'hands', 'body', 'scent', 'mouth'].includes(area);

// Only when the reader did not say. The name comes first: a description names many things.
const KNOWN = [
  ['hair', /shampoo|conditioner|\bhair\b|scalp|beard|cheveux|capillaire|شعر|شامبو/i], ['lips', /lip ?(stick|balm|gloss|liner|oil|tint)|rouge à lèvres|حمر الشفاه|عكر/i],
  ['scent', /perfume|parfum|cologne|eau de|body mist|عطر|بارفان/i], ['eyes', /mascara|eye ?liner|kohl|eye ?shadow|khôl|كحل/i], ['hands', /hand cream|nail (polish|oil)|vernis/i],
  ['face', /face|facial|visage|sunscreen|azelaic|niacinamide|retinol|serum|sérum|الوجه/i], ['body', /body (lotion|oil|butter|scrub|cream)|lait corporel/i],
];
const guessArea = (product) => [product.name, product.description].map((v) => KNOWN.find(([, re]) => re.test(v ?? ''))?.[0]).find(Boolean);
const BY_TYPE = { food_taste: 'mouth', clothing_tryon: 'worn', jewelry: 'worn', bags_shoes: 'worn', home_demo: 'home' };

/** A card with only the known fields, each cut at a whole word. */
export function cleanUsage(input, job = {}) {
  const u = input && typeof input === 'object' ? input : {}, part = (v, max) => fit(text(v, max * 4).replace(/["{}\[\]]/g, ''), max);
  const area = Object.hasOwn(AREAS, u.area) ? u.area : guessArea(job.product ?? {}) ?? BY_TYPE[job.type] ?? 'none';
  const items = (Array.isArray(u.items) ? u.items : []).map((i) => part(i, 140)).filter(Boolean).slice(0, 6);
  const card = { area, how: part(u.how, 240), act: part(u.act, 120).replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase()), never: part(u.never, 160), items: items.length > 1 ? items : [], stated: u.stated === true };
  // An action in the wrong place would be filmed when no planner answers.
  if (wrongPlace(card.area, card.act)) card.act = '';
  return card;
}
/** The card of this job. Jobs read before there was one, and products that could not be read, get what the name tells. */
export const usageOf = (job) => job.product?.usage ?? cleanUsage(null, job);

/** How one thing of a pack is named in a shot. */
const nameOf = (item) => item.split(/[:,;(]/)[0].trim().replace(/^(the|a|an)\s+/i, '');
/** What a shot calls the thing in the hand: in a pack, the item the video is about, which the reader puts first. */
export const thing = (job) => { const [main] = usageOf(job).items; return main ? `the ${nameOf(main)} in @Image1` : 'the product in @Image1'; };

/** The card as every worker and reviewer reads it. */
export function usageCard(job) {
  const u = usageOf(job);
  return [
    'USAGE CARD of this product. It wins over the format, the idea and every habit:',
    `Where it goes: ${AREAS[u.area]}.`,
    u.how ? `How it is used: ${u.how}` : '',
    u.act ? `One small action of using it: ${u.act}` : '',
    u.never ? `Wrong for this product: ${u.never}` : '',
    u.items.length ? `@Image1 shows ${u.items.length} separate items sold together, each with its own job:\n${u.items.map((x, i) => `${i + 1}. ${x}`).join('\n')}\nA shot names the one item in the hand (for example "${thing(job)}") and the others stand behind it or stay out.` : '',
  ].filter(Boolean).join('\n');
}

// ---------- wrong use, seen by code ----------
const APPLY = /\b(appl(y|ies|ied|ying)|spread\w*|rub(s|bed|bing)?|massag\w*|dab\w*|smear\w*|drops?|droplets?|drips?|spray\w*|spritz\w*|swatch\w*|smooth\w*|squeez\w*|blend\w*|strok\w*|work(s|ed|ing)? (it )?into|absorb\w*|sink(s|ing)?)\b/i;
const HAND = "back of (?:the |her |his |their |one |a )?(?:right |left )?hands?";
// right: a word that shows the product is where it belongs. wrong: a place it is never put on.
const PLACES = {
  hair: [/\b(hair\w*|scalp|roots?|strands?|beard|parting|crown|hairline|lengths)\b/i, `cheeks?|face|forehead|chin|neck|lips?|wrists?|forearms?|arms?|legs?|${HAND}`],
  face: [/\b(face|cheeks?|forehead|chin|nose|jaw|under[- ]eyes?)\b/i, 'hair|scalp|roots|lips?|legs?|feet'],
  lips: [/\b(lips?|mouth)\b/i, 'cheeks?|forehead|hair|scalp|arms?|legs?|neck'],
  eyes: [/\b(eyes?|eyelids?|lash(es)?|brows?|eyebrows?)\b/i, `cheeks?|forehead|hair|scalp|lips?|legs?`],
  hands: [/\b(hands?|nails?|fingers?|knuckles?|cuticles?)\b/i, 'cheeks?|face|forehead|hair|scalp|lips?'],
  body: [/\b(arms?|forearms?|legs?|shoulders?|elbows?|knees?|body|feet|foot|hands?|skin)\b/i, 'hair|scalp|lips?|eyelids?'],
  scent: [/\b(neck|wrists?|collar|clothes|shirt|scarf|jacket|sleeve|chest|air)\b/i, 'lips?|face|cheeks?|eyes|tongue'],
};
// "Beside the cheek" holds it up; "on the cheek" puts it there.
const AWAY = '(?:(?!\\b(?:beside|near|next|front|bottle|pack|label|lid|cap|in view|behind)\\b)[^.;]){0,40}';
/** The place where the words put the product although it does not go there, or ''. */
export function wrongPlace(area, words) {
  const rule = PLACES[area];
  if (!rule) return '';
  const at = new RegExp(`\\b(?:on|onto|into|over|across|along|down|to)\\b${AWAY}\\b(${rule[1]})\\b`, 'i');
  for (const s of String(words ?? '').split(/(?<=[.;])\s+/)) if (APPLY.test(s) && !rule[0].test(s) && at.test(s)) return at.exec(s)[1];
  return '';
}
export const WRONG = 'Wrong use';
/** Shots that put the product where it does not go. `shots` are texts. */
export function wrongShots(job, shots) {
  const { area } = usageOf(job);
  return shots.map((words, i) => { const at = wrongPlace(area, words); return at ? `${WRONG} in shot ${i + 1}: it puts the product on the ${at.toLowerCase()}, and it goes ${AREAS[area][0].toLowerCase()}${AREAS[area].slice(1)}.` : ''; }).filter(Boolean);
}
/** What code cannot see: asked of the reviewer model, and a yes stops the brief before anything is paid. */
export const MISUSE = {
  place: 'In one of the shots the product is applied to or used on a part of the body or a thing that is not where the usage card says it goes. Holding it up, showing it or standing it on a surface is not using it.',
  way: 'In one of the shots the product is used in a way the usage card rules out or that makes no sense for what it is.',
  item: 'The usage card lists separate items, and one of the shots gives an item the job of another one or shows the whole set as one object.',
};
