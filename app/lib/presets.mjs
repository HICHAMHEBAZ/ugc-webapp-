// Ready-made ways to film each type. An agent only picks one by its id; code turns it into the full plan of the video
// prompt. So the plan is there in milliseconds, is the same quality every time, and has passed the gate in the tests.
// Rules every entry keeps: one free hand (the other holds the phone), one small action per shot, nothing opened,
// poured or assembled in a complex way, and shot 2 is always a real close-up of the product (the B-roll).
import { TYPES } from './types.mjs';
import { PLACES, usualPlace } from './places.mjs';
import { cameraMode, conflicts, framing, isMultiShot, shotsFor, jewelPiece, references, riskyWords, ownWords, isCare, FILM } from './core.mjs';

/** How the line is said. The agent picks the word; the face is written here: `face` on the hook, `end` on the close. */
export const TONES = {
  excited: { label: 'excited, cannot wait to show it', face: 'Eyes wide open and bright, brows jump up on the key word, a quick open smile between two phrases', end: 'The smile gets wider, the chin lifts a little and the eyes stay bright after the last word' },
  teasing: { label: 'teasing, half a smile, knows something', face: 'One brow a little higher than the other, half a smile at one corner of the mouth, eyes narrow a little before the key word', end: 'The half smile opens into a real one and one brow jumps up, as if to say: see?' },
  surprised: { label: 'surprised, as if noticing it right now', face: 'Brows up and lips apart at the start, a short look down at the product, then wide eyes straight back to the viewer', end: 'The surprise melts into a laugh that is held back, lips pressed for an instant, brows still up' },
  confiding: { label: 'like telling a close friend a secret', face: 'Head tipped a few degrees to one side, soft eyes, brows drawn together for a moment, then a small smile', end: 'The brows relax, the eyes soften and a small sure smile stays' },
  matter_of_fact: { label: 'plain and sure, everyday talk', face: 'Relaxed brows, steady eyes, small quick nods, one brow lifts on the key word', end: 'The lips press together for an instant with a little shrug of the mouth, then a short warm smile' },
};

// A real talking face is never one held expression.
const ALIVE = 'The face never holds one expression: each lasts under a second and melts into the next, the two sides of the face are a little different, and the cheeks and brows move with the stressed words. Lips, teeth, tongue and jaw shape every word. Natural blinks every 2 to 4 seconds; the eyes dart aside for an instant to find the next word, then come back.';
const ENERGY = { excited: 'talking with the energy of someone who cannot keep it in', teasing: 'talking playfully, in no hurry to give it away', surprised: 'talking like someone who has only just noticed it', confiding: 'talking calmly and close, as to one friend', matter_of_fact: 'talking easily and surely, as on any normal day' };
// How the body lives in each type while the voice runs. Motion that the format needs is written, never left to the model.
const SELFIE = 'The head bobs and tips with the rhythm of the words, the shoulders lift on the key word, and the upper body sways a few centimetres. The hand with the product beats time with the voice in small quick jolts. Hair and sleeves follow each movement a moment later, with real weight.';
const BODY = {
  talking_creator: SELFIE, beauty_apply: SELFIE, food_taste: SELFIE,
  clothing_tryon: 'The weight goes from one leg to the other, the hips and shoulders turn a few degrees left and right, and the free arm talks along with loose, quick gestures at waist height. The fabric swings after each movement and settles with real folds and weight.',
  bags_shoes: 'The weight goes from one leg to the other, the shoulders turn a few degrees left and right, and the free hand talks along with loose, quick gestures at waist height. Clothes and straps swing after each movement and settle with real weight.',
  jewelry: 'The chest rises with quick breaths between two thoughts, the shoulders lift a little on the key word, and the skin and the tendons under it move naturally with the talking. Loose hair and the edge of the clothes follow a moment later.',
};

// P is the product, U is the one act the agent may name for it.
const P = '{P}', U = '{U}';
const talk = ['talking_creator'], care = ['beauty_apply'], food = ['food_taste'], wear = ['clothing_tryon'], carry = ['bags_shoes'];
const gem = ['jewelry'], hand = ['hands_only'], box = ['unboxing'], fix = ['home_demo'], hero = ['asmr_hero'];

const BRING_UP = `Already talking and mid-gesture, the right hand lifts ${P} from below into the picture and stops it beside the cheek, front to the viewer.`;
const NEARER = `The right hand holds ${P} beside the cheek and brings it 10 cm nearer to the viewer on the key word, then one small nod on the last word.`;
const TURN = `The right hand holds ${P} by its sides and turns it slowly by a few degrees until its front faces the viewer, then keeps it there.`;
const THUMB = `The right hand holds ${P} and its thumb slides once, slowly, along the lower edge of the front, leaving the front readable.`;
const STANDS = `${P} stands on the surface with its front to the viewer; one fingertip of the right hand comes in from the right edge, rests beside it and stays.`;

/** `shots`: [what is done, the sound it makes] for hook, close-up insert and close. */
export const PRESETS = [
  // A person talking
  { id: 'talk-bring-up', types: talk, title: 'Brings it up into the selfie', when: 'any product that fits in one hand: the liveliest opening', shots: [[BRING_UP, 'sleeve moving, fingers closing on the product'], [TURN, 'fingers turning on the pack'], [NEARER, 'a soft tap of the fingers']] },
  { id: 'talk-close-first', types: talk, title: 'Product first, then the face', when: 'a pack with a strong front or a new flavour or colour', shots: [[`${P} fills the lower half of the picture, front to the viewer; the right hand lowers it 15 cm to the shoulder and the talking face is in full view.`, 'fingers on the pack, sleeve moving'], [THUMB, 'thumb sliding on the pack'], [NEARER, 'a soft tap of the fingers']] },
  { id: 'talk-pick-up', types: talk, title: 'Picks it up from beside them', when: 'daily-use products that live on a table or a shelf', shots: [[`The right hand is already on ${P} on the surface beside the person, lifts it to shoulder height in one quick movement and the person talks from the first moment.`, 'the product leaving the surface'], [STANDS, 'a fingertip touching the surface'], [NEARER, 'sleeve moving']] },
  { id: 'talk-beside-it', types: talk, title: 'Stands next to it', when: 'products too large or heavy for one hand', shots: [[`The person stands right beside ${P}, already talking, and lays the right hand flat on its top.`, 'a palm landing on it'], [`The right hand slides 10 cm along the edge of ${P} and rests.`, 'a palm sliding on the material'], [`The person looks at ${P} for a moment, then straight back to the viewer with one small nod, the right hand still resting on it.`, 'two light pats']] },
  // Care and beauty
  { id: 'care-cheek', types: care, title: 'Beside the cheek, then one drop', when: 'serums, oils, creams and lotions', shots: [[BRING_UP, 'sleeve moving, fingers on the bottle'], [`The back of the right hand is in the picture with one small drop of the product already on it, ${P} standing closed right behind it on the surface; the hand tips a little and the drop slides 1 cm on the skin.`, 'a soft skin sound'], [NEARER, 'a light tap of a fingernail']] },
  { id: 'care-label', types: care, title: 'Shows the front close up', when: 'the ingredient or the promise printed on the front matters', shots: [[BRING_UP, 'sleeve moving, fingers on the bottle'], [TURN, 'fingers turning on the bottle'], [NEARER, 'a light tap of a fingernail']] },
  { id: 'care-shelf', types: care, title: 'Takes it from the shelf', when: 'a step in the morning or evening routine', shots: [[`The right hand is already on ${P} on the shelf beside the person, lifts it to cheek height in one quick movement and the person talks from the first moment.`, 'glass or plastic leaving the shelf'], [STANDS, 'a fingertip touching the shelf'], [NEARER, 'sleeve moving']] },
  { id: 'care-rub', types: care, only: 'tripod', title: 'Spreads it on the hand', when: 'the texture is the selling point', shots: [[BRING_UP, 'sleeve moving, fingers on the bottle'], [`The back of the left hand is in the picture with one small drop of the product already on it; two fingertips of the right hand spread it in one slow circle, ${P} standing closed behind them on the surface.`, 'a soft skin sound'], [NEARER, 'a light tap of a fingernail']] },
  // Food and drink
  { id: 'food-pack', types: food, title: 'Holds up the pack', when: 'the pack is what the photo shows', shots: [[BRING_UP, 'fingers on the pack'], [TURN, 'the pack turning in the hand'], [NEARER, 'a soft tap on the pack']] },
  { id: 'food-table', types: food, title: 'On the table, ready to serve', when: 'food for the family table, breakfast or tea time', shots: [[`${P} stands on the table in front of the person, who is already talking and slides it 10 cm nearer to the viewer with the right hand.`, 'the pack sliding on the table'], [STANDS, 'a fingertip touching the table'], [`The right hand lifts ${P} beside the cheek and the person gives one small nod on the last word.`, 'the pack leaving the table']] },
  { id: 'food-close-first', types: food, title: 'Food first, then the face', when: 'a rich texture or colour that stops the scroll', shots: [[`${P} fills the lower half of the picture; the right hand lowers it 15 cm to the shoulder and the talking face is in full view.`, 'fingers on the pack'], [THUMB, 'thumb sliding on the pack'], [NEARER, 'a soft tap on the pack']] },
  // Clothes
  { id: 'wear-front', types: wear, title: 'Front, fabric, front', when: 'any garment with one photo', shots: [[`The person stands facing the viewer in the garment, already talking, and smooths the front once with the right palm.`, 'a palm on fabric'], [`Two fingers of the right hand pinch the fabric at the sleeve, lift it 3 cm and let it fall back with its real weight.`, 'fabric falling'], [`Facing the viewer, the right hand rests on the hip and the person gives one small nod on the last word.`, 'fabric moving']] },
  { id: 'wear-back', types: wear, back: true, title: 'Front, back, front', when: 'the back or the cut is a selling point', shots: [[`The person stands facing the viewer in the garment, already talking, and smooths the front once with the right palm.`, 'a palm on fabric'], [`The person already stands with their back to the viewer on the same spot, arms a little away from the body, showing the back exactly as in the second product photo.`, 'fabric settling'], [`Facing the viewer again, the right hand rests on the hip and the person gives one small nod on the last word.`, 'fabric moving']] },
  { id: 'wear-hem', types: wear, title: 'Lets the hem fall', when: 'dresses, kaftans, abayas and skirts that hang well', shots: [[`The person stands facing the viewer in the garment, already talking, and turns the hips left and right once so that the hem swings.`, 'fabric moving'], [`The right hand takes a fold of the garment at the thigh, lifts it 5 cm and lets it fall back with its real weight.`, 'fabric falling'], [`Facing the viewer, the person lets the arms rest and gives one small nod on the last word.`, 'fabric settling']] },
  // Bags, shoes, accessories
  { id: 'carry-bag', types: carry, title: 'On the shoulder', when: 'handbags and backpacks', shots: [[`The person stands with ${P} on the right shoulder, front to the viewer, already talking, takes one relaxed step to the side so that it swings, and pats it once with the right hand.`, 'a palm on the bag'], [`Two fingers of the right hand follow the edge of ${P} for 5 cm and rest.`, 'fingers on the material'], [`The right hand holds the strap, ${P} hangs with its real weight and the person gives one small nod on the last word.`, 'the strap creaking softly']] },
  { id: 'carry-feet', types: carry, title: 'On the feet', when: 'shoes, sandals and slippers', shots: [[`The person stands wearing ${P}, already talking, takes one relaxed step to the side, the soles bending as they do, and stops with one foot turned out.`, 'a sole on the floor'], [`${P} on the feet from the side; one heel lifts 3 cm and comes back down.`, 'a sole touching the floor'], [`The person stands with both feet flat and gives one small nod on the last word.`, 'fabric moving']] },
  { id: 'carry-worn', types: carry, title: 'Worn, then up close', when: 'watches, belts, sunglasses, hats and scarves', shots: [[`The person wears ${P} the normal way, already talking, and points at it once with the right hand.`, 'sleeve moving'], [`${P} as it is worn; one fingertip of the right hand touches its edge and rests.`, 'a light touch'], [`The right hand comes to rest and the person gives one small nod on the last word, ${P} in clear view.`, 'fabric settling']] },
  { id: 'carry-hold', types: carry, title: 'Held up to show it', when: 'wallets, small bags, or anything better shown in the hand', shots: [[`The right hand lifts ${P} from below to chest height, front to the viewer, the person already talking.`, 'the material moving in the hand'], [TURN, 'fingers on the material'], [`The right hand holds ${P} at shoulder height and the person gives one small nod on the last word.`, 'a soft creak']] },
  // Jewellery, by where it is worn
  { id: 'gem-neck-touch', types: gem, piece: ['necklace'], title: 'Worn at the neck, one touch', when: 'necklaces, chains and pendants', shots: [[`${P} is already worn at the neck, lying flat on the skin, and the person talks.`, 'cloth moving'], [`One fingertip of the right hand rests on the skin 2 cm beside ${P}, which rises and falls a little with the breath.`, 'a tiny metallic touch'], [`The right hand comes down out of the way and ${P} lies flat on the skin.`, 'cloth moving']] },
  { id: 'gem-neck-collar', types: gem, piece: ['necklace'], title: 'Opens the collar', when: 'fine pieces that a collar can cover', shots: [[`Two fingers of the right hand move the collar 3 cm aside and ${P} is in full view on the skin while the person talks.`, 'cloth moving'], [`${P} lies on the skin and settles with one small movement of the breath.`, 'a tiny metallic touch'], [`The right hand rests on the collarbone 5 cm beside ${P}.`, 'cloth moving']] },
  { id: 'gem-ear-turn', types: gem, piece: ['earrings'], title: 'Worn at the ear', when: 'earrings, hoops and studs', shots: [[`${P} is already worn; the head turns a few degrees to the side so the ear comes into full view, and the person talks.`, 'a tiny metallic touch'], [`${P} at the ear swings once by itself and comes to rest.`, 'a tiny metallic touch'], [`One fingertip of the right hand rests on the jaw 3 cm below ${P}.`, 'cloth moving']] },
  { id: 'gem-ear-still', types: gem, piece: ['earrings'], title: 'Points to the ear', when: 'small earrings that need a closer look', shots: [[`${P} is already worn and one finger of the right hand points to it from 5 cm away while the person talks.`, 'sleeve moving'], [`${P} rests at the ear, quite still, the skin around it in clear view.`, 'a tiny metallic touch'], [`The head turns a few degrees so that ${P} is in full view.`, 'a tiny metallic touch']] },
  { id: 'gem-hand-show', types: gem, piece: ['ring', 'bracelet'], title: 'Shows the hand', when: 'rings, bracelets and bangles', shots: [[`${P} is already worn; the right hand comes up from below with its back to the viewer and stops in the middle of the picture while the person talks.`, 'sleeve moving'], [`The hand wearing ${P} turns slowly by a few degrees and back.`, 'a tiny metallic touch'], [`The hand rests on the chest, ${P} in full view.`, 'cloth moving']] },
  { id: 'gem-hand-rest', types: gem, piece: ['ring', 'bracelet'], title: 'Hand resting on the table', when: 'pieces seen best from above', shots: [[`The hand wearing ${P} lies on the table, back up, and the fingers lift one after the other while the person talks.`, 'fingertips on wood'], [`The fingers rest and the wrist turns a few degrees so that ${P} is seen from the side.`, 'a tiny metallic touch'], [`The hand lies relaxed on the table, ${P} in full view.`, 'cloth moving']] },
  // Hands only
  { id: 'hand-bring-in', types: hand, title: 'Into the picture, then its use', when: 'small tools and objects with one clear use', shots: [[`The right hand brings ${P} in from the right edge and stops it in the middle, front to the viewer.`, 'the product touching wood'], [`The right hand ${U}, once and completely.`, 'the product being used'], [`The right hand sets ${P} down in the middle and lifts away 10 cm.`, 'the product set down on wood']] },
  { id: 'hand-turn', types: hand, title: 'Turns it round slowly', when: 'crafts, stationery and objects with fine detail', shots: [[`The right hand already holds ${P} in the middle of the picture, front to the viewer.`, 'fingers on the material'], [TURN, 'fingers turning on the material'], [`The right hand sets ${P} down in the middle and lifts away 10 cm.`, 'the product set down on wood']] },
  { id: 'hand-point', types: hand, title: 'Points at the detail', when: 'one part or detail is the reason to buy', shots: [[`${P} stands in the middle of the table and the right hand slides it 10 cm nearer to the viewer.`, 'the product sliding on wood'], [STANDS, 'a fingertip touching the table'], [`The right hand lifts ${P} 10 cm toward the viewer and keeps it there.`, 'the product leaving the table']] },
  // Unboxing
  { id: 'box-lid', types: box, title: 'Lifts the lid', when: 'a box with a lid', shots: [[`The closed box stands in the middle; the right hand lifts its lid 10 cm and takes it out of the picture to the right.`, 'a cardboard lid coming off'], [`Inside the open box ${P} lies in its wrapping; the right hand moves the paper aside once.`, 'tissue paper'], [`The right hand holds ${P} above the open box, front to the viewer, and keeps it there.`, 'the product leaving the paper']] },
  { id: 'box-lift', types: box, title: 'Lifts it out', when: 'a bag, a pouch or a box that is easy to open', shots: [[`The closed package lies in the middle and the right hand pats it once.`, 'a pat on the package'], [`The package is open and the right hand lifts ${P} 10 cm out of it.`, 'wrapping paper'], [`${P} stands beside its open package, front to the viewer, and the right hand rests next to it.`, 'the product set down']] },
  // Problem, then solution
  { id: 'fix-use', types: fix, title: 'The mess, the act, the result', when: 'tools and gadgets that do one visible job', shots: [[`The small everyday annoyance lies in the middle of the picture as it is in real life, and the right hand brings ${P} in from the right edge.`, 'things shifting on the counter'], [`The right hand ${U}, once and completely.`, 'the product being used'], [`The spot is tidy, ${P} stands in the middle, front to the viewer, and the right hand lifts away 10 cm.`, 'the product set down']] },
  { id: 'fix-place', types: fix, title: 'In its place at home', when: 'organisers, storage and things that stay where they are', shots: [[`${P} stands in its place and the right hand pats its side once.`, 'a pat on the product'], [`The right hand ${U}, once and completely.`, 'the product being used'], [`${P} stands in its place, front to the viewer, and the right hand rests beside it.`, 'a hand resting on the counter']] },
  // No people
  { id: 'hero-still', types: hero, title: 'Standing in its place', when: 'any product with a good shape', shots: [[`${P} stands in the middle, front to the viewer, and a corner of cloth beside it settles.`, 'cloth settling'], [`The surface and the front of ${P} fill the picture, quite still.`, 'one small tap'], [`${P} stands where it is used, with two or three ordinary things around it.`, 'a soft creak of wood']] },
  { id: 'hero-water', types: hero, title: 'A drop of water beside it', when: 'soaps, ceramics, cosmetics and drinks', shots: [[`${P} stands in the middle, front to the viewer, and one drop of water lands on the surface 5 cm beside it.`, 'a drop landing'], [`One drop of water runs 2 cm along the surface beside ${P}.`, 'water running'], [`${P} stands where it is used and the surface around it is a little wet.`, 'one last drop']] },
  { id: 'hero-steam', types: hero, title: 'Warm and quiet', when: 'candles, coffee, tea, chocolate and food', shots: [[`${P} stands in the middle, front to the viewer, and a thin line of steam rises from a cup 20 cm beside it.`, 'a cup set down'], [`The surface and the front of ${P} fill the picture, quite still.`, 'one small tap'], [`${P} and the cup stand together among two or three ordinary things.`, 'a spoon on a saucer']] },
];

// The 20 second video has two more shots between the insert and the close: [framing or null for the first view, action, sound].
// They follow any preset of the type, so they never count on what the preset did with the product.
const SAME = null;
const SELFIE_MORE = [[SAME, `The person looks at ${P} for a moment, raises both brows and looks straight back to the viewer, talking on.`, 'sleeve moving'],
  ['Close view from 30 cm: the product in its place and a little of the room around it.', `${P} stands in its usual place, front to the viewer; the right hand comes in, rests on its side for a moment and lifts away.`, 'fingers touching the product, then letting go']];
const LONGER = {
  talking_creator: SELFIE_MORE, beauty_apply: SELFIE_MORE, food_taste: SELFIE_MORE,
  clothing_tryon: [[SAME, 'The person shifts the weight to the other leg and the garment swings and settles.', 'fabric moving'],
    ['Close view from 60 cm: the front of the garment from the collar to the waist.', 'The right palm slides once, slowly, down the front of the garment for 10 cm and rests.', 'a palm sliding on fabric']],
  bags_shoes: [[SAME, `The person shifts the weight to the other leg and ${P} follows with its real weight.`, 'clothes moving'],
    ['Close view from 60 cm, a little from the side: the product and the part of the body next to it.', `${P} comes to rest after a small movement and stays in clear view.`, 'the material creaking softly']],
  jewelry: [[SAME, `The person talks on and ${P} moves a few millimetres with the breath, in full view.`, 'cloth moving'],
    ['Close view from 30 cm, a little from the side: the piece and the skin around it.', `${P} rests in its usual place on the skin, its edge seen from the side.`, 'a tiny metallic touch']],
  hands_only: [[SAME, `The right hand holds ${P} by its sides, front to the viewer, tips it a few degrees and brings it back.`, 'fingers on the material'],
    ['Close view from 25 cm: the product and the surface around it.', `${P} stands in its usual place, front to the viewer, and one fingertip of the right hand rests beside it.`, 'a fingertip touching the table']],
  unboxing: [[SAME, `${P} stands beside its open package, front to the viewer, and the right hand moves the wrapping 10 cm away.`, 'wrapping paper sliding'],
    ['Close view from 25 cm, a little from the side: the product and the paper around it.', `The right hand holds ${P} by its sides, tips it a few degrees and brings it back.`, 'fingers on the material']],
  home_demo: [[SAME, `${P} stands where it was just used, front to the viewer, and the right hand rests beside it.`, 'a hand resting on the counter'],
    ['Close view from 25 cm: the part of the product that does the work.', `One fingertip of the right hand points at ${P} from 3 cm away and stays.`, 'sleeve moving']],
  asmr_hero: [[SAME, `${P} stands in its place, front to the viewer, and a corner of cloth beside it settles.`, 'cloth settling'],
    ['Close view from 25 cm, a little from the side: the upper edge of the product and the surface behind it.', `The upper edge of ${P} and the surface behind it, quite still.`, 'one soft tap']],
};

// Full-body formats cannot be filmed at arm's length: when the phone is in a hand, a friend holds it.
const FULL = new Set(['clothing_tryon', 'bags_shoes']);
const worn = (job) => job.type === 'jewelry';
/** Someone else is heard or seen in this video. */
export const withFriend = (job) => ['off', 'seen'].includes(job.pro?.story?.voice);
/** One hand holds the phone here, so only the other one can act. */
export const isSelfie = (job) => TYPES[job.type].who === 'person' && modeOf(job) === 'handheld' && !FULL.has(job.type) && !withFriend(job);
const modeOf = (job) => job.filming ?? cameraMode(job.camera, job.type);

/** The presets that fit this product, its photos and the way it is filmed. */
export function presetsFor(job) {
  const all = PRESETS.filter((p) => p.types.includes(job.type) && (!p.only || p.only === modeOf(job)) && (!p.back || (job.photos?.product?.length > 1 && shotsFor(job) > 2)));
  const piece = jewelPiece(job), fitting = all.filter((p) => !p.piece || !piece || p.piece.includes(piece));
  return fitting.length ? fitting : all;
}

/** Where the phone is, for the whole clip and for each of its shots. */
function views(job) {
  const tripod = modeOf(job) === 'tripod', who = TYPES[job.type].who;
  if (who !== 'person') {
    const from = tripod ? 'The phone stands' : 'The phone is held';
    return {
      camera: tripod ? 'iPhone main camera on a small ring-light stand, 40 cm from the product and a little above it, looking down at a slight angle.'
        : who === 'hands' ? 'iPhone main camera held by the person filming in their left hand, 40 cm from the product and a little above it, as when someone films their own table.' : 'iPhone main camera held in one hand by the person filming, 40 cm from the product and a little above it.',
      shots: [`${from} 40 cm away, the product in the middle of the picture.`, `Close-up from 15 cm: the product alone fills most of the picture.`, `${from} 55 cm away, the product and the things around it in the picture.`],
    };
  }
  if (FULL.has(job.type)) return {
    camera: `iPhone main camera ${tripod ? 'on a ring-light stand' : 'held by a friend'} at chest height, 220 cm from the person, the whole outfit in the picture from hair to shoes.`,
    shots: ['The whole person from hair to shoes is in the picture, 220 cm away.', 'Close-up from 40 cm: only the product and the part of the body next to it fill the picture.', 'The person from the knees up is in the picture, 150 cm away.'],
  };
  if (worn(job)) return {
    camera: tripod ? 'iPhone main camera on a ring-light stand, 50 cm from the piece, at the height of the piece, the skin around it in the picture.' : `iPhone held in the left hand, 40 cm from the piece, at the height of the piece, as in a quick video for a friend.`,
    shots: [!isMultiShot(job.seconds) ? 'Close view from 30 cm: the piece and the skin around it.' : ['ring', 'bracelet'].includes(jewelPiece(job)) ? 'The hand with the piece in front and the talking face behind it, 50 cm away.' : 'The piece and the talking mouth are both in the picture, 50 cm away.', 'Close-up from 20 cm: the piece and the skin around it fill the picture.', 'A little wider, 40 cm away: the piece in the middle and the talking mouth above it.'],
  };
  // With a second person the phone cannot be in the speaker's own hand: a friend films, and both hands are free.
  if (withFriend(job) && !tripod) return {
    camera: 'iPhone main camera held by a friend at eye height, 90 cm from the person, head and chest in the picture.',
    shots: ['Head and chest in the picture, 90 cm away, the product beside the face.', 'Close-up from 25 cm: only the product and the fingers around it fill the picture.', 'Nearer than the first shot, 60 cm away: the face and the product side by side.'],
  };
  return {
    camera: tripod ? 'iPhone front camera on a ring-light stand at eye height, 70 cm from the person, head and chest in the picture, both shoulders in view.'
      : "iPhone front camera held in the left hand at arm's length, 45 cm from the face at eye height, a casual selfie framed a little off centre.",
    shots: tripod
      ? ['Head and chest in the picture, 70 cm away, the product beside the face.', 'Close-up from 20 cm: only the product and the fingers around it fill the picture.', 'Nearer than the first shot, 50 cm away: the face and the product side by side.']
      : ['Selfie from 45 cm: the face and one shoulder in the picture, the product beside them.', 'The same phone points down at the product from 20 cm: only the product and the fingers around it fill the picture.', 'Selfie again, nearer than the first shot, 35 cm away: the face and the product side by side.'],
  };
}

const clean = (v) => String(v ?? '').replace(/["{}\[\]]/g, '').replace(/\s+/g, ' ').trim();
/** Words that the gate would refuse never reach a plan: code cannot rewrite them later. */
const allowed = (job, v) => !FILM.test(v) && !riskyWords(v, ownWords(job), isCare(job)) && !/\b(not (worn|shown|visible|used)|reference image)\b|@Image\d/i.test(v);

/** The measured room, one safe sentence at a time. */
function room(job, where) {
  const seen = new Set();
  const kept = clean(job.sheets?.environment?.layout).split(/(?<=\.)\s+/).filter((s) => {
    const key = s.toLowerCase();
    return s && !seen.has(key) && seen.add(key) && allowed(job, s) && !/\.\.|[,;:]\.|\.,/.test(s);
  }).join(' ');
  const text = kept && !conflicts(kept).length ? kept : '';
  const same = `Everything stands exactly as in ${where}: the same walls, floor, furniture and small things, each at the same place and size in every shot. The spot used for filming is clear, about 100 cm wide, and nothing is added to the room.`;
  return text.length >= 250 ? text : `${text ? `${text.replace(/[\s.,;:]*$/, '.')} ` : ''}${same}`;
}

/**
 * The whole plan of the video prompt, from the preset the director picked. No model call.
 * `changed` holds shots an agent rewrote because the shop asked for something else; they win over the preset's own.
 */
export function presetPlan(job, { changed = null } = {}) {
  const type = TYPES[job.type], who = type.who, person = who === 'person', d = job.direct ?? {};
  const list = presetsFor(job), preset = list.find((p) => p.id === d.pattern) ?? list[0];
  const refs = references(job), at = refs.findIndex((r) => r.role === 'environment');
  const where = at < 0 ? 'the room' : `@Image${at + 1}`, product = 'the product in @Image1';
  const act = clean(d.use), use = act && allowed(job, act) ? act.replace(/^(the )?(right )?hand\s+/i, '').replace(/[\s.,;:]*$/, '') : `lifts ${product} 10 cm and turns its front to the viewer`;
  const put = (s) => s.replaceAll(P, product).replaceAll(U, use).replace(/^./, (c) => c.toUpperCase());
  const multi = isMultiShot(job.seconds), tripod = modeOf(job) === 'tripod', view = views(job);
  const [hook, insert, close] = preset.shots.map(([action, sfx], i) => [view.shots[i], action, sfx]);
  const more = LONGER[job.type].map(([frame, ...rest]) => [frame ?? `The same view as shot 1. ${view.shots[0]}`, ...rest]);
  const count = shotsFor(job);
  // Two shots: the second answers the first. A face ends the video where there is one; elsewhere, and for a jewel, the product's close-up does.
  const onFace = person && (count !== 2 || !worn(job)), answer = onFace || job.type === 'unboxing' ? close : insert;
  // The idea's own proof takes the second shot, so the picture shows the fact and does not only accompany the words.
  const shows = clean(d.shows), proof = who !== 'none' && shows && allowed(job, shows) ? shows.replace(/^(the )?(right )?hand\s+/i, '').replace(/\bthe product\b/gi, product).replace(/[\s.,;:]*$/, '') : '';
  const shots = (count === 5 ? [hook, insert, ...more, close] : count === 3 ? [hook, insert, close] : count === 2 ? [hook, answer] : [hook]).map(([frame, action, sfx], i) => {
    const own = changed?.[i] ?? {};
    return { framing: own.framing || frame, action: own.action || (i === 1 && proof ? `The right hand ${proof}` : put(action)), sfx: own.sfx || sfx };
  });
  // The viewer sees a person react, not only hold a thing. From the chin down there is no face to react with.
  const react = clean(d.reaction).replace(/[\s.,;:]+$/, '');
  if (onFace && react && !framing(job).includes('from the chin') && allowed(job, react)) shots.at(-1).action = `${shots.at(-1).action.replace(/[\s.,;:]*$/, '.')} Then the reaction: ${react[0].toLowerCase()}${react.slice(1)}.`;
  const tone = TONES[job.line?.tone] ?? TONES[d.tone] ?? TONES.excited;
  // From the chin down there are no eyes to describe.
  const chin = framing(job).includes('from the chin'), noEyes = chin && !multi;
  const steady = [
    // Fingers are named only where a hand holds the product: a word for a hand puts a hand in the picture.
    (action) => (who !== 'none' && /\bhand\b[^.;]*\b(holds|lifts|brings|lowers|carries)\b/i.test(action) ? 'The product keeps its exact shape, size and front, and the contact between the fingers and the product stays firm.' : 'The product keeps its exact shape, size and front.'),
    () => person ? 'The talking carries on while this happens, and the room behind stays as it is.' : 'The voice carries on over it, and the room stays as it is.',
  ];
  const beat = (s) => `${s.framing.replace(/[\s.,;:]*$/, '.')} ${s.action.replace(/[\s.,;:]*$/, '.')} `;
  const beats = shots.map((s, i) => beat(s) + steady[i % 2](s.action));
  if (!multi) beats.push(`The same view goes on without a cut. ${person ? 'The talking runs on to the last word' : 'The voice runs on to the last word'}, the product stays in clear view with its front to the viewer, ${person ? 'and one small nod lands with the last word' : 'and everything comes to rest'}.`);
  const outdoors = /\b(street|outdoors?|terrace|rooftop|balcony|garden|market|park|beach|courtyard|patio)\b/i.exec([job.notes?.environment, d.setting, job.photos?.environment?.length ? job.sheets?.environment?.prompt?.slice(0, 150) : ''].filter(Boolean).join(' '))?.[0];
  return {
    pattern: preset.id,
    // The room whose sounds are heard, when the shop or the director named none.
    place: [job.place, d.place].find((p) => Object.hasOwn(PLACES, p ?? '')) ?? usualPlace(job.type),
    shots,
    scene: `${person ? `${withFriend(job) ? 'One adult talks with a friend, near the phone,' : `One adult talks to ${tripod || FULL.has(job.type) ? 'the phone' : 'their own phone'}`} in the place of ${where} and shows ${product}` : who === 'hands' ? `Someone films ${product} at the place of ${where} while they talk` : `${product[0].toUpperCase()}${product.slice(1)} stands at the place of ${where} while the person filming talks about it`}. ${outdoors ? `It is outdoors, a ${outdoors.toLowerCase()}. ` : ''}It is an ordinary moment of the day in a lived-in place, and the product is in the picture from the first frame. It looks like a quick story sent to friends, with a few everyday things around.`,
    layout: room(job, where),
    camera: `${view.camera}${multi ? ' Each shot has its own distance, given below.' : ''}`,
    left_hand: '',
    right_hand: '',
    behaviour: who === 'none' ? '' : person
      ? `${FULL.has(job.type) ? 'Stands on one spot with the weight on one leg' : 'Stays on one spot, shoulders loose'}, ${ENERGY[d.tone] ?? ENERGY.excited}. ${BODY[job.type]}${noEyes ? '' : ' The gaze is on the viewer most of the time, with one short look at the product.'} The pose is casual, a little off balance, as in a video nobody rehearsed.`
      : 'The hand moves like the hand of someone who uses this every day: quick to arrive, then calm and sure. The wrist is relaxed, the fingers close softly around the product, and it gives small quick beats with the voice, as people do when they talk. The fingertips press the material and pale a little, the tendons move under the skin. Skin, knuckles and nails look natural.',
    expression: !person ? '' : noEyes ? 'The mouth never holds one shape while it talks: lips, teeth, tongue and jaw form every word, one corner of the mouth pulls a little higher than the other, and a quick smile passes between two phrases. The chin and the neck move with the words.' : `${multi ? 'Shot 1' : 'First'}: ${tone.face}. ${!onFace ? 'As shot 1 ends' : multi ? `Shot ${count}` : 'At the end'}: ${tone.end}. ${ALIVE}`,
    movement: worn(job) || job.type === 'clothing_tryon'
      ? 'The product is worn the normal way and stays in full contact with the body. It follows the breath and small movements by a few millimetres, 3 mm at most, with its real weight, and comes back to rest. It keeps its exact size, shape and place on the body in every shot.'
      : `The product moves only when a hand moves it, never more than 15 cm at a time, with its real weight. In the hand the fingers wrap its sides with 0 cm of gap and leave its front uncovered; on a surface it stands flat with a small contact shadow. It keeps its exact size and shape, and it is upright at the end of every shot.`,
    beats,
    sound: shots.map((s) => s.sfx).join(', '),
    not_in_video: [],
  };
}

/** How the app names each preset to the shop. */
export const PRESET_TITLES = Object.fromEntries(PRESETS.map((p) => [p.id, p.title]));
