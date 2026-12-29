// Runs the workers in the order their charters ask for: each starts once those it needs have succeeded.
import { CHARTERS } from './charters.mjs';

/** `work` maps a worker name to a function. Returning false, or a needed worker failing, stops what depends on it. */
export async function runDag(work, charters = CHARTERS) {
  const started = new Map();
  const start = (name, path = []) => {
    if (path.includes(name)) throw new Error(`workers wait for each other: ${[...path, name].join(' > ')}`);
    if (!started.has(name)) {
      const needs = charters[name].needs.flatMap(function present(n) { return Object.hasOwn(work, n) ? [n] : (charters[n]?.needs.flatMap(present) ?? []); });
      const waits = needs.map((n) => start(n, [...path, name]));
      started.set(name, Promise.all(waits).then(async (ok) => ok.every(Boolean) && (await work[name]()) !== false));
    }
    return started.get(name);
  };
  const names = Object.keys(work);
  const ok = await Promise.all(names.map((n) => start(n)));
  return Object.fromEntries(names.map((n, i) => [n, ok[i]]));
}
