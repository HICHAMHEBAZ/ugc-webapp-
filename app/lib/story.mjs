// What makes a video more than spoken lines, for each length: a goal, shots that each do a job, and a proof that is
// seen with the sound off. The writers are free inside this; code only checks that the parts are there.

export const ROLES = ['hook', 'setup', 'turn', 'proof', 'payoff'];

/** `roles` is the usual shape; `seen` is how many people and `places` how many places the length can hold. */
const SHAPES = [
  // Six seconds hold one thought. The last shot shows the fact and is the ending at once: it counts as the proof.
  { from: 0, roles: ['hook', 'payoff'], seen: 1, places: 1, goal: 'One thought, never a longer video squeezed. Shot 1 makes the viewer ask something. Shot 2 answers it: the picture shows the one fact with the product seen closer, and the speaker reacts.' },
  { from: 9, roles: ['hook', 'proof', 'payoff'], seen: 2, places: 2, goal: 'A small tension and its release: shot 1 opens it (a doubt, a question, a moment that goes wrong), shot 2 is the proof in the picture, shot 3 settles it with a reaction or a choice.' },
  { from: 15, roles: ['hook', 'setup', 'turn', 'proof', 'payoff'], seen: 2, places: 2, goal: 'A short story: the moment, what stands in the way, the turn where the product comes in, the proof in the picture, and a payoff that answers shot 1 and asks the viewer something back.' },
];

export const shapeOf = (seconds) => SHAPES.findLast((s) => seconds >= s.from);

/** The writer's roles when they hold together, else the usual ones. Never a reason to refuse a brief. */
export function rolesFor(seconds, written = [], count = shapeOf(seconds).roles.length) {
  // A brief of an earlier rule may have another number of shots than its length has now: it keeps them.
  const usual = (SHAPES.find((s) => s.roles.length === count) ?? shapeOf(seconds)).roles;
  const roles = usual.map((r, i) => (ROLES.includes(written[i]) ? written[i] : r));
  const holds = roles[0] === 'hook' && roles.at(-1) === 'payoff' && (roles.length < 3 || roles.includes('proof'));
  return holds ? roles : [...usual];
}

/** The main idea, set once by the orchestrator or the strategist: every worker and every reviewer gets these same lines. */
export const mainIdea = ({ idea, goal, asks, fact, shows, who, takeaway }) => [
  ['Idea', idea], ['The viewer should', goal], ['It makes the viewer ask', asks], ['The one fact', fact], ['Seen with the sound off', shows], ['For', who], ['They keep', takeaway],
].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');
const plainWords = (s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The fact this video is built on: the one its option named, while the shop's text still states it word for word, else the main fact. */
export function factOf(job) {
  const p = job.product, own = plainWords(job.direct?.answer);
  const stated = [p.description, job.direction, p.fact, p.price, p.size].map(plainWords);
  return own && stated.some((s) => ` ${s} `.includes(` ${own} `)) ? job.direct.answer : p.fact;
}
export const ideaOf = (job) => mainIdea({ ...job.direct, fact: factOf(job) });
export const ideaOfBrief = (b) => mainIdea({ idea: b.idea, goal: b.purpose?.action, asks: b.hook?.question, fact: b.purpose?.fact, shows: b.proof_beat, who: b.purpose?.who, takeaway: b.takeaway });

/** What is missing for the video to have a goal. */
export function goalProblems(brief) {
  const out = [];
  const { who, fact, action } = brief.purpose;
  if (!who || !fact || !action) out.push('The video has no goal yet: say who it is for, the fact it is built on and what they do next.');
  brief.beats.forEach((b, i) => {
    if ((b.role === 'proof' || (brief.beats.length < 3 && b.role === 'payoff')) && !b.silent) out.push(`Shot ${i + 1} is the proof: say what is understood from it with the sound off.`);
    if (b.role === 'payoff' && !b.action && !b.face) out.push(`Shot ${i + 1} is the payoff: give it something to see, a reaction or an action.`);
  });
  return out;
}
