// Web app. On your computer it listens on 127.0.0.1 only, because anyone who can call it can spend your credit.
// Hosted (Cloud Run, AI Studio) it listens on every address and the access keys are what protects the credit.
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { pipeline } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { createStudio, TRIES } from './lib/studio.mjs';
import { ANGLES } from './lib/charters.mjs';
import { cloudFrom } from './lib/cloud.mjs';
import { openrouter, demoMedia } from './lib/media.mjs';
import { createAgents, demoAgents } from './lib/agents.mjs';
import { createJev } from './lib/jev.mjs';
import { createAccess, hostedKeys } from './lib/access.mjs';
import { randomBytes } from 'node:crypto';
import { TYPES } from './lib/types.mjs';
import { newPerson, CHOICES } from './lib/persona.mjs';
import { AREAS } from './lib/usage.mjs';
import { MEDIA_PATH, SECONDS, LENGTHS, shotCount, spokenMin, spokenLimit, ASPECTS, RESOLUTION, videoPrice, sheetPrice, parseCap, SILENCE, TAIL, PACES } from './lib/core.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const STATIC = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/tokens.css': ['tokens.css', 'text/css'], '/astryx.css': ['astryx.css', 'text/css'], '/finish.js': ['finish.js', 'text/javascript'], '/intake.js': ['intake.js', 'text/javascript'] };
// Public files, listed one by one; a folder is never served by path.
const ASSETS = {
  ...Object.fromEntries(['Montserrat-400', 'Montserrat-500', 'Montserrat-600', 'Montserrat-700', 'Gloock', 'Caveat',
    // Latin-only copies for the landing page.
    'Montserrat-400-latin', 'Montserrat-500-latin', 'Montserrat-600-latin', 'Montserrat-700-latin', 'Gloock-latin', 'Caveat-logo',
    ...['400', '500', '600', '700'].flatMap((w) => [`figtree-latin-${w}-normal`, `figtree-latin-ext-${w}-normal`])].map((n) => [`/fonts/${n}.woff2`, 'font/woff2'])),
  // Loops on the landing page: examples from X (labelled as not made here), and `vitc` and `a5`, made in this studio.
  ...Object.fromEntries(['skin', 'coffee', 'gummies', 'jacket', 'serum', 'jar', 'machine', 'mountain', 'talk', 'pouch', 'vitc', 'a5'].flatMap((n) => [[`/ex/${n}.mp4`, 'video/mp4'], [`/ex/${n}.jpg`, 'image/jpeg']])),
  '/ex/vitc-sound.mp4': 'video/mp4',
  '/img/cutout.webp': 'image/webp',
  '/img/og.jpg': 'image/jpeg',
  ...Object.fromEntries(['sample', 'product-vitc'].map((n) => [`/img/${n}.jpg`, 'image/jpeg'])),
};
const PUBLIC = {
  '/': ['landing.html', 'text/html; charset=utf-8'],
  '/landing.css': ['landing.css', 'text/css; charset=utf-8'],
  '/landing.js': ['landing.js', 'text/javascript; charset=utf-8'],
};
const TYPE_OF = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', mp4: 'video/mp4' };

// With `access`, "/" is the public landing page and the studio, its data and its media need a key.
// What a browser sees at an address that does not exist. API calls keep their JSON answer.
const NOT_FOUND = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found</title><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/style.css"></head><body class="missing"><main><h1>Page not found</h1><p>There is no page at this address.</p><p><a href="/">Go to the home page</a></p></main></body></html>`;

export function createApp({ studio, need = async () => {}, demo, preset = false, access = null, contact = '', hosted = false, log = () => {} }) {
  const config = {
    demo, preset, choices: CHOICES, seconds: SECONDS, aspects: ASPECTS, resolution: RESOLUTION,
    areas: AREAS,
    lengths: LENGTHS.map(({ arc, ...l }) => ({ ...l, shots: shotCount(l.seconds), least: spokenMin(l.seconds), most: spokenLimit(l.seconds), words: Object.fromEntries(Object.keys(PACES).map((p) => [p, { least: spokenMin(l.seconds, p), most: spokenLimit(l.seconds, p) }])) })),
    paces: Object.entries(PACES).map(([id, p]) => ({ id, label: p.label })),
    prices: { video: Array.from({ length: SECONDS.max + 1 }, (_, s) => videoPrice(s)), sheet: [0, 1, 2, 3].map(sheetPrice) },
    types: Object.entries(TYPES).map(([id, t]) => ({ id, label: t.label, bestFor: t.bestFor, needs: t.needs, who: t.who, seconds: Math.min(t.seconds, SECONDS.max), spoken: Boolean(t.spoken), checks: t.checks })),
    silence: SILENCE, tail: TAIL,
    angles: ANGLES,
    packPrice: Object.fromEntries(LENGTHS.map(({ seconds }) => [seconds, Math.round(videoPrice(seconds) * 3000) / 1000])),
  };

  if (access) studio.useCodes?.(access);

  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
    res.end(JSON.stringify(body));
  };

  const missingPage = (req, res, pathname) => {
    if (/^\/(api|media)\//.test(pathname) || !/\btext\/html\b/.test(req.headers.accept ?? '')) return send(res, 404, { error: 'Not found.' });
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'self'" });
    res.end(NOT_FOUND);
  };

  async function body(req, max = 40_000_000) {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      if ((size += c.length) > max) throw Object.assign(new Error('Those photos are too large.'), { status: 413 });
      chunks.push(c);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw Object.assign(new Error('Bad request.'), { status: 400 }); }
  }

  // Text is compressed once per version of the file and kept.
  const packed = new Map();

  // `cache` defaults to the careful answer, for whatever sits behind a key.
  function file(res, req, full, type, cache = 'private, no-cache') {
    const stat = statSync(full);
    if (!stat.size) throw Object.assign(new Error('Not found.'), { status: 404 }); // an empty file has no last byte to send up to
    const text = /^text\//.test(type);
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    const gzip = text && !range && /\bgzip\b(?!\s*;\s*q=0(?![.\d]))/.test(req.headers['accept-encoding'] ?? '');
    const etag = `"${stat.size.toString(16)}-${Math.round(stat.mtimeMs).toString(16)}${gzip ? '-gz' : ''}"`;
    const headers = {
      'Content-Type': type, 'Cache-Control': cache, 'ETag': etag, 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; script-src 'self'",
      ...(text ? { Vary: 'Accept-Encoding' } : {}),
    };
    if ((req.headers['if-none-match'] ?? '').split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) {
      res.writeHead(304, headers);
      return res.end();
    }
    if (gzip) {
      let kept = packed.get(full);
      if (kept?.etag !== etag) packed.set(full, kept = { etag, data: gzipSync(readFileSync(full)) });
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': kept.data.length });
      return res.end(kept.data);
    }
    const { size } = stat;
    let start = 0, end = size - 1, status = 200;
    if (range && (range[1] || range[2])) {
      start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end) { res.writeHead(416); return res.end(); }
      status = 206;
    }
    res.writeHead(status, {
      ...headers, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
      ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}),
    });
    // pipeline closes the file when the browser drops the download.
    pipeline(createReadStream(full, { start, end }), res, () => {});
  }

  return createServer(async (req, res) => {
    try {
      const port = req.socket.localPort;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      // A hosted app gets its public name from the platform, so there is no fixed list to hold it to.
      if (!hosted && !hosts.includes(req.headers.host)) return send(res, 403, { error: 'Wrong host.' });
      const { pathname } = new URL(req.url, 'http://local');
      const who = access?.who(req) ?? null;
      const locked = Boolean(access) && !who;
      // A job belongs to the key that made it. Jobs saved before there were keys belong to nobody and stay visible.
      const mine = (jobId) => {
        const job = studio.get(jobId);
        if (access && job.owner && job.owner !== who) throw Object.assign(new Error('No such job.'), { status: 404 });
        return job;
      };

      if (req.method === 'GET') {
        // Names carry no version and are used again for new files, so the browser asks each time and gets a 304 when nothing changed.
        if (ASSETS[pathname]) return file(res, req, join(root, 'public', pathname), ASSETS[pathname], 'public, no-cache');
        if (pathname === '/tokens.css') return file(res, req, join(root, 'public', 'tokens.css'), 'text/css; charset=utf-8', 'no-cache');
        if (access) {
          if (PUBLIC[pathname]) return file(res, req, join(root, 'public', PUBLIC[pathname][0]), PUBLIC[pathname][1], 'no-cache');
          if (pathname === '/api/session') return send(res, 200, { name: who, ready: access.hasKeys(), contact });
          if (pathname === '/studio') {
            if (locked) { res.writeHead(302, { Location: '/#enter', 'Cache-Control': 'no-store' }); return res.end(); }
            return file(res, req, join(root, 'public', 'index.html'), 'text/html; charset=utf-8');
          }
          if (locked && (pathname.startsWith('/api/') || pathname.startsWith('/media/'))) return send(res, 401, { error: 'Enter your access key.' });
        }
        if (STATIC[pathname]) return file(res, req, join(root, 'public', STATIC[pathname][0]), `${STATIC[pathname][1]}; charset=utf-8`, pathname === '/' ? 'private, no-cache' : 'no-cache');
        const m = MEDIA_PATH.exec(pathname);
        if (m) { mine(m[1]); await need(`jobs/${m[1]}/${m[2]}`); return file(res, req, studio.file(m[1], m[2]), TYPE_OF[m[2].split('.').pop()], 'private, no-store'); }
        if (pathname === '/api/lessons') return send(res, 200, { lessons: studio.lessons(who) });
        if (pathname === '/api/people') return send(res, 200, studio.kept(who));
        if (pathname === '/api/config') return send(res, 200, { ...config, money: studio.money(), pro: access ? access.admin(req) : true, codeVideos: access?.limit(who) ?? null, tries: TRIES });
        if (pathname === '/api/jobs') return send(res, 200, { jobs: studio.recent(access ? who : undefined) });
        const one = /^\/api\/jobs\/([a-f0-9]{12})$/.exec(pathname);
        if (one) { const job = mine(one[1]); return send(res, 200, { job, demo: studio.demo(job), pack: studio.pack(job), money: studio.money() }); }
        return missingPage(req, res, pathname);
      }

      // Another website open in the same browser must not be able to spend: same origin and JSON only.
      // Behind a proxy the Host header may not be the public name. Sec-Fetch-Site is set by the browser; a page cannot fake it.
      const own = hosted
        ? req.headers['sec-fetch-site'] === 'same-origin' || [req.headers.host, req.headers['x-forwarded-host']].some((h) => h && req.headers.origin === `https://${h}`)
        : hosts.some((h) => req.headers.origin === `http://${h}`);
      if (req.method !== 'POST' || !own || !req.headers['content-type']?.startsWith('application/json')) {
        return send(res, 403, { error: 'Refused.' });
      }
      if (locked && pathname !== '/api/enter' && pathname !== '/api/leave') return send(res, 401, { error: 'Enter your access key.' });
      const input = await body(req, locked ? 2000 : 40_000_000);
      if (!input || typeof input !== 'object' || Array.isArray(input)) return send(res, 400, { error: 'Bad request.' });
      if (access) {
        if (pathname === '/api/enter') {
          const { name, cookie } = access.enter(input.key);
          return send(res, 200, { name }, { 'Set-Cookie': cookie });
        }
        if (pathname === '/api/leave') return send(res, 200, {}, { 'Set-Cookie': access.leave(req) });
      }
      if (pathname === '/api/lessons/forget') { studio.forget(String(input.id), who); return send(res, 200, { lessons: studio.lessons(who) }); }
      // A one-video code must not be able to use up the whole budget on pictures.
      const within = (kind, more = 1) => {
        const videos = access?.limit(who);
        if (videos !== undefined && studio.used(who)[kind] + more > videos * TRIES[kind]) throw Object.assign(new Error('This code has used all its tries.'), { status: 403 });
      };
      // Before any job exists. What was sent is never logged.
      if (pathname === '/api/read') return send(res, 200, { draft: await studio.read(input, who) });
      // The same words and photos go to the product reader early; the answer is used only if the video is then made from them.
      if (pathname === '/api/ahead') return send(res, 202, { reading: studio.readAhead(input, who) });
      // The Pro tab belongs to the person who runs the studio.
      const admin = access ? access.admin(req) : true;
      const forAdmin = () => { if (!admin) throw Object.assign(new Error('Only the studio owner can use the Pro tab.'), { status: 403 }); };
      if (pathname === '/api/jobs') {
        if (input.pro === true) forAdmin();
        within('draws', 2); // the presenter and the place, counted now although they are drawn later
        const job = studio.create(input, who);
        studio.run(job.id).catch((e) => console.error('run', e.message));
        return send(res, 201, { job, money: studio.money() });
      }
      const m = /^\/api\/jobs\/([a-f0-9]{12})\/(sheet|script|line|style|idea|facts|say|video|resolve|feedback|keep|hide|pick|more|finish|post|rate|brief|plan)$/.exec(pathname);
      if (!m) return send(res, 404, { error: 'Not found.' });
      const [, jobId, action] = m;
      // A demo is only filmed and checked on; everything else is done on its whole video.
      const { clipOf } = mine(jobId);
      if (clipOf && action !== 'video' && action !== 'resolve') return send(res, 404, { error: 'Not found.' });
      if (action === 'brief' || action === 'plan') forAdmin();
      // The action may read the pictures of this video, or of the others in its pack. Before the counting below, which must not wait.
      const shown = studio.get(jobId);
      await need(...[shown, ...studio.pack(shown), studio.demo(shown), clipOf ? studio.get(clipOf) : null].filter(Boolean).map((j) => `jobs/${j.id}/`));
      const kind = ['character', 'character2', 'environment2'].includes(input.kind) ? input.kind : 'environment';
      // Counted before the request is sent, so two clicks cannot both get through.
      if (action === 'sheet') studio.mayDraw(jobId, kind);
      if (['script', 'style', 'line', 'idea', 'facts', 'say', 'post'].includes(action)) within('writes');
      const giveBack = action === 'video' && !clipOf ? access?.take(who) : null;
      let out;
      try {
        out = action === 'sheet' ? { job: studio.get(jobId), done: studio.run(jobId, [kind]) }
        : action === 'script' ? (input.note !== undefined ? studio.rewrite(jobId, input.note) : studio.tryAgain(jobId, input.prompt))
        : action === 'pick' ? studio.pick(jobId, input)
        : action === 'brief' ? await studio.approveBrief(jobId, input)
        : action === 'plan' ? studio.replan(jobId, input)
        : action === 'more' ? studio.more(jobId)
        : action === 'finish' ? { job: studio.finish(jobId, input) }
        : action === 'post' ? studio.post(jobId)
        : action === 'line' ? studio.useLine(jobId, input.index)
        : action === 'style' ? studio.restyle(jobId)
        : action === 'idea' ? studio.useIdea(jobId, input.index)
        : action === 'facts' ? studio.setFacts(jobId, input)
        : action === 'say' ? studio.useWords(jobId, input)
        : action === 'video' ? studio.generate(jobId, input.key, access ? who : null)
        : action === 'resolve' ? studio.resolve(jobId, input.action)
        : action === 'keep' ? { job: studio.keep(jobId) }
        : action === 'rate' ? { job: studio.rate(jobId, input.verdict) }
        : action === 'hide' ? { job: studio.hide(jobId, input.hidden !== false) }
        : { job: studio.feedback(jobId, input.verdict, input.note) };
      } catch (e) { giveBack?.(); throw e; }
      out.done?.catch((e) => console.error(action, e.message));
      return send(res, 202, { job: out.job, demo: studio.demo(out.job), ...(out.pack ? { pack: out.pack } : {}), money: studio.money() });
    } catch (e) {
      if (!e.status) console.error(e);
      // The address is left out: it is whatever the caller typed.
      log(`server request_failed method=${req.method === 'POST' ? 'POST' : 'GET'} status=${e.status ?? (e.code === 'ENOENT' ? 404 : 500)}`);
      if (!res.headersSent) send(res, e.status ?? (e.code === 'ENOENT' ? 404 : 500), { error: e.status ? e.message : 'Something went wrong. See the terminal.' });
    }
  });
}

/**
 * Listens before the saved data is back. The public pages are answered at once; what needs the saved data waits for `open`.
 * A host that sleeps when nobody visits starts again on the next visit, and that visitor should see the page, not a wait.
 */
export function createFront({ hosted = false } = {}) {
  let app = null, open;
  const opened = new Promise((resolve) => { open = (real) => { app = real; resolve(); }; });
  // Knows nobody and holds nothing: it is only ever asked for the public files below.
  const early = createApp({ studio: {}, access: { who: () => null }, hosted });
  const isPublic = (req) => {
    const path = req.url.split('?')[0];
    return req.method === 'GET' && (Object.hasOwn(PUBLIC, path) || Object.hasOwn(ASSETS, path) || path === '/tokens.css');
  };
  const server = createServer(async (req, res) => {
    if (!app && isPublic(req)) return early.emit('request', req, res);
    if (!app) await opened;
    if (!res.destroyed) app.emit('request', req, res);
  });
  return { server, open };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const demoAll = process.argv.includes('--demo');
  const dir = process.env.UGC_DATA ?? join(root, demoAll ? 'data-demo' : 'data');
  // The root package.json (what a host runs) passes --hosted. Cloud Run sets K_SERVICE; HOSTED=1 does the same.
  const hosted = Boolean(process.argv.includes('--hosted') || process.env.HOSTED || process.env.K_SERVICE);
  // AI Studio expects port 3000; Cloud Run says which one in PORT.
  const port = Number(process.env.PORT) || (hosted ? 3000 : 4321);
  const address = hosted ? '0.0.0.0' : '127.0.0.1';
  const front = createFront({ hosted });
  front.server.listen(port, address);
  const cloud = cloudFrom(process.env, dir);
  // With a database, the secrets kept there fill whatever the host does not set itself.
  const env = { ...(await cloud?.config()), ...Object.fromEntries(Object.entries(process.env).filter(([, v]) => v)) };
  const key = demoAll ? '' : env.OPENROUTER_API_KEY;
  const media = key ? openrouter(key) : demoMedia;
  // With a database, the data folder is filled from it before anything reads it.
  if (cloud) {
    const { now, later } = await cloud.restore();
    console.log(`Database: ${now} files restored, ${later} more fetched when asked for.`);
  };
  const keep = () => cloud?.sync().catch((e) => console.error('database', e.message));
  const studio = createStudio({
    dir,
    durable: cloud?.sync,
    agents: key ? createAgents(key) : demoAgents,
    media,
    persona: newPerson,
    jev: key ? createJev(key) : null,
    cap: parseCap(env.MAX_SPEND_USD),
    log: console.log,
  });
  const demo = key ? 'none' : 'all';
  // Demo mode gets a throwaway key so it can be tried without setting one up.
  const demoKey = demoAll ? `demo-${randomBytes(4).toString('hex')}` : null;
  // A copy taken from git has no keys.json: it uses the fingerprints in hosted-keys.json. The ACCESS_KEYS secret adds to them.
  const file = join(root, 'keys.json'), shared = join(root, 'hosted-keys.json');
  const listed = hostedKeys(process.env.ACCESS_KEYS, !existsSync(file) && existsSync(shared) ? readFileSync(shared, 'utf8') : '');
  const access = createAccess({ file, listed, usedFile: join(dir, 'code-use.json'), hosted, extra: demoKey ? [{ name: 'Demo', key: demoKey }] : [] });
  const app = createApp({ studio, need: cloud?.need, demo, access, hosted, contact: env.CONTACT ?? '', log: console.log });
  if (cloud) {
    // After each answer, and on a timer for work that finishes between requests.
    app.prependListener('request', (req, res) => res.on('finish', keep));
    setInterval(keep, 5000).unref();
    process.on('SIGTERM', () => keep().finally(() => process.exit(0)));
  }
  front.open(app);
  console.log(`UGC studio on http://${address}:${port}  (demo: ${demo}${hosted ? ', hosted' : ''}, shared keys: ${listed.length})`);
  if (demoKey) console.log(`Demo access key: ${demoKey}`);
  else if (!access.hasKeys()) console.log('No access keys yet. Here: npm run key -- "My shop". Hosted: set the ACCESS_KEYS secret.');
}
