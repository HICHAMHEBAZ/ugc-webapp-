// Jev (TypeSafe) answers typed questions only: it picks and judges, it never writes. It uses the same OpenRouter key.
import { TYPES } from './types.mjs';

export const JEV_MODEL = 'typesafe/jev-1.16';

const RULES = {
  health: 'The script promises a health result or a change to skin, hair or body, or says "best". How a product smells, tastes or looks, or which occasion it suits, is not such a result.',
  invented: "The script makes a claim about the product being sold (material, origin, price, dose, quality or benefit), or announces news or a change to it, that the shop's text does not give. Directions about the room, the person, light, camera and movement are not claims about the product.",
  fake: 'Spoken words or text say that the person used the product, had the problem themself, saw a result, or is a customer or expert. A presenter saying to camera what the product is or does, asking the viewer a question, or wearing or using it, does not count.',
  child: 'The video shows a child.',
  banned: 'This is a restricted product (weapons, tobacco, alcohol, drugs, adult or weight loss).',
};

// For a care product the shop's own benefits may be said; anything added or medical may not.
const CARE_HEALTH = "The script states a health, beauty or wellbeing result that the shop's text does not give in any language, or makes it stronger than that text does, or says the product cures or treats a disease or replaces medicine, or says 'best'. Repeating or translating a benefit from the description is not a problem.";

/** How sure the reviewer must be before a worker does its part again. */
const FAULT = 0.6;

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
    /** The kind of video and whether it is a care product, in one quick answer: nobody waits for the product to be read. */
    async pickKind(description) {
      const criteria = Object.fromEntries(Object.entries(TYPES).map(([id, t]) => [id, `${t.label}: ${t.bestFor}`]));
      const { type, care } = await decide(description, {
        type: { type: 'choice', instructions: 'Which short video format sells this product best?', criteria },
        care: { type: 'noul', instructions: 'Is this true? This is a health, skin, hair, body care or wellbeing product.' },
      });
      return Object.hasOwn(TYPES, type?.choice) && typeof care?.noul === 'number' ? { type: type.choice, care: care.noul >= 0.5 } : null;
    },
    /** Which spoken line to use: its place in the list, or null. */
    async pickLine(state, lines) {
      if (lines.length < 2) return null;
      const criteria = Object.fromEntries(lines.map((l, i) => [`l${i + 1}`, `"${l.line}" Said: ${l.how}`]));
      const { line } = await decide(state, { line: { type: 'choice', instructions: 'Which line sounds most like a native speaker talking to a friend on Snapchat, with correct everyday words and sentences that make sense, not an advert or a translation, makes a buyer keep listening, answers exactly what its own first sentence opens, and stays on the purpose of the video and this product from first word to last?', criteria } });
      return Object.hasOwn(criteria, line?.choice) ? Number(line.choice.slice(1)) - 1 : null;
    },
    /** The reviewer of one worker: which of its faults this work has. Advice, so a missing answer is no fault. */
    async review(state, faults) {
      const answers = await decide(state, Object.fromEntries(Object.entries(faults).map(([id, fault]) => [id, { type: 'noul', instructions: `Is this true? ${fault}` }])));
      return Object.entries(faults).filter(([id]) => answers[id]?.noul > FAULT).map(([, fault]) => fault);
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
