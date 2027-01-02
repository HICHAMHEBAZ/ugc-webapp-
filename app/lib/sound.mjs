// What the video is heard like: where the speaker breathes, what they feel, where the voice gets loud, and what is
// behind it. Code writes all of it, so no script can leave it out; the director only says what its own place sounds like.
// Nothing here quotes the words: a quoted word could be said twice, or stay behind after the shop edits the line.

/** One for each tone: the feeling at the start, after that and at the end, and how the loudness moves. */
export const FEELINGS = {
  excited: { open: 'cannot hold it in, high and bright', turn: 'more thrilled, leaning into it', land: 'a quick happy laugh breaks through', volume: 'starts loud, dips for one aside and bursts up again' },
  teasing: { open: 'low and sly, a smile in the voice', turn: 'playing with it, a little chuckle', land: 'the secret is out, an open laugh', volume: 'starts low, swells to a clear peak on the reveal' },
  surprised: { open: 'a small gasp, then a high disbelieving voice', turn: 'it sinks in, wondering', land: 'a short amazed laugh that turns warm', volume: 'jumps up after the gasp, pulls back, then an amazed peak' },
  confiding: { open: 'hushed and close, sharing a secret', turn: 'forgetting to whisper, surer with each word', land: 'pleased and tender, a small happy sigh', volume: 'starts near a whisper, rises to a clear peak, then settles close again' },
  matter_of_fact: { open: 'plain and sure, everyday talk', turn: 'leaning on the point with real conviction', land: 'relaxed and friendly, a short little laugh', volume: 'steady, a firm push on the point that matters, then easy at the end' },
};
// The two extra shots of a 20 second video.
const MIDDLE = ['lighter for a quick aside, like remembering something on the spot', 'the most alive moment of all, completely sure of it'];

const joined = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0]);

/** `cuts`: the second at which each shot after the first starts. */
export const breathLine = (cuts) => `A quick, audible breath in before the first word${cuts.length ? `, another at ${joined(cuts.map((at) => `${at}s`))} just before the next words` : ''}.`;

export function feelingLine({ open, turn, land }, shots) {
  const lead = 'Clearly heard, and it changes as it goes. A laugh or a sigh is a sound, never an extra word.';
  if (shots < 2) return `${lead} It is first ${open}, then ${turn}, and on the last words ${land}.`;
  const middle = shots === 5 ? [turn, ...MIDDLE] : Array(shots - 2).fill(turn);
  return `${lead} ${[open, ...middle, land].map((f, i) => `Shot ${i + 1}: ${f}.`).join(' ')}`;
}

export const loudLine = ({ volume }, shots) => `Never one level: the voice ${volume}. ${shots > 1 ? 'In every shot one key word' : 'Twice in the sentence a key word'} jumps out loud, the small words stay soft.`;

// What a real place sounds like. Two are heard in a video; which two differs from one video to the next.
export const BACKGROUNDS = {
  kitchen: ['a fridge humming', 'water dripping into the sink', 'a kettle ticking as it heats', 'a spoon set down on a saucer', 'birds outside the window'],
  bathroom: ['water running in the pipes', 'a slow drip from the tap', 'the short echo off the tiles', 'an extractor fan turning', 'street noise through a small high window'],
  bedroom: ['cars passing far off', 'birds outside the open window', 'a table fan turning', 'the bed frame creaking once', 'a door closing down the hall'],
  living_room: ['street traffic through the open window', 'a tea glass set down in the next room', 'a ceiling fan turning', 'a curtain brushing the window frame', 'a moped passing far off'],
  entrance: ['the echo of the stairwell', 'footsteps on the stairs above', 'a door shutting on another floor', 'keys clinking in a bowl', 'street noise from downstairs'],
  shop: ['street sounds from the open door', 'a moped going past', 'paper bags rustling', 'a ceiling fan whirring', 'footsteps passing outside'],
  workshop: ['a standing fan humming', 'a hammer tapping far off', 'metal tools clinking', 'sandpaper scraping somewhere behind', 'a moped passing outside'],
  outdoors: ['light wind', 'cars passing on the street', 'birds close by', 'footsteps on the pavement', 'a moped far off'],
};

// FNV-1a: the same video always gets the same sounds.
const hash = (text) => [...String(text)].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);

/** At least two sounds: what was said about this video first, filled up from the list of its place. */
export function backgroundSounds({ said = [], place, outdoors = false, seed = '' }) {
  const key = outdoors ? 'outdoors' : place;
  const list = BACKGROUNDS[Object.hasOwn(BACKGROUNDS, key) ? key : 'living_room'], h = hash(seed), n = list.length;
  const first = h % n, second = (first + 1 + (h >>> 8) % (n - 1)) % n;
  const out = [...new Set(said)].slice(0, 3);
  for (const sound of [list[first], list[second], ...list]) if (out.length < 2 && !out.includes(sound)) out.push(sound);
  return out;
}
