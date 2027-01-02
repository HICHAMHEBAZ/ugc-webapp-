// How a video is filmed: the phone, the voice and the face, the body, the room. What is done with the product is not here: it is
// written for each product from the skeleton (skeleton.mjs) and its usage card (usage.mjs).
import { TYPES } from './types.mjs';
import { PLACES, usualPlace } from './places.mjs';
import { plain } from './skeleton.mjs';
import { usageOf, onBody, wrongPlace, thing } from './usage.mjs';
import { cameraMode, conflicts, framing, isMultiShot, shotsFor, jewelPiece, references, riskyWords, ownWords, isCare, FILM, soundLine } from './core.mjs';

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

// Full-body formats cannot be filmed at arm's length: when the phone is in a hand, a friend holds it.
const FULL = new Set(['clothing_tryon', 'bags_shoes']);
const worn = (job) => job.type === 'jewelry';
/** Someone else is heard or seen in this video. */
export const withFriend = (job) => ['off', 'seen'].includes(job.pro?.story?.voice);
/** One hand holds the phone here, so only the other one can act. */
export const isSelfie = (job) => TYPES[job.type].who === 'person' && modeOf(job) === 'handheld' && !FULL.has(job.type) && !withFriend(job);
const modeOf = (job) => job.filming ?? cameraMode(job.camera, job.type);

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

/** The usual framing of each of `count` shots. Where the product is used on the body, the close shot is where it goes. */
export function framings(job, count = shotsFor(job)) {
  const [hook, near, end] = views(job).shots, u = usageOf(job), person = TYPES[job.type].who === 'person';
  const close = person && !worn(job) && !FULL.has(job.type) && u.act && onBody(u.area) ? 'Close-up from 20 cm: the right hand at work where the product is used, the product right beside it.' : near;
  const answer = person && !worn(job) ? end : job.type === 'unboxing' ? end : near;
  return count >= 5 ? [hook, close, `The same view as shot 1. ${hook}`, CLOSER[job.type] ?? CLOSER.other, end] : count >= 3 ? [hook, close, end] : count === 2 ? [hook, answer] : [hook];
}
const CLOSER = {
  other: 'Close view from 30 cm: the product in its place and a little of the room around it.', clothing_tryon: 'Close view from 60 cm: the front of the garment from the collar to the waist.',
  bags_shoes: 'Close view from 60 cm, a little from the side: the product and the part of the body next to it.', jewelry: 'Close view from 30 cm, a little from the side: the piece and the skin around it.',
};

/**
 * The whole plan of the video prompt. No model call. `shots` are the ones written for this product; a field that is
 * missing or refused is filled from the plain skeleton, so a silent planner never stops a video.
 */
export function filmPlan(job, { shots: written = null } = {}) {
  const type = TYPES[job.type], who = type.who, person = who === 'person', d = job.direct ?? {};
  const refs = references(job), at = refs.findIndex((r) => r.role === 'environment');
  const where = at < 0 ? 'the room' : `@Image${at + 1}`, product = 'the product in @Image1';
  const u = usageOf(job), fits = (v) => v && allowed(job, v) && !wrongPlace(u.area, v);
  const bare = (v) => clean(v).replace(/^(the )?(right )?hand\s+/i, '').replace(/\bthe product\b(?! in @)/gi, thing(job)).replace(/[\s.,;:]*$/, '');
  // The use on the card, or the one action of the idea: what the plain skeleton shows when no shot was written.
  const act = [u.act, d.shows].map(clean).filter(fits).map(bare)[0] ?? '';
  const multi = isMultiShot(job.seconds), tripod = modeOf(job) === 'tripod', view = views(job), count = shotsFor(job);
  const onFace = person && (count !== 2 || !worn(job)), frames = framings(job, count);
  const shots = plain(job, count, d.way ?? 0, act).map(([action, sfx], i) => {
    const own = written?.[i] ?? {};
    return { framing: own.framing || frames[i], action: own.action || action, sfx: soundLine(own.sfx, '') ? own.sfx : sfx }; // the voice is no sound of an action
  });
  // The viewer sees a person react, not only hold a thing. From the chin down there is no face to react with.
  const react = clean(d.reaction).replace(/[\s.,;:]+$/, '');
  if (onFace && !written && react && !framing(job).includes('from the chin') && allowed(job, react)) shots.at(-1).action = `${shots.at(-1).action.replace(/[\s.,;:]*$/, '.')} Then the reaction: ${react[0].toLowerCase()}${react.slice(1)}.`;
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
    expression: !person ? '' : job.pro?.cues?.some((c) => c.includes('Face:')) ? `Each shot says what the face does in it; where a shot says nothing, the face talks on. ${ALIVE}` : noEyes ? 'The mouth never holds one shape while it talks: lips, teeth, tongue and jaw form every word, one corner of the mouth pulls a little higher than the other, and a quick smile passes between two phrases. The chin and the neck move with the words.' : `${multi ? 'Shot 1' : 'First'}: ${tone.face}. ${!onFace ? 'As shot 1 ends' : multi ? `Shot ${count}` : 'At the end'}: ${tone.end}. ${ALIVE}`,
    movement: worn(job) || job.type === 'clothing_tryon'
      ? 'The product is worn the normal way and stays in full contact with the body. It follows the breath and small movements by a few millimetres, 3 mm at most, with its real weight, and comes back to rest. It keeps its exact size, shape and place on the body in every shot.'
      : `The product moves only when a hand moves it, never more than 15 cm at a time, with its real weight. In the hand the fingers wrap its sides with 0 cm of gap and leave its front uncovered; on a surface it stands flat with a small contact shadow. It keeps its exact size and shape, and it is upright at the end of every shot.`,
    beats,
    sound: shots.map((s) => s.sfx).join(', '),
    not_in_video: [],
  };
}
