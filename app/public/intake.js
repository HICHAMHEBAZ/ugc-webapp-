// What the browser does to the shop's files before they are sent: pictures made smaller, voice turned into WAV, screenshots cut.
// The CSP allows no fetch of data: URLs, so pictures are read back through an <img>.

export const MAX_VIDEO = 18 * 1024 * 1024, MAX_VOICE_SECONDS = 60;
const VOICE_RATE = 16000;

function toJpeg(source, width, height, max = 1536, sx = 0, sy = 0, sw = width, sh = height) {
  const k = Math.min(1, max / Math.max(sw, sh));
  const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(sw * k)), height: Math.max(1, Math.round(sh * k)) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; // a cut-out picture has no background, and JPEG would turn it black
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(source, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}
export async function shrink(file) {
  const img = await createImageBitmap(file);
  return toJpeg(img, img.width, img.height);
}
async function decoded(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
}
export async function shrinkUrl(dataUrl) {
  const img = await decoded(dataUrl);
  return toJpeg(img, img.naturalWidth, img.naturalHeight);
}
/** `box` is in fractions of the picture: the part of a screenshot that shows the product. */
export async function crop(dataUrl, { x, y, w, h }) {
  const img = await decoded(dataUrl), W = img.naturalWidth, H = img.naturalHeight;
  return toJpeg(img, W, H, 1536, x * W, y * H, w * W, h * H);
}

// A web address among the words: with http, or a name ending as shops do. An e-mail address is not one.
// No lookbehind: older iPhones cannot read it, and the whole page would stop.
const LINK = /(^|[^@\w.-])(https?:\/\/[^\s<>"]+|(?:[a-z0-9-]+\.)+(?:com|ma|net|org|shop|store|co|fr|io|me|info|biz|es|uk|de|ai|app)(?![\p{L}\p{N}-])(?:\/[^\s<>"]*)?)/iu;
/** The first address becomes the link to read; the rest stays as the shop's words. */
export function splitLink(words) {
  const found = LINK.exec(words);
  if (!found) return { url: '', text: words.trim() };
  const at = found.index + found[1].length, url = found[2].replace(/[.,;:!?)\]»،]+$/, '');
  return { url, text: `${words.slice(0, at)}${words.slice(at + url.length)}`.replace(/[ \t]{2,}/g, ' ').trim() };
}

const readUrl = (blob) => new Promise((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(r.result);
  r.onerror = () => fail(new Error('The file could not be read.'));
  r.readAsDataURL(blob);
});
const VIDEO = { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' };
export async function videoUrl(file) {
  const type = Object.values(VIDEO).includes(file.type) ? file.type : VIDEO[file.name.split('.').pop().toLowerCase()];
  if (!type) throw new Error('Use an MP4, WebM or MOV video.');
  if (file.size > MAX_VIDEO) throw new Error('That video is over 18 MB. Send a shorter or smaller one.');
  return readUrl(file.type === type ? file : new Blob([file], { type }));
}

/** One channel, 16 kHz, 16 bit: what a voice needs and nothing more. */
function wavBlob(samples) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const word = (at, s) => { for (let i = 0; i < 4; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); word(8, 'WAVE'); word(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_RATE, true); view.setUint32(28, VOICE_RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  word(36, 'data'); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([view.buffer], { type: 'audio/wav' });
}
/** A recording or a sound file, in any format the browser can play, as { data, seconds }. */
export async function voiceWav(blob) {
  const context = new AudioContext();
  let sound;
  try { sound = await context.decodeAudioData(await blob.arrayBuffer()); }
  catch { throw new Error('That sound could not be read. Record it here, or send an MP3 or WAV file.'); }
  finally { context.close(); }
  const seconds = Math.min(sound.duration, MAX_VOICE_SECONDS);
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * VOICE_RATE)), VOICE_RATE);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  const out = await offline.startRendering();
  return { data: await readUrl(wavBlob(out.getChannelData(0))), seconds: Math.max(1, Math.round(seconds)) };
}

/** Press to record, press to stop. Gives { stop(): Promise<{ data, seconds }>, cancel() }; stops itself after a minute. */
export async function record(onfull) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const release = () => stream.getTracks().forEach((t) => t.stop());
  let recorder;
  try { recorder = new MediaRecorder(stream); recorder.start(); }
  catch (e) { release(); throw e; }
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  const ended = new Promise((done) => { recorder.onstop = done; });
  const limit = setTimeout(onfull, MAX_VOICE_SECONDS * 1000);
  const finish = async () => {
    clearTimeout(limit);
    if (recorder.state !== 'inactive') recorder.stop();
    await ended;
    release();
  };
  return { stop: async () => { await finish(); return voiceWav(new Blob(chunks, { type: recorder.mimeType })); }, cancel: finish };
}
