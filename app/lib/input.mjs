// What arrives from outside (a request body, a page, a model) is made safe here, the same way for every door.
import * as core from './core.mjs';
import { refuseNote } from './persona.mjs';

export const fail = (status, message) => Object.assign(new Error(message), { status });
// Only text and numbers count: a request body can hold an object that throws when turned into a string.
export const text = (v, max) => (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().slice(0, max);

/** Photos sent as data URLs, judged by their first bytes and not by what they call themselves. */
export function decode(list, max, name) {
  if (!Array.isArray(list) || list.length > max) throw fail(400, `${name}: at most ${max} photos.`);
  return list.map((url) => {
    const bytes = Buffer.from(text(url, Infinity).replace(/^data:[^,]*,/, ''), 'base64');
    const ext = core.imageExt(bytes);
    if (!ext || bytes.length > 8_000_000) throw fail(400, `${name}: use JPG, PNG or WebP under 8 MB.`);
    return { bytes, ext };
  });
}

/** Short phrases of buyers. They only shape a hook, so names, handles, links and numbers are taken out. */
export const voiceList = (list) => (Array.isArray(list) ? list : [])
  .map((v) => text(v, 400).replace(/(?:https?:\/\/|www\.)\S+|\S*@\S+/gi, ' ').replace(/^\s*\p{Lu}[\p{L}.' -]{1,24}:\s+/u, '')
    .replace(/\p{N}+(?:[.,:/-]\p{N}+)*\s*[%٪]?/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 140))
  .filter((v) => /\p{L}{2}/u.test(v) && !refuseNote(v) && !core.riskyWords(v))
  .slice(0, 5);
