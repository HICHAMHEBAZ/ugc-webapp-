// Captions, price and call to action drawn on a canvas over the finished video. The browser shapes the
// Arabic, so it is spelled exactly as written, and the preview and the export run the same drawing code.
// Nothing here touches the DOM until it is called: the pure functions are tested in Node.

export const LOOKS = { bold: 'Bold', clean: 'Clean', box: 'Box' };

const END_SECONDS = 2;
const ACCENT = '#f07f1c';
const INK = '#14110e';
const NBSP = '\u00a0';
const FONT = 'Figtree, "Segoe UI", "Geeza Pro", "Noto Sans Arabic", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';
const STRONG_RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;
const MIMES = [
  'video/mp4;codecs="avc1.640028,mp4a.40.2"', 'video/mp4;codecs="avc1.42E01F,mp4a.40.2"', 'video/mp4',
  'video/webm;codecs="vp9,opus"', 'video/webm;codecs="vp8,opus"', 'video/webm',
];
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** True when the first letter reads right to left; digits and punctuation do not decide. */
export function rtl(text) {
  for (const ch of String(text ?? '')) if (/\p{L}/u.test(ch)) return STRONG_RTL.test(ch);
  return false;
}

/** Words as they are spoken. A mark typed on its own ("fatigué ?") stays with its word, so it never starts a caption. */
function wordsOf(text) {
  const out = [];
  let lead = '';
  for (const token of String(text ?? '').split(/[ \t\r\n]+/).filter(Boolean)) {
    if (/[\p{L}\p{N}]/u.test(token)) { out.push(lead + token); lead = ''; }
    else if (/^[«“‘([{¿¡]+$/.test(token) || !out.length) lead += token + NBSP;
    else out[out.length - 1] += NBSP + token;
  }
  return out;
}

const size = (words) => words.join(' ').length;
const endsPhrase = (word) => /[.,!?;:…،؛؟۔]["'»”’)\]]*$/.test(word);

/** One phrase cut into groups of 2 to 4 words and about 22 characters, as even as they come. */
function cut(words) {
  const best = [{ cost: 0, groups: [] }];
  for (let end = 1; end <= words.length; end++) {
    for (let start = Math.max(0, end - 4); start < end; start++) {
      const group = words.slice(start, end);
      const long = Math.max(0, size(group) - 22);
      const cost = best[start].cost + 100 + long * long * 10 + (group.length === 1 ? 150 : 0) + (size(group) - 16) ** 2 / 4;
      if (!best[end] || cost < best[end].cost) best[end] = { cost, groups: [...best[start].groups, group] };
    }
  }
  return best[words.length].groups;
}

function chunksOf(words) {
  const phrases = [[]];
  for (const word of words) {
    phrases.at(-1).push(word);
    if (endsPhrase(word)) phrases.push([]);
  }
  const chunks = phrases.filter((p) => p.length).flatMap(cut);
  // A word left alone by punctuation joins its neighbour when both still fit.
  for (let i = 0; i < chunks.length; i++) {
    if (chunks[i].length > 1) continue;
    for (const j of [i + 1, i - 1]) {
      if (!chunks[j]) continue;
      const joined = j > i ? [...chunks[i], ...chunks[j]] : [...chunks[j], ...chunks[i]];
      if (joined.length <= 4 && size(joined) <= 22) { chunks.splice(Math.min(i, j), 2, joined); i = Math.min(i, j); break; }
    }
  }
  return chunks;
}

/**
 * Caption chunks with a time for every word, by letter count inside the voiced spans.
 * `speech` is what speechSpans() heard; without it the line is assumed to fill the video but for `silence` seconds at each end.
 */
export function captionsFrom(text, seconds, { silence = 0.3, speech = null } = {}) {
  const chunks = chunksOf(wordsOf(text));
  if (!chunks.length || !(seconds > 0)) return [];
  let spans = (speech ?? []).map((s) => ({ from: clamp(s.from, 0, seconds), to: clamp(s.to, 0, seconds) })).filter((s) => s.to > s.from).sort((a, b) => a.from - b.from);
  if (!spans.length) {
    const edge = clamp(silence, 0, seconds / 4);
    spans = [{ from: edge, to: seconds - edge }];
  }
  const voiced = spans.reduce((sum, s) => sum + s.to - s.from, 0);
  const weight = (word) => (word.match(/[\p{L}\p{N}]/gu)?.length ?? 0) + 1;
  const total = chunks.flat().reduce((sum, w) => sum + weight(w), 0);
  // Positions below are seconds of speech, pauses left out.
  let sum = 0;
  const edges = chunks.map((c) => (sum += c.reduce((n, w) => n + weight(w), 0)) / total * voiced);
  // A pause heard near the end of a chunk is where that chunk ended, so later words do not drift.
  const anchors = [[0, 0]];
  let gap = 0;
  for (let i = 0; i < spans.length - 1; i++) {
    gap += spans[i].to - spans[i].from;
    const near = edges.slice(0, -1).filter((e) => e > anchors.at(-1)[0]).sort((a, b) => Math.abs(a - gap) - Math.abs(b - gap))[0];
    if (near !== undefined && Math.abs(near - gap) < 0.45 && gap > anchors.at(-1)[1]) anchors.push([near, gap]);
  }
  anchors.push([voiced, voiced]);
  const warp = (p) => {
    let i = 1;
    while (i < anchors.length - 1 && p > anchors[i][0]) i++;
    const [[a, x], [b, y]] = [anchors[i - 1], anchors[i]];
    return b > a ? x + (p - a) * (y - x) / (b - a) : y;
  };
  // At a pause a word starts after it and ends before it.
  const at = (p, starting) => {
    let left = p;
    for (const s of spans) {
      const length = s.to - s.from;
      if (left < length - 1e-6 || (!starting && left < length + 1e-6)) return Math.min(s.to, s.from + left);
      left -= length;
    }
    return spans.at(-1).to;
  };
  const round = (t) => Math.round(t * 1000) / 1000;
  let done = 0;
  return chunks.map((chunk) => {
    const words = chunk.map((word) => {
      const from = round(at(warp(done / total * voiced), true));
      done += weight(word);
      return { text: word, from, to: round(at(warp(done / total * voiced), false)) };
    });
    return { from: words[0].from, to: words.at(-1).to, words };
  });
}

/** The parts of a sound file where someone is talking, judged by loudness; null when that cannot be told. */
export async function speechSpans(url) {
  try {
    const data = await (await fetch(url)).arrayBuffer();
    const audio = await new OfflineAudioContext(1, 1, 22050).decodeAudioData(data);
    const samples = audio.getChannelData(0);
    const step = Math.round(audio.sampleRate * 0.02);
    const loud = [];
    for (let i = 0; i + step <= samples.length; i += step) {
      let sum = 0;
      for (let j = i; j < i + step; j++) sum += samples[j] * samples[j];
      loud.push(Math.sqrt(sum / step));
    }
    const sorted = [...loud].sort((a, b) => a - b);
    const [floor, peak] = [sorted[Math.floor(sorted.length * 0.1)], sorted[Math.floor(sorted.length * 0.95)]];
    if (!(peak > 0.005)) return null;
    const limit = Math.max(peak * 0.12, Math.min(floor * 2.5, peak * 0.4));
    const spans = [];
    loud.forEach((level, i) => {
      if (level < limit) return;
      const from = i * 0.02;
      if (spans.length && from - spans.at(-1).to < 0.25) spans.at(-1).to = from + 0.02;
      else spans.push({ from, to: from + 0.02 });
    });
    const voiced = spans.filter((s) => s.to - s.from >= 0.12);
    return voiced.length ? voiced : null;
  } catch {
    return null;
  }
}

const pickMime = () => (typeof MediaRecorder === 'undefined' ? undefined : MIMES.find((m) => MediaRecorder.isTypeSupported(m)));
const extOf = (mime) => (mime.startsWith('video/mp4') ? 'mp4' : 'webm');

/** Whether this browser can save the finished video, and as what. */
export function canExport() {
  const mime = pickMime();
  const reason = !mime || !globalThis.HTMLCanvasElement?.prototype.captureStream ? 'This browser cannot save the video. Open the studio in a current Chrome, Edge or Safari.'
    : !(globalThis.AudioContext || globalThis.webkitAudioContext) ? 'This browser cannot keep the sound. Open the studio in a current Chrome, Edge or Safari.' : '';
  return reason ? { ok: false, ext: null, reason } : { ok: true, ext: extOf(mime), reason: '' };
}

/* Drawing. Sizes are fractions of `u`, so any frame size looks the same. */

const font = (px) => `700 ${Math.round(px)}px ${FONT}`;

/** Words on one or two lines of even length, shrunk until the longer one fits. */
function wrap(ctx, words, px, maxWidth) {
  ctx.font = font(px);
  const space = ctx.measureText(' ').width * 1.15;
  const widths = words.map((w) => ctx.measureText(w).width);
  const width = (a, b) => widths.slice(a, b).reduce((s, w) => s + w, 0) + space * (b - a - 1);
  let splits = [[0, words.length]];
  if (width(0, words.length) > maxWidth && words.length > 1) {
    let at = 1;
    for (let i = 2; i < words.length; i++) if (Math.max(width(0, i), width(i, words.length)) < Math.max(width(0, at), width(at, words.length))) at = i;
    splits = [[0, at], [at, words.length]];
  }
  const fit = Math.min(1, maxWidth / Math.max(...splits.map(([a, b]) => width(a, b))));
  return {
    px: px * fit,
    space: space * fit,
    lines: splits.map(([a, b]) => ({ width: width(a, b) * fit, words: words.slice(a, b).map((text, i) => ({ text, width: widths[a + i] * fit, index: a + i })) })),
  };
}

/** Left-to-right drawing order of a line's words; a run in the other direction keeps its own order. */
function visual(words, base) {
  const flips = (w) => (base ? !STRONG_RTL.test(w.text) : STRONG_RTL.test(w.text));
  const runs = [];
  for (const word of words) {
    if (runs.length && runs.at(-1).flip === flips(word)) runs.at(-1).words.push(word);
    else runs.push({ flip: flips(word), words: [word] });
  }
  if (base) runs.reverse();
  return runs.flatMap((run) => (run.flip !== base ? [...run.words].reverse() : run.words));
}

function box(ctx, x, y, w, h, r, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
  ctx.fill();
}

function shadow(ctx, u, strength) {
  ctx.shadowColor = `rgba(0,0,0,${strength})`;
  ctx.shadowBlur = strength ? u * 0.014 : 0;
  ctx.shadowOffsetY = strength ? u * 0.005 : 0;
}

/** One caption chunk, its last line ending at `bottom`. */
function drawCaption(ctx, s, chunk, t, bottom) {
  const { u, W } = s;
  const look = s.options.look;
  const base = s.baseRtl;
  const px = u * { bold: 0.084, clean: 0.07, box: 0.068 }[look] * (base ? 1.06 : 1);
  const pad = look === 'box' ? u * 0.028 : u * 0.012;
  const layout = wrap(ctx, chunk.words.map((w) => w.text), px, W * 0.84 - pad * 2);
  // Arabic marks and descenders need more room between lines than Latin.
  const lineHeight = layout.px * (base ? 1.55 : 1.28);
  const current = chunk.words.reduce((found, w, i) => (t >= w.from ? i : found), 0);
  ctx.font = font(layout.px);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.direction = base ? 'rtl' : 'ltr';
  ctx.lineJoin = 'round';
  layout.lines.forEach((line, n) => {
    const y = bottom - lineHeight * (layout.lines.length - n - 0.5);
    let x = (W - line.width) / 2;
    if (look === 'box') box(ctx, x - pad, y - lineHeight / 2, line.width + pad * 2, lineHeight + 1, u * 0.022, 'rgba(14,12,10,0.78)');
    for (const word of visual(line.words, base)) {
      // textAlign left: the word starts at x whichever way it reads.
      if (look !== 'box') {
        shadow(ctx, u, look === 'bold' ? 0.55 : 0.85);
        ctx.strokeStyle = look === 'bold' ? INK : 'rgba(20,17,14,0.78)';
        ctx.lineWidth = layout.px * (look === 'bold' ? 0.19 : 0.12);
        ctx.strokeText(word.text, x, y);
        shadow(ctx, u, 0);
      }
      ctx.fillStyle = look === 'bold' && word.index === current ? ACCENT : '#fff';
      ctx.fillText(word.text, x, y);
      x += word.width + layout.space;
    }
  });
}

/** A short string (price or call to action) centred in a rounded pill; returns its size so callers can place it. */
function pill(ctx, s, text, { px, maxWidth, fill, color, x, y, anchor = 'center' }) {
  const padX = px * 0.7;
  const layout = wrap(ctx, wordsOf(text), px, maxWidth - padX * 2);
  const lineHeight = layout.px * (rtl(text) ? 1.5 : 1.25);
  const width = Math.max(...layout.lines.map((l) => l.width)) + padX * 2;
  const height = lineHeight * layout.lines.length + layout.px * 0.5;
  const left = anchor === 'left' ? x : anchor === 'right' ? x - width : x - width / 2;
  if (y !== undefined) {
    shadow(ctx, s.u, 0.35);
    box(ctx, left, y, width, height, Math.min(height / 2, layout.px * 0.95), fill);
    shadow(ctx, s.u, 0);
    ctx.font = font(layout.px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = rtl(text) ? 'rtl' : 'ltr';
    ctx.fillStyle = color;
    layout.lines.forEach((line, i) => ctx.fillText(line.words.map((w) => w.text).join(' '), left + width / 2, y + layout.px * 0.25 + lineHeight * (i + 0.5)));
  }
  return { width, height };
}

/** The video or picture filling the frame. */
function cover(ctx, source, W, H) {
  const w = source.videoWidth || source.naturalWidth || W;
  const h = source.videoHeight || source.naturalHeight || H;
  const scale = Math.max(W / w, H / h);
  // A picture with clear parts must not leave the last frame showing through.
  ctx.fillStyle = '#e9e7e4';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(source, (W - w * scale) / 2, (H - h * scale) / 2, w * scale, h * scale);
}

function drawEndCard(ctx, s, source, since) {
  const { W, H, u } = s;
  const show = clamp(since / 0.3, 0, 1);
  ctx.save();
  if (typeof ctx.filter === 'string') {
    const blur = u * 0.02 * show;
    ctx.filter = `blur(${blur}px)`;
    // Overscan so the blur does not fade out at the edges.
    ctx.translate(-blur * 2, -blur * 2);
    cover(ctx, source, W + blur * 4, H + blur * 4);
  } else cover(ctx, source, W, H);
  ctx.restore();
  ctx.fillStyle = `rgba(14,12,10,${0.62 * show})`;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = show;
  const { price, cta } = s.options;
  const priceLayout = price ? wrap(ctx, wordsOf(price), u * 0.17, W * 0.84) : null;
  const priceHeight = priceLayout ? priceLayout.px * 1.35 * priceLayout.lines.length : 0;
  const ctaStyle = { px: u * 0.058, maxWidth: W * 0.84, fill: ACCENT, color: INK, x: W / 2 };
  const ctaHeight = cta ? pill(ctx, s, cta, ctaStyle).height : 0;
  const gap = price && cta ? u * 0.07 : 0;
  let y = H * 0.47 - (priceHeight + gap + ctaHeight) / 2;
  if (priceLayout) {
    ctx.font = font(priceLayout.px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.direction = rtl(price) ? 'rtl' : 'ltr';
    ctx.fillStyle = '#fff';
    shadow(ctx, u, 0.5);
    for (const line of priceLayout.lines) {
      ctx.fillText(line.words.map((w) => w.text).join(' '), W / 2, y + priceLayout.px * 0.68);
      y += priceLayout.px * 1.35;
    }
    shadow(ctx, u, 0);
  }
  if (cta) pill(ctx, s, cta, { ...ctaStyle, y: y + gap });
  ctx.restore();
}

/** The whole picture at time `t`. `s` holds the frame size, the video length, the options and the caption chunks. */
function paint(ctx, s, source, t) {
  const { W, H, u, seconds, options, captions } = s;
  ctx.save();
  if (s.end && t >= seconds) {
    drawEndCard(ctx, s, source, t - seconds);
    ctx.restore();
    return;
  }
  cover(ctx, source, W, H);
  // TikTok and Reels cover the bottom fifth with their own words and buttons.
  let bottom = H * 0.765;
  if (!s.end && options.cta && t >= Math.max(0, seconds - END_SECONDS)) {
    const style = { px: u * 0.052, maxWidth: W * 0.84, fill: ACCENT, color: INK, x: W / 2 };
    const top = H * 0.785 - pill(ctx, s, options.cta, style).height;
    pill(ctx, s, options.cta, { ...style, y: top });
    bottom = top - u * 0.025;
  }
  if (options.captions) {
    const i = captions.findLastIndex((c) => t >= c.from - 0.05);
    // A chunk stays a moment after its last word, never into the next one.
    if (i >= 0 && t < Math.min(captions[i + 1]?.from - 0.05 || Infinity, captions[i].to + 0.4)) drawCaption(ctx, s, captions[i], t, bottom);
  }
  const from = seconds * 2 / 3;
  if (options.price && t >= from) {
    const come = clamp((t - from) / 0.25, 0, 1);
    const right = rtl(options.cta || options.text || options.price);
    ctx.globalAlpha = come;
    // High in the corner where the reading starts, clear of the face in a talking shot.
    pill(ctx, s, options.price, {
      px: u * 0.066 * (0.85 + 0.15 * come), maxWidth: W * 0.6, fill: ACCENT, color: INK,
      x: right ? W * 0.93 : W * 0.07, y: H * 0.095, anchor: right ? 'right' : 'left',
    });
  }
  ctx.restore();
}

/* Playing and saving. */

/** Calls `fn(now)` at the next animation frame, or a thirtieth of a second later when none come, so a recording keeps its 30 frames. Returns the cancel. */
function nextFrame(fn) {
  const run = () => { cancel(); fn(performance.now()); };
  const id = requestAnimationFrame(run);
  const timer = setTimeout(run, 34);
  const cancel = () => { cancelAnimationFrame(id); clearTimeout(timer); };
  return cancel;
}

const once = (node, ok, signal) => new Promise((resolve, reject) => {
  const done = (event) => {
    node.removeEventListener(ok, done);
    node.removeEventListener('error', done);
    signal?.removeEventListener('abort', done);
    if (event.type === ok) resolve();
    else reject(event.type === 'abort' ? new DOMException('Stopped', 'AbortError') : new Error('The video could not be loaded.'));
  };
  node.addEventListener(ok, done);
  node.addEventListener('error', done);
  signal?.addEventListener('abort', done);
});

function videoElement(src) {
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.src = src;
  return video;
}

/** '9:16', '4:5' or a number (width over height) as a frame with a 720 px short side. */
function frameFor(aspect) {
  const [w, h] = String(aspect ?? '9:16').split(/[:/x]/).map(Number);
  const ratio = w > 0 ? w / (h > 0 ? h : 1) : 9 / 16;
  const even = (n) => Math.round(n / 2) * 2;
  return ratio <= 1 ? [720, even(720 / ratio)] : [even(720 * ratio), 720];
}

/**
 * Preview and export of one finished video (`src`), or of a still picture (`still`) held for `seconds`, on `canvas`.
 * set() takes { captions, look, text, price, cta, end }.
 */
export function createFinisher({ src, still, seconds = 6, aspect, canvas }) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const video = still ? null : videoElement(src);
  const image = still ? new Image() : null;
  const source = video ?? image;
  const state = { W: 0, H: 0, u: 0, seconds, end: false, baseRtl: false, captions: [], options: { captions: true, look: 'bold', text: '', price: '', cta: '', end: false } };
  const listeners = new Set();
  let speech = null;
  let loaded = false;
  let playing = false;
  let time = 0;
  let cancelTick = () => {};
  let clock = 0; // when playing past the video (or over a still): performance.now() at time 0
  let rendering = null;
  let destroyed = false;

  const duration = () => state.seconds + (state.end ? END_SECONDS : 0);
  const changed = () => { for (const fn of listeners) fn({ time, playing, duration: duration() }); };
  const draw = () => { if (loaded && !rendering && !destroyed) paint(ctx, state, source, time); };

  function rebuild() {
    const o = state.options;
    state.end = Boolean(o.end && (o.price || o.cta));
    state.baseRtl = rtl(o.text);
    state.captions = captionsFrom(o.text, state.seconds, { speech });
    time = Math.min(time, duration());
  }

  function stop() {
    playing = false;
    cancelTick();
    video?.pause();
  }

  function tick(now) {
    if (!playing) return;
    if (video && !video.ended && time < state.seconds) {
      time = video.currentTime;
      clock = 0;
    } else {
      clock ||= now - Math.max(time, video ? state.seconds : 0) * 1000;
      time = Math.min(duration(), (now - clock) / 1000);
    }
    if (time >= duration()) stop();
    draw();
    changed();
    if (playing) cancelTick = nextFrame(tick);
  }

  async function load() {
    if (video) {
      await once(video, 'loadeddata');
      if (Number.isFinite(video.duration) && video.duration > 0) state.seconds = video.duration;
      [state.W, state.H] = [video.videoWidth, video.videoHeight];
      speech = await speechSpans(src);
    } else {
      const arrived = once(image, 'load');
      image.src = still;
      await arrived;
      [state.W, state.H] = frameFor(aspect);
    }
    // Figtree has to be in before the first frame is measured.
    await document.fonts?.load(font(40)).catch(() => {});
    if (destroyed) return;
    [canvas.width, canvas.height] = [state.W, state.H];
    state.u = Math.min(state.W, state.H * 0.75);
    loaded = true;
    rebuild();
    draw();
    changed();
  }

  const onSeeked = () => { if (!playing) draw(); };
  video?.addEventListener('seeked', onSeeked);
  const ready = load();

  /** Records one pass into the canvas with the video's own sound, which the speakers never get. */
  async function record({ onprogress, signal }) {
    const can = canExport();
    if (!can.ok) throw new Error(can.reason);
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    // Made before the first await, while the click that asked for the export still counts.
    const audio = video ? new Audio() : null;
    audio?.resume();
    let player = null;
    let recorder = null;
    let stream = null;
    let cancel = () => {};
    try {
      await ready;
      signal.throwIfAborted();
      const total = duration();
      const length = state.seconds;
      const out = audio?.createMediaStreamDestination();
      if (video) {
        player = videoElement(src);
        await once(player, 'loadeddata', signal);
        audio.createMediaElementSource(player).connect(out);
      }
      const picture = player ?? image;
      paint(ctx, state, picture, 0);
      stream = canvas.captureStream(30);
      for (const track of out?.stream.getAudioTracks() ?? []) stream.addTrack(track);
      const mime = pickMime();
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000, audioBitsPerSecond: 128_000 });
      const parts = [];
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const stopped = new Promise((resolve, reject) => {
        recorder.onstop = resolve;
        recorder.onerror = (e) => reject(e.error ?? new Error('The video could not be saved.'));
      });
      recorder.start(1000);
      recorder.pause();

      await new Promise((resolve, reject) => {
        let t = 0;
        let last = 0; // performance.now() of the previous step, 0 after a pause
        let moved = performance.now();
        let waiting = false;
        const finish = (error) => {
          cancel();
          document.removeEventListener('visibilitychange', visibility);
          signal.removeEventListener('abort', aborted);
          if (error) reject(error);
          else resolve();
        };
        const aborted = () => finish(signal.reason ?? new DOMException('Stopped', 'AbortError'));
        const schedule = () => { cancel(); cancel = nextFrame(step); };
        const step = () => {
          if (waiting || document.hidden) return;
          const now = performance.now();
          const before = t;
          if (player && !player.ended && t < length) t = player.currentTime;
          else t += last ? (now - last) / 1000 : 0;
          last = now;
          if (player?.ended && t < length) t = length;
          if (t > before) moved = now;
          if (now - moved > 15000) return finish(new Error('The video stopped playing, so it was not saved. Try again.'));
          // With no end card the video's own end is the end, so no sound is cut off.
          if (t >= (player && total === length ? total : total - 1 / 60)) return finish();
          paint(ctx, state, picture, t);
          onprogress?.(t / total, { paused: false });
          schedule();
        };
        // A hidden tab draws no frames, so the recording waits for it to come back instead of saving a frozen picture.
        const go = async () => {
          waiting = true;
          try {
            // Recording first: a few still frames at the start are better than a clipped first word.
            if (recorder.state === 'paused') recorder.resume();
            if (player && !player.ended && t < length) await player.play();
            if (document.hidden) return;
            waiting = false;
            last = 0;
            moved = performance.now();
            schedule();
          } catch (error) {
            finish(error);
          }
        };
        const visibility = () => {
          if (document.hidden) {
            waiting = true;
            player?.pause();
            if (recorder.state === 'recording') recorder.pause();
            onprogress?.(t / total, { paused: true });
          } else go();
        };
        document.addEventListener('visibilitychange', visibility);
        signal.addEventListener('abort', aborted);
        if (signal.aborted) aborted();
        else if (document.hidden) visibility();
        else go();
      });

      recorder.stop();
      await stopped;
      onprogress?.(1, { paused: false });
      return { blob: new Blob(parts, { type: mime.split(';')[0] }), ext: extOf(mime) };
    } finally {
      cancel();
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      for (const track of stream?.getTracks() ?? []) track.stop();
      if (player) {
        player.pause();
        player.removeAttribute('src');
        player.load();
      }
      audio?.close().catch(() => {});
    }
  }

  return {
    ready,
    set(options = {}) {
      Object.assign(state.options, options);
      if (!LOOKS[state.options.look]) state.options.look = 'bold';
      // The file being saved keeps the choices it started with.
      if (!loaded || rendering) return;
      rebuild();
      draw();
      changed();
    },
    play() {
      if (!loaded || playing || rendering || destroyed) return;
      if (time >= duration() - 0.05) this.seek(0);
      playing = true;
      clock = 0;
      if (video && time < state.seconds) video.play().catch(() => { stop(); changed(); });
      cancelTick = nextFrame(tick);
      changed();
    },
    pause() {
      if (!playing) return;
      stop();
      changed();
    },
    seek(t) {
      if (!loaded || rendering) return;
      time = clamp(Number(t) || 0, 0, duration());
      clock = 0;
      if (video) {
        video.currentTime = Math.min(time, Math.max(0, state.seconds - 0.04));
        if (playing && time < state.seconds) video.play().catch(() => {});
        else if (time >= state.seconds) video.pause();
      }
      draw();
      changed();
    },
    get playing() { return playing; },
    get duration() { return duration(); },
    get time() { return time; },
    /** Calls `fn({ time, playing, duration })` on every change; returns a function that stops it. */
    onchange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Saves the video with its captions, in real time. `onprogress(fraction, { paused })`; paused means the tab is hidden. */
    async render({ onprogress, signal } = {}) {
      if (rendering) throw new Error('The video is already being saved.');
      if (destroyed) throw new Error('This preview was closed.');
      stop();
      const control = new AbortController();
      const abort = () => control.abort(new DOMException('Stopped', 'AbortError'));
      if (signal?.aborted) abort();
      signal?.addEventListener('abort', abort);
      rendering = control;
      changed();
      try {
        return await record({ onprogress, signal: control.signal });
      } finally {
        signal?.removeEventListener('abort', abort);
        rendering = null;
        if (loaded && !destroyed) {
          rebuild();
          this.seek(time);
        }
      }
    },
    destroy() {
      destroyed = true;
      rendering?.abort(new DOMException('Stopped', 'AbortError'));
      stop();
      listeners.clear();
      if (video) {
        video.removeEventListener('seeked', onSeeked);
        video.removeAttribute('src');
        video.load();
      }
    },
  };
}
