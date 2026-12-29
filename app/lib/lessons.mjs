// What the writer learned from earlier mistakes. Notes only: they steer the writer and can never loosen the checks in core.lint.
export const MAX_LESSONS = 20;
export const MAX_LESSON = 160;

/** Lessons already paid for in this project's earlier test runs. */
export const SEED = [
  'Beats carry no timestamps; the app adds them.',
  'Never say an object is absent or not worn; leave it out completely.',
  'Never describe how the product looks; write "the product in @Image1".',
  'Show one way of wearing or using the product in one clip.',
  'End each field once, and do not repeat "no music" or "no voice".',
].map((rule, i) => ({ id: `seed${i}`, rule, seen: 1 }));

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Adds rules without duplicates. When full, the least repeated, oldest one goes. */
export function merge(lessons, rules, newId) {
  const out = lessons.map((l) => ({ ...l }));
  for (const raw of Array.isArray(rules) ? rules : []) {
    const rule = String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LESSON).trim();
    if (!norm(rule)) continue;
    const same = out.find((l) => norm(l.rule) === norm(rule));
    if (same) { same.seen++; continue; }
    if (out.length >= MAX_LESSONS) out.splice(out.indexOf(out.reduce((a, b) => (b.seen < a.seen ? b : a))), 1);
    out.push({ id: newId(), rule, seen: 1 });
  }
  return out;
}
