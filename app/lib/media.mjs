// OpenRouter calls for sheets (Seedream) and video (Muse). Errors say whether the provider may have billed.
import { IMAGE_MODEL, VIDEO_MODEL, RESOLUTION } from './core.mjs';

const BASE = 'https://openrouter.ai';
export const isOurHost = (url) => {
  try { const u = new URL(url, BASE); return u.protocol === 'https:' && u.hostname === 'openrouter.ai' && !u.port; } catch { return false; }
};

export function openrouter(key, doFetch = fetch) {
  // The key only ever goes to openrouter.ai, whatever URL a response hands back.
  const headers = (url) => (isOurHost(url) ? { Authorization: `Bearer ${key}` } : {});

  async function call(url, body, timeout = 180_000) {
    const full = new URL(url, BASE).href;
    let res;
    try {
      res = await doFetch(full, {
        method: body ? 'POST' : 'GET',
        headers: { ...headers(full), ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeout),
        redirect: 'error',
      });
    } catch (e) {
      throw Object.assign(new Error(`No answer from the AI service (${e.message}).`), { maybeBilled: true });
    }
    const json = await res.json().catch(() => null);
    if (!res.ok || !json) {
      const clear = res.status >= 400 && res.status < 500 && res.status !== 408;
      throw Object.assign(new Error(`The AI service answered ${res.status}: ${json?.error?.message ?? 'unreadable answer'}`), { maybeBilled: !clear });
    }
    return json;
  }

  const ref = (url) => ({ type: 'image_url', image_url: { url } });
  return {
    async sheet({ prompt, refs }) {
      const json = await call('/api/v1/images', { model: IMAGE_MODEL, prompt, aspect_ratio: '16:9', resolution: '1K', input_references: refs.map(ref) });
      const b64 = json.data?.[0]?.b64_json;
      if (typeof b64 !== 'string' || !b64) throw Object.assign(new Error('The AI service returned no image.'), { maybeBilled: true });
      return { bytes: Buffer.from(b64, 'base64'), cost: json.usage?.cost };
    },
    async submit({ prompt, refs, seconds, aspect = '9:16' }) {
      const json = await call('/api/v1/videos', { model: VIDEO_MODEL, prompt, duration: seconds, resolution: RESOLUTION, aspect_ratio: aspect, input_references: refs.map(ref) });
      if (!json.id) throw Object.assign(new Error('The AI service accepted the request but gave no job id.'), { maybeBilled: true });
      return { remoteId: json.id, pollingUrl: json.polling_url ?? `/api/v1/videos/${encodeURIComponent(json.id)}` };
    },
    async poll(pollingUrl) {
      if (!isOurHost(pollingUrl)) throw new Error('unexpected polling address');
      return call(pollingUrl, null, 30_000);
    },
    async download(url) {
      // fetch drops the Authorization header by itself when a redirect leaves the host.
      const full = new URL(url, BASE).href;
      const res = await doFetch(full, { headers: headers(full), signal: AbortSignal.timeout(300_000) });
      if (!res.ok) throw new Error(`download failed (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

const card = (w, h, title, sub) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#e9e4da"/><g font-family="system-ui,sans-serif" text-anchor="middle" fill="#2b2a27"><text x="50%" y="48%" font-size="${w / 14}" font-weight="700">${title}</text><text x="50%" y="56%" font-size="${w / 24}">${sub}</text></g></svg>`);

/** Demo mode: placeholders only. Costs nothing and says so. */
export const demoMedia = {
  demo: true,
  async sheet() { return { bytes: card(960, 540, 'DEMO SHEET', 'no image was generated'), cost: 0 }; },
  async submit() { return { remoteId: 'demo', pollingUrl: 'demo' }; },
  async poll() { return { status: 'completed', unsigned_urls: ['demo'], usage: { cost: 0 } }; },
  async download() { return card(540, 960, 'DEMO', 'no video was generated'); },
};
