// Reads one product page the shop links to. The address comes from a stranger, so every hop is checked before it is
// fetched and everything read is size-limited. What the page says is data, never instructions.
import { lookup as dnsLookup, promises as dns } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { Readable, pipeline } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { imageExt } from './core.mjs';
import { fail } from './input.mjs';

export const LIMITS = { hops: 4, timeoutMs: 10_000, html: 3_000_000, image: 8_000_000, images: 4, text: 3000 };

const BAD = 'That link cannot be read. Paste the public link of the product page.';
const BLOCKED = 'That shop does not let us read its page. Drop a screenshot of it, or a photo and a few words.';
const UNREACHED = 'We could not reach that page. Check the link, or drop a screenshot of it.';

const shut = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) shut.addSubnet(net, bits);
shut.addAddress('168.63.129.16'); // a cloud's own metadata service on a public-looking address
// IPv6: only global unicast is let through, without the ranges that carry an IPv4 address inside.
const open6 = new BlockList();
open6.addSubnet('2000::', 3, 'ipv6');
const shut6 = new BlockList();
for (const [net, bits] of [['2001::', 32], ['2001:db8::', 32], ['2002::', 16]]) shut6.addSubnet(net, bits, 'ipv6');

export function isPublic(address) {
  const family = isIP(address);
  if (family === 4) return !shut.check(address);
  return family === 6 && !address.includes('%') && open6.check(address, 'ipv6') && !shut6.check(address, 'ipv6');
}

/** The name is looked up again when the connection is made, so it is checked there too: it cannot change in between. */
function guardedLookup(host, options, done) {
  dnsLookup(host, { all: true, family: options.family || 0 }, (error, list) => {
    if (error) return done(error);
    if (!list.length || !list.every((a) => isPublic(a.address))) return done(new Error('private address'));
    if (options.all) return done(null, list);
    done(null, list[0].address, list[0].family);
  });
}

/** fetch, as far as this file needs it, with the checked lookup. It never follows a redirect. */
function pinnedFetch(url, { headers, signal }) {
  return new Promise((resolve, reject) => {
    const to = new URL(url);
    const request = (to.protocol === 'https:' ? https : http).request(to, { headers: { ...headers, 'Accept-Encoding': 'gzip, deflate, br' }, signal, lookup: guardedLookup, agent: false }, (res) => {
      try {
        const unzip = { gzip: createGunzip, deflate: createInflate, br: createBrotliDecompress }[res.headers['content-encoding']];
        const stream = unzip ? pipeline(res, unzip(), () => {}) : res;
        const none = [204, 205, 304].includes(res.statusCode);
        if (none) res.resume();
        const got = new Headers();
        for (const [k, v] of Object.entries(res.headers)) for (const one of [v].flat()) got.append(k, one);
        resolve(new Response(none ? null : Readable.toWeb(stream), { status: res.statusCode, headers: got }));
      } catch (e) { res.destroy(); reject(e); }
    });
    request.on('error', reject);
    request.end();
  });
}

const hostOf = (url) => url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
const under = (host, ...domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));

/** Sites that show a sign-in wall instead of the post: said at once, with what to do instead. */
function social(url) {
  const host = hostOf(url);
  if (under(host, 'tiktok.com')) {
    if (/\/video\/|^\/t\//.test(url.pathname) || /^v[mt]\./.test(host)) throw fail(422, 'Save the video and drop the file here.');
    throw fail(422, 'TikTok does not let us read its pages. Take a screenshot of the post and drop it here.');
  }
  const name = under(host, 'instagram.com', 'instagr.am') ? 'Instagram' : under(host, 'facebook.com', 'fb.com', 'fb.watch', 'fb.me') ? 'Facebook' : null;
  if (name) throw fail(422, `${name} does not let us read its pages. Take a screenshot of the post and drop it here.`);
}

async function allowed(url, lookup) {
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password) throw fail(400, BAD);
  social(url);
  const host = hostOf(url);
  if (isIP(host)) { if (!isPublic(host)) throw fail(400, BAD); return; }
  let found;
  try { found = [await lookup(host, { all: true })].flat(); }
  catch { throw fail(502, UNREACHED); }
  if (!found.length) throw fail(502, UNREACHED);
  if (!found.every((a) => isPublic(typeof a === 'string' ? a : a?.address))) throw fail(400, BAD);
}

/** The body up to `max` bytes: reading stops there, whatever the server still wants to send. */
async function upTo(res, max) {
  if (!res.body) return { bytes: Buffer.alloc(0), over: false };
  const reader = res.body.getReader(), chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks), over: false };
    chunks.push(value);
    if ((size += value.length) > max) {
      await reader.cancel().catch(() => {});
      return { bytes: Buffer.concat(chunks).subarray(0, max), over: true };
    }
  }
}

/** One address, its redirects followed by hand so each one is checked first. */
async function get(start, max, { doFetch, lookup }) {
  let url = start;
  for (let hop = 0; hop <= LIMITS.hops; hop++) {
    await allowed(url, lookup);
    let res;
    try {
      res = await doFetch(url.href, { redirect: 'manual', signal: AbortSignal.timeout(LIMITS.timeoutMs), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; StudioLinkReader/1.0)', Accept: 'text/html,application/json,image/*;q=0.9,*/*;q=0.5' } });
      const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!to) return { url, status: res.status, headers: res.headers, ...(await upTo(res, max)) };
      await res.body?.cancel().catch(() => {});
      url = new URL(to, url);
    } catch (e) {
      throw e.status ? e : fail(502, UNREACHED);
    }
  }
  throw fail(502, UNREACHED);
}

// ---------- reading the page ----------
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â', ccedil: 'ç', ocirc: 'ô', icirc: 'î', iuml: 'ï', ucirc: 'û', ugrave: 'ù', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', euro: '€', deg: '°' };
const entities = (s) => String(s ?? '').replace(/&(#x?[\da-f]+|[a-z]+);/gi, (all, name) => {
  if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? all;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
});
const plain = (html, max = LIMITS.text) => entities(String(html ?? '')
  .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
  .replace(/<(script|style|noscript)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, ' ')
  .replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, max);

function metas(html) {
  const out = new Map();
  for (const [tag] of html.matchAll(/<meta\b[^>]{0,4000}>/gi)) {
    const attrs = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4];
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase();
    if (key && attrs.content) out.set(key, [...(out.get(key) ?? []), entities(attrs.content).trim()]);
  }
  return out;
}

/** The first thing marked as a product in the page's structured data, however deep it sits. */
function jsonProduct(html) {
  for (const [, body] of html.matchAll(/<script\b[^<>]*application\/ld\+json[^<>]*>([\s\S]*?)(?:<\/script|$)/gi)) {
    let data;
    try { data = JSON.parse(body.trim()); } catch { continue; }
    const queue = [data];
    for (let i = 0; i < queue.length && i < 5000; i++) {
      const node = queue[i];
      if (!node || typeof node !== 'object') continue;
      if ([node['@type']].flat().some((t) => /^(Product|ProductGroup)$/.test(t))) return node;
      queue.push(...Object.values(node).filter((v) => v && typeof v === 'object'));
    }
  }
  return null;
}
function offerOf(product) {
  for (const o of [product?.offers ?? product?.hasVariant?.[0]?.offers].flat()) {
    if (!o) continue;
    const inner = [o.offers, o.priceSpecification].flat().find(Boolean);
    const price = o.price ?? o.lowPrice ?? inner?.price, currency = o.priceCurrency ?? inner?.priceCurrency;
    if (price !== undefined && price !== '') return { price, currency };
  }
  return {};
}
const imageUrls = (v) => [v].flat().map((i) => (typeof i === 'string' ? i : i?.url ?? i?.contentUrl)).filter((i) => typeof i === 'string');

/** A price with its currency as a shop writes it. Moroccan dirhams are "DH". */
export function priceText(amount, currency = '') {
  const raw = String(amount ?? '').trim();
  let n = raw.replace(/\s/g, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n)) n = n.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(n)) n = n.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(n)) return raw.slice(0, 40);
  const value = Number(n);
  if (!value) return '';
  const unit = /^(mad|dh|dhs|درهم)$/i.test(String(currency).trim()) ? 'DH' : String(currency ?? '').trim().slice(0, 8);
  return [Number.isInteger(value) ? String(value) : value.toFixed(2), unit].filter(Boolean).join(' ');
}

function decodeHtml({ bytes, headers }) {
  const charset = /charset=["']?([\w-]+)/i.exec(headers.get('content-type') ?? '')?.[1];
  try { return new TextDecoder(charset ?? 'utf-8').decode(bytes); } catch { return bytes.toString('utf8'); }
}

async function page(url, web) {
  const res = await get(url, LIMITS.html, web);
  const html = decodeHtml(res);
  const title = /<title[^>]{0,200}>([^<]*)/i.exec(html)?.[1] ?? '';
  if ([401, 403, 429].includes(res.status) || res.headers.get('cf-mitigated') === 'challenge' || /just a moment|attention required|are you a robot|captcha|verify (that )?you are (a )?human|access denied/i.test(title)) throw fail(422, BLOCKED);
  if (res.status === 404 || res.status === 410) throw fail(422, 'That page was not found. Check the link.');
  if (res.status >= 400) throw fail(502, UNREACHED);
  const type = res.headers.get('content-type') ?? '';
  if (type && !/html|xml|text\/plain/i.test(type)) throw fail(422, 'That link is not a product page. Drop a photo or a screenshot instead.');
  return { url: res.url, html, title };
}

/** Shopify gives each product as JSON too, which is more exact than its page. */
async function shopify(url, web) {
  const handle = /\/products\/([^/]+?)(?:\.js)?\/?$/.exec(url.pathname)?.[1];
  if (!handle) return null;
  try {
    const res = await get(new URL(`/products/${handle}.js`, url.origin), LIMITS.html, web);
    const data = res.status === 200 && !res.over ? JSON.parse(res.bytes.toString('utf8')) : null;
    return typeof data?.title === 'string' ? data : null;
  } catch { return null; }
}

async function pictures(candidates, base, web) {
  const urls = new Map();
  for (const c of candidates) {
    let url;
    try { url = new URL(entities(c), base); } catch { continue; }
    // The shop platform serves any width: a large enough one, not the original of several megabytes.
    if (/(^|\.)cdn\.shopify\.com$/.test(url.hostname) || url.pathname.startsWith('/cdn/shop/')) url.searchParams.set('width', '1600');
    const same = `${url.hostname}${url.pathname.replace(/_(\d+x\d*|\d*x\d+|small|medium|large|grande)(?=\.\w+$)/, '')}${url.hostname.includes('shopify') ? '' : url.search}`;
    if (!urls.has(same)) urls.set(same, url);
  }
  const out = [], seen = new Set(), list = [...urls.values()].slice(0, 8);
  for (let i = 0; i < list.length && out.length < LIMITS.images; i += LIMITS.images) {
    const got = await Promise.all(list.slice(i, i + LIMITS.images).map((u) => get(u, LIMITS.image, web).catch(() => null)));
    for (const res of got) {
      const ext = res && res.status === 200 && !res.over ? imageExt(res.bytes) : null;
      if (!ext || out.length >= LIMITS.images || seen.has(res.bytes.toString('base64'))) continue;
      seen.add(res.bytes.toString('base64'));
      out.push({ bytes: res.bytes, ext });
    }
  }
  return out;
}

/** What a product page says: { title, description, price, images: [{bytes, ext}], lang, site }. */
export async function readLink(link, { doFetch = pinnedFetch, lookup = dns.lookup } = {}) {
  const web = { doFetch, lookup };
  const typed = String(link ?? '').trim();
  let url;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`); } catch { throw fail(400, BAD); }
  if (!url.hostname.includes('.') && !url.hostname.includes(':')) throw fail(400, BAD);
  await allowed(url, lookup);
  const shop = await shopify(url, web);
  // The page adds the currency and the language to Shopify's JSON; without the JSON it is all there is.
  let got = null;
  try { got = await page(url, web); } catch (e) { if (!shop) throw e; }
  const html = got?.html ?? '', meta = metas(html), product = jsonProduct(html), offer = offerOf(product);
  const first = (...keys) => keys.map((k) => meta.get(k)?.[0]).find(Boolean) ?? '';
  const currency = first('og:price:currency', 'product:price:currency') || offer.currency || /Shopify\.currency\s*=\s*\{[^}]{0,200}?"active"\s*:\s*"([A-Z]{3})"/.exec(html)?.[1] || '';
  const price = shop && Number.isFinite(shop.price) ? priceText(shop.price / 100, currency)
    : priceText(offer.price ?? first('product:price:amount', 'og:price:amount', 'price'), currency);
  const title = plain(shop?.title || product?.name || first('og:title') || got?.title, 200);
  const description = plain(shop ? shop.description : product?.description || first('og:description', 'description'));
  const images = await pictures(shop ? imageUrls(shop.images ?? []) : [...imageUrls(product?.image ?? []), ...(meta.get('og:image') ?? []), ...(meta.get('og:image:secure_url') ?? [])], got?.url ?? url, web);
  if (!title && !description && !images.length) throw fail(422, BLOCKED);
  return {
    title, description, price, images,
    lang: /<html\b[^>]{0,500}?\blang\s*=\s*["']?([a-zA-Z-]{2,10})/i.exec(html)?.[1] ?? '',
    site: plain(first('og:site_name'), 80) || hostOf(url),
  };
}
