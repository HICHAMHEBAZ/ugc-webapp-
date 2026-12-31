// The place picture, written by code. An agent names the place; the furniture, its sizes and the prompt are here,
// so no model has to be waited for, and the picture and the measured layout always describe the same room.
import { randomInt } from 'node:crypto';
import { lintSheet } from './core.mjs';
import { TYPES } from './types.mjs';

// things: [what it is, its size, where it stands]. Three to five are drawn.
export const PLACES = {
  kitchen: {
    label: 'Kitchen', sound: 'faint fridge hum', surface: ['a worn light wood table', 'a used stone counter', 'a white laminate counter'],
    walls: ['cream walls with a row of small white tiles', 'pale yellow painted walls', 'white tiled walls with grey joints'], floor: ['beige floor tiles', 'patterned cement floor tiles'],
    things: [['a metal teapot on the stove', '20 x 15 cm', 'against the back wall on the left'], ['a dish rack with two plates and a glass', '40 x 30 cm', 'on the counter at the back right'], ['a folded checked dishcloth', '30 x 20 cm', 'on the right edge of the counter'], ['a bowl of oranges', '25 cm wide', 'at the back of the counter in the middle'], ['a wooden chair slightly out of line', '45 x 45 x 90 cm', 'by the right wall'], ['a jar with wooden spoons', '12 x 25 cm', 'beside the stove']],
  },
  bathroom: {
    label: 'Bathroom', sound: 'faint water in the pipes', surface: ['a white sink edge with a small shelf above it', 'a pale stone washstand', 'a wooden shelf above the sink'],
    walls: ['white tiled walls, a few tiles a shade darker', 'pale green tiles up to shoulder height and white paint above'], floor: ['small grey floor tiles', 'white floor tiles'],
    things: [['a mirror with a thin frame', '50 x 70 cm', 'above the sink on the back wall'], ['a striped towel on a hook', '50 x 90 cm', 'on the right wall'], ['a glass with two toothbrushes', '8 x 12 cm', 'on the left of the sink'], ['a wicker laundry basket', '35 x 50 cm', 'on the floor in the right corner'], ['a small green plant', '15 x 20 cm', 'on the window ledge'], ['a rolled hand towel', '25 x 10 cm', 'at the right end of the shelf']],
  },
  bedroom: {
    label: 'Bedroom', sound: 'faint street traffic through the window', surface: ['a wooden bedside table', 'a white chest of drawers', 'a low dressing table'],
    walls: ['off-white painted walls', 'pale pink painted walls', 'light grey painted walls'], floor: ['wood floor with a small rug', 'beige tiled floor with a woven rug'],
    things: [['a bed with a rumpled plain duvet and two pillows', '140 x 200 cm', 'along the right wall'], ['a small lamp with a cloth shade', '20 x 35 cm', 'at the back left'], ['a wooden wardrobe with one door a little open', '100 x 200 cm', 'against the left wall'], ['a cardigan over the back of a chair', '45 x 45 x 80 cm', 'in the back right corner'], ['a closed book', '15 x 20 cm', 'near the lamp'], ['a pair of slippers', '28 x 20 cm', 'on the floor beside the bed']],
  },
  living_room: {
    label: 'Living room', sound: 'faint street traffic through the window', surface: ['a low wooden coffee table', 'a round metal tray table'],
    walls: ['off-white painted walls', 'warm beige painted walls'], floor: ['tiled floor with a red woven rug', 'wood floor with a grey rug'],
    things: [['a Moroccan sofa bench with patterned cushions', '200 x 70 cm', 'along the back wall'], ['a framed plain landscape print', '40 x 30 cm', 'on the back wall above the sofa'], ['a potted plant', '30 x 80 cm', 'in the left corner'], ['a folded blanket', '50 x 30 cm', 'on the right end of the sofa'], ['two tea glasses on a small tray', '25 cm wide', 'at the far edge of the table'], ['a curtain drawn to one side', '100 x 230 cm', 'at the window on the left wall']],
  },
  entrance: {
    label: 'Entrance of the home', sound: 'faint echo of a stairwell', surface: ['a narrow wooden console', 'a white shoe cabinet'],
    walls: ['white painted walls with a few small marks', 'beige painted walls'], floor: ['beige floor tiles with a doormat', 'cement floor tiles with a doormat'],
    things: [['a wooden front door', '90 x 210 cm', 'in the back wall on the left'], ['a coat rail with two jackets', '60 cm wide', 'on the right wall'], ['a tall mirror', '50 x 150 cm', 'on the back wall on the right'], ['a small bowl with keys', '15 cm wide', 'on the console'], ['an umbrella', '80 cm long', 'leaning in the right corner']],
  },
  shop: {
    label: 'Shop', sound: 'faint street sounds from the door', surface: ['a worn wooden counter', 'a white painted counter'],
    walls: ['white walls with full wooden shelves', 'pale green walls with metal shelves'], floor: ['grey tiled floor', 'worn cement floor'],
    things: [['a shelf with plain cardboard boxes', '120 x 200 cm', 'along the back wall'], ['a roll of brown wrapping paper', '50 x 10 cm', 'at the left end of the counter'], ['a wooden stool', '35 x 60 cm', 'in the right corner'], ['a small calculator', '10 x 15 cm', 'at the right end of the counter'], ['a stack of paper bags', '25 x 20 cm', 'on the lower shelf'], ['a potted plant', '25 x 50 cm', 'beside the door on the left']],
  },
  workshop: {
    label: 'Workshop', sound: 'faint hum of a fan', surface: ['a scratched wooden workbench', 'a heavy work table with paint marks'],
    walls: ['bare plaster walls', 'white walls with scuff marks'], floor: ['cement floor', 'worn wooden floor'],
    things: [['a board with a few tools hanging on it', '100 x 70 cm', 'on the back wall'], ['a metal desk lamp', '20 x 45 cm', 'at the back left of the bench'], ['a wooden crate', '40 x 30 x 30 cm', 'on the floor on the right'], ['a tin with brushes', '10 x 18 cm', 'at the back right of the bench'], ['a folded cotton rag', '25 x 20 cm', 'at the left edge of the bench'], ['a stool with a round seat', '35 x 65 cm', 'in front of the bench on the right']],
  },
};

const near = { kitchen: ['food_taste', 'home_demo', 'hands_only'], bathroom: ['beauty_apply'], bedroom: ['clothing_tryon', 'jewelry', 'unboxing'], entrance: ['bags_shoes'], living_room: ['talking_creator', 'asmr_hero'] };
/** The place a type is usually filmed in, when nobody chose one. */
export const usualPlace = (type) => Object.keys(near).find((k) => near[k].includes(type)) ?? 'living_room';

/** One room: the drawing prompt, and its measured layout for the video prompt. `words` name the product, which is never drawn. */
export function newPlace({ place, type, words = [], pick = (list) => list[randomInt(list.length)] }) {
  const p = PLACES[place], who = TYPES[type]?.who ?? 'person';
  const free = (list, say = (x) => x) => { const ok = list.filter((x) => !lintSheet(say(x), words, 1500, true).length); return ok.length ? ok : list; };
  const wall = pick(free(p.walls)), floor = pick(free(p.floor)), surface = pick(free(p.surface));
  const left = free(p.things, (t) => `${t[0]} ${t[2]}`).slice(), things = [];
  while (left.length && things.length < 4) things.push(left.splice(left.indexOf(pick(left)), 1)[0]);
  const spot = who === 'person' ? `a clear standing spot 100 cm wide in the middle, 120 cm in front of the back wall, with ${surface} within reach on the right` : `a clear empty area 60 x 40 cm in the middle of ${surface}`;
  const open = who === 'person' ? `The floor in the middle is open and empty, with ${surface} on the right.` : `The middle of ${surface} is clear and empty.`;
  const seen = things.map(([what, , at]) => `${what} ${at}`).join('; ');
  return {
    // Said as plain photos: words like "reference sheet", sizes or "spot for filming" came back drawn as titles and arrows.
    prompt: `Three ordinary phone photos side by side in one wide 16:9 image, all taken in the same real ${p.label.toLowerCase()}: a wide view, a nearer view of the middle, and the view from the other side. An ordinary, modest, lived-in place with ${wall} and ${floor}. In it: ${surface}; ${seen}. Every object is at the same position in all three photos. ${open} Pure photographs from edge to edge, the walls and the floor bare and unmarked. Surfaces show light wear and one or two things stand slightly out of line.`,
    layout: `The room is 3.4 m wide and 3.2 m deep with a 2.6 m ceiling, ${wall} and ${floor}. ${things.map(([what, size, at]) => `${what[0].toUpperCase()}${what.slice(1)}, ${size}, stands ${at}.`).join(' ').replace(/stands (on|above|in the back wall|leaning|at the window)/g, 'is $1')} There is ${spot}. Everything keeps the same position and size in every shot.`,
  };
}
