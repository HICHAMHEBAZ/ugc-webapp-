// The first screen: whatever the shop drops becomes one draft card it can correct. Nothing is saved here.
import { decode, fail, text, voiceList } from './input.mjs';
import { readLink } from './link.mjs';
import { refuseNote } from './persona.mjs';

const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const asUrl = ({ bytes, ext }) => `data:${MIME[ext]};base64,${bytes.toString('base64')}`;

function sound(value) {
  if (!value) return null;
  const m = /^data:audio\/(?:x-)?wave?;base64,/.exec(text(value, Infinity));
  const bytes = m ? Buffer.from(value.slice(m[0].length), 'base64') : null;
  if (!bytes || bytes.length > 4 * 1024 * 1024 || bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE') throw fail(400, 'The voice note must be a WAV recording under 4 MB.');
  return bytes.toString('base64');
}

function film(value) {
  if (!value) return null;
  const m = /^data:(video\/(?:mp4|webm|quicktime))(?:;[\w.+-]+=[^;,]*)*;base64,/.exec(text(value, Infinity));
  const bytes = m ? Buffer.from(value.slice(m[0].length), 'base64') : null;
  const known = bytes && bytes.length > 12 && (/^(ftyp|moov|mdat|wide|free)$/.test(bytes.toString('latin1', 4, 8)) || bytes.readUInt32BE(0) === 0x1a45dfa3);
  if (!known || bytes.length > 18 * 1024 * 1024) throw fail(400, 'The video must be MP4, MOV or WebM under 18 MB.');
  return `data:${m[1]};base64,${bytes.toString('base64')}`;
}

/** Where the product sits in a screenshot, held inside the picture. Too small a piece is no product photo. */
export function clampBox(box) {
  const n = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
  const x = n(box?.x), y = n(box?.y);
  const w = Math.min(n(box?.w), 1 - x), h = Math.min(n(box?.h), 1 - y);
  const round = (v) => Math.round(v * 1000) / 1000;
  return round(w) >= 0.1 && round(h) >= 0.1 ? { x: round(x), y: round(y), w: round(w), h: round(h) } : null;
}

export async function readDraft(input, { agents, web }) {
  const url = text(input?.url, 2000), shop = text(input?.text, 6000), reviews = text(input?.reviews, 4000);
  const images = decode(input?.images ?? [], 6, 'Pictures');
  const voice = sound(input?.voice), video = film(input?.reference);
  if (!url && !shop && !reviews && !images.length && !voice && !video) throw fail(400, 'Paste a link, write a few words, or add a photo.');
  const notes = [];
  let link = null;
  if (url) {
    try { link = await readLink(url, web); }
    catch (e) {
      if (!shop && !reviews && !images.length && !voice && !video) throw e;
      notes.push(e.status ? e.message : 'We could not read the link.');
    }
  }
  const pageText = link ? [link.title, link.price && `Price: ${link.price}`, link.description].filter(Boolean).join('\n') : '';

  let seen = null;
  if (images.length || voice || video || reviews) {
    try {
      seen = await agents.intake({ text: shop, page: pageText, reviews, voice, reference: video, images: images.map((i, at) => ({ label: `Image ${at}`, mime: MIME[i.ext], data: i.bytes.toString('base64') })) });
    } catch (e) {
      console.error('intake', e.message);
      if (!shop && !link && !images.length) throw fail(502, 'We could not read that just now. Try again, or type a few words.');
      if (images.length) notes.push('We could not look at your pictures. Remove any that are not the product.');
      if (voice) notes.push('We could not hear the voice note.');
    }
  }
  let read = seen;
  if (!read && (shop || pageText)) {
    try { read = await agents.brief({ description: [shop, pageText].filter(Boolean).join('\n').slice(0, 6000), images: [] }); }
    catch (e) { console.error('brief', e.message); notes.push('We could not read all the details. Fill in what is missing.'); }
  }

  // Without an answer about the pictures, all of them are taken as product photos and the shop removes the wrong ones.
  const judged = images.map((image, at) => ({ image, at, kind: seen ? seen.images?.[at]?.kind ?? 'other' : 'product', box: seen?.images?.[at]?.box }));
  const photos = [...judged.filter((i) => i.kind === 'product').map((i) => i.image), ...(link?.images ?? [])].slice(0, 4).map(asUrl);
  const crops = judged.filter((i) => i.kind === 'screenshot').flatMap((i) => { const box = clampBox(i.box); return box ? [{ image: i.at, box }] : []; });

  // A photo says what a thing is, never what it costs or does.
  const bare = !shop && !reviews && !voice && !link && judged.every((i) => i.kind === 'product' || i.kind === 'other');
  const said = (k, max) => text(read?.[k], max);
  const name = said('name', 160) || text(link?.title, 160) || text(shop.split(/[.:\n]/)[0], 60);
  // The page's own price is exact. It gives way only to words of the shop that can hold another one.
  const price = bare ? '' : text(link?.price && !voice && !/\p{N}/u.test(shop) ? link.price : said('price', 40) || link?.price, 40);
  const fact = bare ? '' : said('fact', 300);
  const language = said('language', 60) || (bare && images.length ? 'Moroccan Darija' : '');
  const safe = (v, max) => { const t = text(v, max); return t && !refuseNote(t) ? t : ''; };
  const reference = video ? safe(seen?.reference, 600) : '';
  if (video && !reference) notes.push('We could not take anything from the video you sent.');
  if (!price) notes.push(link ? 'The page did not give a price.' : 'No price was found. Add it if you want it said.');
  if (link && !link.images.length) notes.push('The page did not give a photo we could use.');
  const from = [url && 'link', images.length && 'photo', (shop || voice) && 'text'].filter(Boolean);
  return {
    name, price, fact, size: bare ? '' : said('size', 60), language,
    description: (shop || said('description', 3000) || link?.description || '').slice(0, 3000),
    photos, crops,
    voices: reviews || images.length ? voiceList(seen?.voices) : [],
    reference,
    direction: voice ? safe(seen?.direction, 400) : '',
    missing: [!price && 'price', !fact && 'fact', !photos.length && !crops.length && 'photo', !name && 'name'].filter(Boolean),
    notes,
    source: from.length === 1 ? from[0] : 'mixed',
  };
}
