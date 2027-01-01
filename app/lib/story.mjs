// What makes a video more than spoken lines, for each length: a goal, shots that each do a job, and a proof that is
// seen with the sound off. The writers are free inside this; code only checks that the parts are there.

export const ROLES = ['hook', 'setup', 'turn', 'proof', 'payoff'];

/** `roles` is the usual shape; `seen` is how many people and `places` how many places the length can hold. */
const SHAPES = [
  { from: 0, roles: ['hook', 'proof', 'payoff'], seen: 1, places: 1, goal: 'One reason to care. Shot 1 makes the viewer ask something, shot 2 answers it in the picture, shot 3 shows what the speaker does or decides now.' },
  { from: 9, roles: ['hook', 'proof', 'payoff'], seen: 2, places: 2, goal: 'A small tension and its release: shot 1 opens it (a doubt, a question, a moment that goes wrong), shot 2 is the proof in the picture, shot 3 settles it with a reaction or a choice.' },
  { from: 15, roles: ['hook', 'setup', 'turn', 'proof', 'payoff'], seen: 2, places: 2, goal: 'A short story: the moment, what stands in the way, the turn where the product comes in, the proof in the picture, and a payoff that answers shot 1.' },
];

export const shapeOf = (seconds) => SHAPES.findLast((s) => seconds >= s.from);

/** The writer's roles when they hold together, else the usual ones. Never a reason to refuse a brief. */
export function rolesFor(seconds, written = []) {
  const usual = shapeOf(seconds).roles;
  const roles = usual.map((r, i) => (ROLES.includes(written[i]) ? written[i] : r));
  const holds = roles[0] === 'hook' && roles.at(-1) === 'payoff' && roles.includes('proof');
  return holds ? roles : [...usual];
}

/** What is missing for the video to have a goal. */
export function goalProblems(brief) {
  const out = [];
  const { who, fact, action } = brief.purpose;
  if (!who || !fact || !action) out.push('The video has no goal yet: say who it is for, the fact it is built on and what they do next.');
  brief.beats.forEach((b, i) => {
    if (b.role === 'proof' && !b.silent) out.push(`Shot ${i + 1} is the proof: say what is understood from it with the sound off.`);
    if (b.role === 'payoff' && !b.action && !b.face) out.push(`Shot ${i + 1} is the payoff: give it something to see, a reaction or an action.`);
  });
  return out;
}
