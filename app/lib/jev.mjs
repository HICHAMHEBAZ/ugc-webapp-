// Jev (TypeSafe) answers typed questions only: it picks and judges, it never writes. It uses the same OpenRouter key.
import { TYPES } from './types.mjs';

export const JEV_MODEL = 'typesafe/jev-1.16';

const RULES = {
  health: 'The script promises a health, beauty or "best" result.',
  invented: 'The script makes a claim about the product being sold (material, origin, price, quality or benefit) that the shop description does not give. Directions about the room, the person, light, camera and movement are not claims about the product.',
  fake: 'Spoken words or text present the person as a real customer or expert. Silently wearing or using the product does not count.',
  child: 'The video shows a child.',
  banned: 'This is a restricted product (weapons, tobacco, alcohol, drugs, adult or weight loss).',
};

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
    /** A missing or refused answer counts as a problem: the check must not pass by accident. */
    async guard(description, prompt) {
      const questions = Object.fromEntries(Object.entries(RULES).map(([id, rule]) => [id, { type: 'noul', instructions: `Is this true? ${rule}` }]));
      const answers = await decide(`Shop description:\n${description}\n\nVideo script:\n${prompt}`, questions);
      return Object.entries(RULES).filter(([id]) => !(answers[id]?.noul < 0.5)).map(([, rule]) => rule);
    },
  };
}
