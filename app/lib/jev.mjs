// Jev (TypeSafe) answers typed questions only: it picks and judges, it never writes. It uses the same OpenRouter key.
import { TYPES } from './types.mjs';

export const JEV_MODEL = 'typesafe/jev-1.16';

const RULES = {
  health: 'The script promises a health, beauty or "best" result.',
  invented: "The script makes a claim about the product being sold (material, origin, price, dose, quality or benefit), or announces news or a change to it, that the shop's text does not give. Directions about the room, the person, light, camera and movement are not claims about the product.",
  fake: 'Spoken words or text say that the person used the product, had the problem themself, saw a result, or is a customer or expert. A presenter saying to camera what the product is or does, asking the viewer a question, or wearing or using it, does not count.',
  child: 'The video shows a child.',
  banned: 'This is a restricted product (weapons, tobacco, alcohol, drugs, adult or weight loss).',
};

// For a care product the shop's own benefits may be said; anything added or medical may not.
const CARE_HEALTH = "The script states a health, beauty or wellbeing result that the shop's text does not give in any language, or makes it stronger than that text does, or says the product cures or treats a disease or replaces medicine, or says 'best'. Repeating or translating a benefit from the description is not a problem.";

export function createJev(key, doFetch = fetch) {
  async function decide(state, questions) {
    const res = await doFetch('https://openrouter.ai/api/v1/decisions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30_000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: JEV_MODEL, state, questions }),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.answers) throw new Error(`Jev ${res.status}: ${json?.error?.message ?? 'unreadable answer'}`);
    return json.answers;
  }
  return {
    async pickType(description) {
      const criteria = Object.fromEntries(Object.entries(TYPES).map(([id, t]) => [id, `${t.label}: ${t.bestFor}`]));
      const { type } = await decide(description, { type: { type: 'choice', instructions: 'Which short video format sells this product best?', criteria } });
      return Object.hasOwn(TYPES, type?.choice) ? type.choice : null;
    },
    /** Chooses one pattern from the prompt bank for this product, or null. */
    async pickPattern(description, entries) {
      if (entries.length < 2) return entries[0]?.id ?? null;
      const criteria = Object.fromEntries(entries.map((e) => [e.id, `${e.title}: ${e.when}`]));
      const { pattern } = await decide(description, { pattern: { type: 'choice', instructions: 'Which way of filming fits this product and its buyers best?', criteria } });
      return Object.hasOwn(criteria, pattern?.choice) ? pattern.choice : null;
    },
    /** Which of the orchestrator's concepts to film: its place in the list, or null. */
    async pickConcept(state, concepts) {
      if (concepts.length < 2) return null;
      const criteria = Object.fromEntries(concepts.map((c, i) => [`c${i + 1}`, `${c.idea} First second: ${c.hook} Place: ${c.setting}`]));
      const { concept } = await decide(state, { concept: { type: 'choice', instructions: "Which of these ad ideas is best? It must stop a buyer scrolling in the first second, still be understood with the sound off, only work for this product and not a competitor's, and look like a real person's own phone video.", criteria } });
      return Object.hasOwn(criteria, concept?.choice) ? Number(concept.choice.slice(1)) - 1 : null;
    },
    /** Which spoken line to use: its place in the list, or null. */
    async pickLine(state, lines) {
      if (lines.length < 2) return null;
      const criteria = Object.fromEntries(lines.map((l, i) => [`l${i + 1}`, `"${l.line}" Said: ${l.how}`]));
      const { line } = await decide(state, { line: { type: 'choice', instructions: 'Which line sounds most like a real person talking, not an advert, makes a buyer keep listening, and stays on the purpose of the video and this product from first word to last?', criteria } });
      return Object.hasOwn(criteria, line?.choice) ? Number(line.choice.slice(1)) - 1 : null;
    },
    /** A missing or refused answer counts as a problem: the check must not pass by accident. */
    async guard(description, prompt, care = false) {
      const rules = care ? { ...RULES, health: CARE_HEALTH } : RULES;
      const questions = Object.fromEntries(Object.entries(rules).map(([id, rule]) => [id, { type: 'noul', instructions: `Is this true? ${rule}` }]));
      const answers = await decide(`The shop's text:\n${description}\n\nVideo script:\n${prompt}`, questions);
      return Object.entries(rules).filter(([id]) => !(typeof answers[id]?.noul === 'number' && answers[id].noul < 0.5)).map(([, rule]) => rule);
    },
  };
}
