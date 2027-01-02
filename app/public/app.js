// One page, no framework. The server holds the truth; this renders one decision at a time:
// what is sold, is this right, which angle, the script and its price, filming, finishing.
import { shrink, shrinkUrl, crop, splitLink, videoUrl, voiceWav, record, MAX_VOICE_SECONDS } from './intake.js';

const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k !== null && k !== false && k !== undefined));
  return node;
};
const usd = (n) => `$${n.toFixed(2)}`;
const photos = { product: [], character: [], environment: [] };
const form = $('#brief');
let config, typeId = 'auto';
let mode = 'drop';        // 'drop' | 'confirm' | 'job'
let job = null, pack = []; // the job in hand and, for three openings of one product, all of them
let view = null;          // a step the shop went back to; null follows the job
let solo = false;         // one video of a pack, opened alone
let proMode = false;      // the studio owner's tab: a brief is written and approved before any picture
let timer = null, drawn = '';

async function api(url, body, signal) {
  const res = await fetch(url, body === undefined ? { signal } : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  const json = await res.json().catch(() => ({ error: 'The app did not answer.' }));
  if (res.status === 401) relock();
  if (json.money) showMoney(json.money);
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}
/** Everything the studio has counted as spent, over all its videos. Nothing is billed in demo. */
function showMoney({ spent, cap }) {
  const line = $('#spend');
  line.hidden = config?.demo !== 'none';
  line.textContent = `Studio spending so far: ${usd(spent)} of a ${usd(cap)} limit`;
}
/** Whether money was taken for a try that failed, as far as the studio's record can tell. */
function chargeText(c) {
  if (config.demo !== 'none') return 'Demo: nothing was charged.';
  if (c?.status === 'none') return 'Nothing was charged.';
  if (c?.status === 'charged') return `You were charged ${usd(c.usd)}.`;
  if (c?.status === 'unreported') return 'The video service reported no charge, so none is counted.';
  if (c?.status === 'unknown') return `We cannot tell if you were charged. ${usd(c.usd)} is counted as spent until someone checks.`;
  return 'We cannot tell from this record if you were charged.';
}
const why = (e) => (e.status ? e.message : 'The studio did not answer.');
const say = (text, bad = false) => { const s = $('#status'); if (s.textContent !== text) s.textContent = text; s.classList.toggle('bad', bad); };

// The status line can be far off screen, so an error is put by what was just used. One at a time.
let used = null;
addEventListener('click', (e) => { used = e.target.closest?.('button, input') ?? used; }, true);
function calm() {
  $('#oops')?.remove();
  for (const f of document.querySelectorAll('[aria-describedby="oops"]')) { f.removeAttribute('aria-describedby'); f.removeAttribute('aria-invalid'); }
}
function oops(text, near = used) {
  calm();
  const box = $('#result');
  const at = near?.isConnected && box.contains(near) ? near : box.lastElementChild ?? box;
  const note = el('p', { id: 'oops', className: 'error oops', role: 'alert' });
  const field = at.matches('textarea, input:not([type=radio], [type=checkbox])');
  // A bar that stays on screen takes the message inside, above its button.
  const bar = at.closest('.approve, .save');
  if (field) {
    at.setAttribute('aria-invalid', 'true');
    at.setAttribute('aria-describedby', note.id);
    (at.closest('label') ?? at).after(note);
    at.addEventListener('input', calm, { once: true });
    at.focus();
  } else if (bar) bar.prepend(note);
  else if (at.closest('.decisions li')) at.closest('li').append(note);
  else (at.closest('.actions, .back-angle, .remove, .sheet, .demo, .finish-head, .nothing') ?? at).after(note);
  // Filled once it is on the page, so it is read out.
  note.textContent = text;
  note.scrollIntoView({ block: 'nearest' });
}

// ---------- access ----------
let account = null;
function relock() {
  const d = $('#relock');
  if (d.open) return;
  clearTimeout(timer);
  d.showModal();
  $('#relock-key').focus();
}
$('#relock').addEventListener('cancel', (e) => e.preventDefault());
$('#relock-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('#relock-key'), error = $('#relock-error');
  if (!input.value.trim()) { error.textContent = 'Type your access key first.'; return; }
  try {
    const { name } = await api('/api/enter', { key: input.value });
    input.value = ''; error.textContent = '';
    $('#relock').close();
    // Nothing that failed is sent again by itself: it may have been a payment.
    if (name !== account) { showAccount(name); newVideo(true); listVideos(); } else if (mode === 'job') { say(statusLine()); follow(); }
  } catch (err) { error.textContent = why(err); input.select(); }
});
function showAccount(name) {
  account = name;
  $('#account').hidden = !name;
  $('#name').textContent = name ?? '';
}
$('#signout').addEventListener('click', async () => {
  if (!keepEdits()) return;
  try { await api('/api/leave', {}); } finally { forgetDraft(); location.assign('/'); }
});

// ---------- screens and steps ----------
const STEP_OF = { drop: 'product', confirm: 'product', angles: 'angles', video: 'video', finish: 'finish' };
const filming = (j) => ['submitting', 'rendering'].includes(j.video.status);
/** The videos on screen together: the three of a pack, or the one in hand. */
const group = () => (pack.length > 1 && !solo ? pack : [job]);
function natural() {
  if (job.pro && !job.pro.approved && job.video.status === 'idle') return 'angles';
  const all = group();
  if (all.length > 1) return all.every((j) => j.video.status === 'done') ? 'finish' : 'video';
  if (filming(job)) return 'video';
  if (job.video.status === 'done') return 'finish';
  if (!job.angles) return 'video';
  return job.picked || job.script.status !== 'none' || job.video.status !== 'idle' ? 'video' : 'angles';
}
/** Which steps this video can show now. */
function open(step) {
  if (job.pro && step === 'angles') return job.brief.status === 'ready' && Boolean(job.pro.brief || job.pro.options);
  if (job.pro && step === 'video') return job.pro.approved || job.video.status !== 'idle';
  if (step === 'angles') return Boolean(job.angles) && job.brief.status === 'ready' && job.direct?.status === 'ready';
  if (step === 'video') return !job.angles || Boolean(job.picked) || job.script.status !== 'none' || job.video.status !== 'idle';
  if (step === 'finish') return group().some((j) => j.video.status === 'done');
  return false;
}
const screenNow = () => (mode !== 'job' ? mode : view && open(view) && !group().some(filming) ? view : natural());
let shownScreen = 'drop';
function showScreen() {
  const name = screenNow(), changed = name !== shownScreen;
  shownScreen = name;
  document.body.dataset.screen = name;
  $('#drop').hidden = name !== 'drop';
  $('#confirm').hidden = name !== 'confirm';
  $('.steps [data-step="angles"]').textContent = (mode === 'job' ? job?.pro : proMode) ? 'Brief' : 'Angle';
  $('#job').hidden = mode !== 'job';
  for (const b of document.querySelectorAll('.steps button')) {
    const step = b.dataset.step, current = step === STEP_OF[name];
    if (current) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    b.disabled = !current && !(mode === 'job' && open(step));
  }
  return changed;
}
const HEADS = { drop: '#drop-h', confirm: '#confirm-h' };
/** A new screen starts at its top, with the keyboard on its heading. */
function arrive() {
  scrollTo({ top: 0 });
  $(HEADS[shownScreen] ?? '#result-head').focus({ preventScroll: true });
}
$('.steps').addEventListener('click', (e) => {
  const step = e.target.closest('button')?.dataset.step;
  if (!step || mode !== 'job' || step === STEP_OF[screenNow()] || !open(step) || !keepEdits()) return;
  go(step);
});
function go(step) {
  view = step === natural() ? null : step;
  drawn = '';
  draw();
  arrive();
}

// ---------- attachments of the confirm card ----------
const dropError = (name, text) => { $(`.drop[data-group="${name}"] .error`).textContent = text; };
async function add(name, files) {
  const max = Number($(`.drop[data-group="${name}"]`).dataset.max);
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    if (photos[name].length >= max) { dropError(name, `At most ${max} photos there.`); break; }
    try { photos[name].push(await shrink(file)); dropError(name, ''); } catch { dropError(name, `Could not read ${file.name}. Use JPG, PNG or WebP.`); }
  }
  thumbs(name);
  keepDraft();
}
function thumbs(name) {
  const list = $(`.drop[data-group="${name}"] .thumbs`);
  list.replaceChildren(...photos[name].map((src, i) =>
    el('li', {}, el('img', { src, alt: `${name} photo ${i + 1}` }),
      el('button', { type: 'button', className: 'x', ariaLabel: `Remove ${name} photo ${i + 1}`, textContent: '×', onclick: () => { photos[name].splice(i, 1); dropError(name, ''); thumbs(name); keepDraft(); $(`#f-${name}`).focus(); } }),
      name !== 'product' ? null : i === 0 ? el('span', { className: 'main-mark' }, 'Main photo')
        : el('button', { type: 'button', className: 'link', textContent: 'Make main', ariaLabel: `Make photo ${i + 1} the main one`, onclick: () => { photos.product.unshift(...photos.product.splice(i, 1)); thumbs(name); keepDraft(); $(`#f-${name}`).focus(); } }))));
  if (config && name === 'environment') showPicks();
  if (name === 'product' && mode === 'confirm') readAhead();
  price();
}
for (const drop of document.querySelectorAll('.drop')) {
  const name = drop.dataset.group;
  const input = $('input', drop);
  input.addEventListener('change', () => { add(name, [...input.files]); input.value = ''; });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); add(name, [...e.dataTransfer.files]); });
}

// ---------- drop: anything the shop has ----------
const words_ = $('#words'), linkField = $('#link'), reviewsField = $('#reviews');
const MAX_IMAGES = 6;
let attached = []; // { kind: 'photo' | 'screenshot' | 'voice' | 'video', data, name, seconds }
let reading = null, recording = null, recordTick = null;
const dropFail = (text) => { $('#drop-error').textContent = text; };
const images = () => attached.filter((a) => a.kind === 'photo' || a.kind === 'screenshot');
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const KINDS = { photo: 'Photo', screenshot: 'Screenshot', voice: 'Voice note', video: 'Video you like' };

function chips() {
  const url = splitLink(words_.value).url;
  const remove = (label, onclick) => el('button', { type: 'button', className: 'x', textContent: '×', ariaLabel: `Remove ${label}`, onclick: () => { onclick(); chips(); keepDraft(); $('#add').focus(); } });
  $('#attached').replaceChildren(
    ...(url ? [el('li', {}, el('span', { className: 'what' }, el('strong', {}, 'Link'), el('small', { dir: 'ltr' }, url.replace(/^https?:\/\//, ''))),
      remove('the link', () => { words_.value = words_.value.replace(url, '').trim(); }))] : []),
    ...attached.map((a, i) => el('li', {},
      a.kind === 'photo' || a.kind === 'screenshot' ? el('img', { src: a.data, alt: '' }) : null,
      el('span', { className: 'what' }, el('strong', {}, a.kind === 'voice' ? `${KINDS.voice} ${clock(a.seconds)}` : KINDS[a.kind]), a.name ? el('small', { dir: 'auto' }, a.name) : null),
      remove(`${KINDS[a.kind].toLowerCase()} ${i + 1}`, () => attached.splice(i, 1)))));
}
/** One place for every file: a picture, a voice note or a video is told apart by what it is. */
async function attach(files, as = 'photo') {
  dropFail('');
  for (const file of files) {
    try {
      if (file.type.startsWith('image/')) {
        if (images().length >= MAX_IMAGES) throw new Error(`At most ${MAX_IMAGES} pictures.`);
        attached.push({ kind: as === 'screenshot' ? 'screenshot' : 'photo', data: await shrink(file).catch(() => { throw new Error(`Could not read ${file.name}. Use JPG, PNG or WebP.`); }), name: '' });
      } else if (file.type.startsWith('audio/')) {
        setOne({ kind: 'voice', ...(await voiceWav(file)), name: '' });
      } else if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) {
        setOne({ kind: 'video', data: await videoUrl(file), name: file.name });
      } else throw new Error(`${file.name} is not a photo, a voice note or a video.`);
    } catch (e) { dropFail(e.message); }
  }
  chips();
  keepDraft();
}
/** One voice note and one video: a new one takes the place of the old. */
const setOne = (item) => { attached = [...attached.filter((a) => a.kind !== item.kind), item]; };

function pickFiles(accept, as) {
  const input = $('#f-any');
  input.accept = accept;
  input.dataset.as = as;
  input.click();
}
$('#f-any').addEventListener('change', (e) => { attach([...e.target.files], e.target.dataset.as); e.target.value = ''; });
$('#add').addEventListener('click', () => pickFiles('image/*,video/mp4,video/webm,video/quicktime,audio/*', 'photo'));

async function stopRecording() {
  if (!recording) return;
  const r = recording;
  recording = null;
  clearInterval(recordTick);
  $('#mic').textContent = 'Record';
  $('#mic').setAttribute('aria-pressed', 'false');
  $('#rectime').textContent = '';
  try { setOne({ kind: 'voice', ...(await r.stop()), name: '' }); chips(); keepDraft(); }
  catch (e) { dropFail(e.message); }
}
let asking = false;
async function toggleRecording() {
  if (recording) return stopRecording();
  if (asking) return;
  asking = true;
  dropFail('');
  try {
    recording = await record(stopRecording);
    const from = Date.now();
    const tick = () => { $('#rectime').textContent = `Recording ${clock(Math.floor((Date.now() - from) / 1000))} of ${clock(MAX_VOICE_SECONDS)}`; };
    tick();
    recordTick = setInterval(tick, 500);
    $('#mic').textContent = 'Stop';
    $('#mic').setAttribute('aria-pressed', 'true');
    $('#mic').focus();
  } catch { dropFail('The microphone could not be used. Allow it in the browser, or add a voice file.'); }
  asking = false;
}
$('#mic').addEventListener('click', toggleRecording);

const CAN = {
  link: () => { $('#link-row').hidden = false; linkField.focus(); },
  photo: () => pickFiles('image/jpeg,image/png,image/webp,image/avif', 'photo'),
  screenshot: () => pickFiles('image/jpeg,image/png,image/webp', 'screenshot'),
  voice: toggleRecording,
  reviews: () => { $('#reviews-row').hidden = false; reviewsField.focus(); },
  video: () => pickFiles('video/mp4,video/webm,video/quicktime', 'video'),
};
for (const b of document.querySelectorAll('[data-can]')) b.addEventListener('click', CAN[b.dataset.can]);
words_.addEventListener('input', () => { dropFail(''); chips(); keepDraft(); });
for (const f of [linkField, reviewsField]) f.addEventListener('input', keepDraft);

// Drag, paste and drop work anywhere on the page.
addEventListener('dragover', (e) => { e.preventDefault(); if (mode === 'drop') $('.box').classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) $('.box').classList.remove('over'); });
addEventListener('drop', (e) => {
  e.preventDefault(); // otherwise the browser leaves the page to show the file
  $('.box').classList.remove('over');
  const files = [...e.dataTransfer.files];
  if (mode === 'confirm') return add('product', files);
  if (mode !== 'drop' || reading) return;
  if (files.length) return attach(files);
  const text = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
  if (text) { words_.value = `${words_.value} ${text}`.trim(); words_.dispatchEvent(new Event('input')); }
});
addEventListener('paste', (e) => {
  const files = [...e.clipboardData.files];
  if (files.length) {
    e.preventDefault();
    if (mode === 'confirm') add('product', files); else if (mode === 'drop' && !reading) attach(files);
    return;
  }
  if (mode === 'drop' && !reading && !e.target.closest?.('input, textarea')) {
    const text = e.clipboardData.getData('text/plain');
    if (text) { words_.value = `${words_.value} ${text}`.trim(); words_.dispatchEvent(new Event('input')); }
  }
});

// ---------- sample product ----------
const SAMPLE = 'Silver necklace in two strands: one with amber-coloured stone chips, one chain with flat silver charms (a hand, a key and Amazigh signs). Toggle clasp at the front.';
$('#sample').addEventListener('click', async () => {
  if (reading) return;
  if ((attached.length || words_.value.trim()) && !confirm('Replace what you added with the sample?')) return;
  try {
    const blob = await (await fetch('/img/sample.jpg')).blob();
    attached = [];
    linkField.value = '';
    words_.value = SAMPLE;
    await attach([new File([blob], 'sample.jpg', { type: 'image/jpeg' })]);
    $('#continue').focus();
  } catch { dropFail('The sample did not load. Try again.'); }
});

// ---------- reading ----------
function doing(input) {
  return [input.url && 'Reading the shop page', input.images.length && (input.images.length > 1 ? 'Looking at the pictures' : 'Looking at the photo'), input.voice && 'Listening',
    input.reference && 'Watching your video', input.reviews && 'Reading the reviews', input.text && 'Reading your words'].filter(Boolean);
}
function readingState(on) {
  $('#given').disabled = on;
  $('#reading').hidden = !on;
  $('#continue').hidden = $('#sample').hidden = on;
  if (on) $('#byhand').hidden = true;
}
$('#cancel').addEventListener('click', () => reading?.abort());
$('#intake').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (reading) return;
  dropFail('');
  if (recording) await stopRecording();
  const found = splitLink(words_.value), typed = linkField.value.trim();
  const input = {
    url: typed || found.url, text: typed ? words_.value.trim() : found.text, images: images().map((a) => a.data), reviews: reviewsField.value.trim(),
    voice: attached.find((a) => a.kind === 'voice')?.data, reference: attached.find((a) => a.kind === 'video')?.data,
  };
  for (const [k, v] of Object.entries(input)) if (!v) delete input[k];
  input.images ??= [];
  if (!Object.entries(input).some(([k, v]) => (k === 'images' ? v.length : true))) { dropFail('Add a photo, a link or a few words first.'); return words_.focus(); }
  reading = new AbortController();
  const steps = doing(input);
  let at = 0;
  const show = () => { $('#reading-what').textContent = `${steps[at % steps.length]}…`; at++; };
  show();
  const turn = setInterval(show, 2500);
  readingState(true);
  $('#cancel').focus();
  try {
    if (!input.images.length) delete input.images;
    const { draft } = await api('/api/read', input, reading.signal);
    const made = await photosFrom(draft, input.images ?? [], reading.signal);
    reading.signal.throwIfAborted();
    photos.product = made;
    toConfirm({ ...draft, voices: draft.voices ?? [], reference: draft.reference ?? '', notes: draft.notes ?? [] });
  } catch (err) {
    if (err.name !== 'AbortError') { dropFail(why(err)); $('#byhand').hidden = false; }
  } finally {
    clearInterval(turn);
    reading = null;
    readingState(false);
    if (mode === 'drop') ($('#drop-error').textContent ? $('#byhand') : $('#continue')).focus();
  }
});
/** The product photos of a draft: the ones it kept, then the parts of screenshots that show the product. */
async function photosFrom(draft, sent) {
  const out = [];
  for (const url of draft.photos ?? []) out.push(await shrinkUrl(url).catch(() => null));
  for (const c of draft.crops ?? []) if (sent[c.image]) out.push(await crop(sent[c.image], c.box).catch(() => null));
  return [...new Set(out.filter(Boolean))].slice(0, 4);
}
/** The reading failed: the card is filled with what was typed, and nothing is lost. */
$('#byhand').addEventListener('click', () => {
  photos.product = images().slice(0, 4).map((a) => a.data);
  toConfirm({ description: words_.value.trim().slice(0, 3000), voices: [], reference: '', notes: [] });
});

// ---------- confirm ----------
const LANGS = ['Moroccan Darija', 'French', 'Arabic', 'English'];
let card = { voices: [], reference: '', notes: [], missing: [] };
const ASK = { name: ['Name', 'What is it called?'], price: ['Price', 'What does it cost?'], fact: ['Main benefit', 'What is the one thing buyers like most about it?'] };
const language = () => {
  const chosen = form.querySelector('input[name="lang"]:checked')?.value ?? '';
  return chosen === 'other' ? form.elements.otherLanguage.value.trim() : chosen;
};
function setLanguage(value) {
  const known = LANGS.find((l) => l.toLowerCase() === value?.toLowerCase());
  const radio = form.querySelector(`input[name="lang"][value="${known ?? (value ? 'other' : '')}"]`);
  if (radio) radio.checked = true;
  else for (const r of form.querySelectorAll('input[name="lang"]')) r.checked = false;
  form.elements.otherLanguage.value = known ? '' : value ?? '';
  $('#other-row').hidden = Boolean(known) || !value;
}
$('#langs').replaceChildren(...[...LANGS.map((l) => [l, l]), ['other', 'Other']].map(([value, text]) =>
  el('label', { className: 'pick' }, el('input', { type: 'radio', name: 'lang', value }), el('span', {}, text))));
$('#langs').addEventListener('change', () => { $('#other-row').hidden = !form.querySelector('input[name="lang"][value="other"]').checked; });

// What the shop chose last time is there again: most shops sell in one language and post to one place.
const PREFS = 'ugc-prefs';
const prefs = () => { try { return JSON.parse(localStorage.getItem(PREFS)) ?? {}; } catch { return {}; } };
const keepPrefs = (now) => { try { localStorage.setItem(PREFS, JSON.stringify({ ...prefs(), ...now })); } catch { /* storage is off */ } };
/** What was read, in one line. The boxes open only to correct it. */
function drawFacts() {
  const v = (k) => form.elements[k].value.trim();
  $('#facts-line').textContent = v('name') ? [v('name'), v('price') || 'no price, so none is said', v('fact')].filter(Boolean).join(' · ') : 'What are you selling?';
}
function drawCardExtras() {
  drawFacts();
  for (const [key, [label, question]] of Object.entries(ASK)) $(`#l-${key}`).textContent = card.missing?.includes(key) && !form.elements[key].value ? question : label;
  $('#photo-ask').textContent = photos.product.length ? 'One to four. The first one is the main one.' : 'Add one photo of the product. The video copies it from the photo.';
  // A note that asks for the price is old news once one is written.
  const notes = card.notes.filter((n) => !(form.elements.price.value.trim() && /price/i.test(n)));
  $('#notes').hidden = !notes.length;
  $('#notes').replaceChildren(...notes.map((n) => el('li', { dir: 'auto' }, n)));
  $('#voices-row').hidden = !card.voices.length;
  $('#voices').replaceChildren(...card.voices.map((v, i) => el('li', {}, el('span', { dir: 'auto' }, v),
    el('button', { type: 'button', className: 'x', textContent: '×', ariaLabel: `Remove the words: ${v}`, onclick: () => { card.voices.splice(i, 1); drawCardExtras(); keepDraft(); ($('#voices button') ?? $('#f-product')).focus(); } }))));
  $('#reference-row').hidden = !card.reference;
}
$('#drop-reference').addEventListener('click', () => { card.reference = ''; drawCardExtras(); keepDraft(); $('#f-product').focus(); });

function toConfirm(draft) {
  card = { voices: draft.voices ?? [], reference: draft.reference ?? '', notes: draft.notes ?? [], missing: draft.missing ?? [] };
  form.reset();
  typeId = 'auto';
  paintMode();
  for (const k of ['name', 'price', 'fact', 'size', 'description']) form.elements[k].value = draft[k] ?? '';
  form.elements.direction.value = draft.direction ?? '';
  setLanguage(draft.language || prefs().language || '');
  const shape = form.querySelector(`input[name="aspect"][value="${prefs().aspect}"]`);
  if (shape) shape.checked = true;
  for (const id of ['#err-name', '#err-language', '#err-form']) $(id).textContent = '';
  $('#options').open = false;
  // Open only when something must be written.
  $('#facts').open = !form.elements.name.value || (proMode && !form.elements.description.value);
  showMode('confirm');
  readAhead();
}
// The product is read while the card is still being checked, so the ideas come sooner. Nothing waits for it and a failure is not shown.
let aheadTimer = null, aheadSent = '';
function readAhead() {
  clearTimeout(aheadTimer);
  aheadTimer = setTimeout(() => {
    if (mode !== 'confirm' || sending || !photos.product.length) return;
    const get = (k) => form.elements[k].value.trim();
    const description = get('description'), product = { name: get('name'), fact: get('fact'), size: get('size'), price: get('price') };
    const stamp = JSON.stringify([proMode, description || product, photos.product]);
    if (stamp === aheadSent || !(description || product.name)) return;
    aheadSent = stamp;
    api('/api/ahead', { pro: proMode, description, product, photos: { product: photos.product } }).catch(() => { aheadSent = ''; });
  }, 800);
}
for (const k of ['description', 'name', 'fact', 'size', 'price']) form.elements[k].addEventListener('change', readAhead);
function showMode(next) {
  mode = next;
  if (next === 'confirm') { pickType(typeId); thumbs('product'); drawCardExtras(); }
  showScreen();
  $('#new').hidden = false;
  keepDraft();
  arrive();
}
$('#back').addEventListener('click', () => showMode('drop'));
form.addEventListener('input', keepDraft);
form.elements.price.addEventListener('input', () => drawCardExtras());
for (const k of ['name', 'fact']) form.elements[k].addEventListener('input', drawFacts);
form.addEventListener('input', () => { if (language()) $('#err-language').textContent = ''; });
form.elements.name.addEventListener('input', () => { form.elements.name.removeAttribute('aria-invalid'); $('#err-name').textContent = ''; });

// ---------- what survives a reload ----------
// The words, the pictures and the card are kept in this tab. A voice note or a video can be too large to keep.
const DRAFT = 'ugc-draft';
let keepTimer = null;
function keepDraft() {
  clearTimeout(keepTimer);
  keepTimer = setTimeout(saveDraft, 400);
}
function saveDraft() {
  clearTimeout(keepTimer);
  if (mode === 'job') return;
  const fields = mode === 'confirm' ? { ...Object.fromEntries(['name', 'price', 'fact', 'size', 'description', 'direction', 'angle'].map((k) => [k, form.elements[k].value])), language: language() } : null;
  const state = { account, proMode, mode, words: words_.value, link: linkField.value, reviews: reviewsField.value, attached: attached.filter((a) => a.kind !== 'video'), card, fields, photos: photos.product };
  try { sessionStorage.setItem(DRAFT, JSON.stringify(state)); }
  catch { try { sessionStorage.setItem(DRAFT, JSON.stringify({ ...state, attached: [], photos: [] })); } catch { /* storage is off */ } }
}
function forgetDraft() {
  clearTimeout(keepTimer);
  try { sessionStorage.removeItem(DRAFT); } catch { /* storage is off */ }
}
addEventListener('pagehide', saveDraft);
function restoreDraft() {
  let d = null;
  try { d = JSON.parse(sessionStorage.getItem(DRAFT)); } catch { /* storage is off */ }
  if (!d || d.account !== account) return false;
  words_.value = d.words ?? ''; linkField.value = d.link ?? ''; reviewsField.value = d.reviews ?? '';
  $('#link-row').hidden = !linkField.value; $('#reviews-row').hidden = !reviewsField.value;
  attached = d.attached ?? [];
  chips();
  if (d.mode !== 'confirm' || !d.fields) return false;
  photos.product = d.photos ?? [];
  proMode = Boolean(d.proMode && config.pro);
  toConfirm({ ...d.fields, ...d.card });
  form.elements.angle.value = d.fields.angle ?? '';
  return true;
}

// ---------- length, shape ----------
const SHAPES = { '9:16': 'Reels, TikTok', '3:4': 'Feed', '1:1': 'Square', '16:9': 'Wide' };
const shapeClass = (a) => `ar-${(a ?? '9:16').replace(':', 'x')}`;
const lengthOf = (seconds, pace) => { const l = config.lengths.find((x) => x.seconds === seconds); return l && { ...l, ...l.words?.[pace] }; };
const paceNow = () => form.querySelector('input[name="pace"]:checked')?.value;
const filmPrice = (seconds) => (config.demo === 'none' ? usd(config.prices.video[seconds]) : 'free in demo');
/** "Medium · 10 s": the name says what the length is for, the number what is bought. */
const lengthTag = (seconds) => [lengthOf(seconds)?.label, `${seconds} s`].filter(Boolean).join(' · ');
/** Longer videos can be tried first, as a short clip of their opening. */
const hasDemo = (seconds) => seconds > config.lengths[0].seconds + 2;

// ---------- who and where ----------
const NAMES = { sex: 'Who', age: 'Age', place: 'Place', skin: 'Skin', head: 'Head', outfit: 'Outfit', nails: 'Nails' };
let kept = { person: false, hands: false };
const chosen = (k) => form.querySelector(`input[name="pick-${k}"]:checked`)?.value ?? '';
function picks(key) {
  const label = (v) => (key === 'skin' ? v.replace(/ skin\b/, '').replace(/^./, (c) => c.toUpperCase()) : v);
  return el('div', { className: 'set', id: `set-${key}` }, el('span', { id: `l-${key}` }, NAMES[key]),
    el('div', { className: 'seg', role: 'radiogroup', ariaLabel: NAMES[key] }, ...[['', 'Auto'], ...Object.entries(config.choices[key])].map(([value, text]) =>
      el('label', { className: 'pick' }, el('input', { type: 'radio', name: `pick-${key}`, value, checked: !value }), el('span', {}, label(text))))));
}
/** Only the choices that can change this kind of video are shown. */
function showPicks() {
  const t = config.types.find((x) => x.id === typeId);
  const who = t?.who ?? 'auto';
  const saved = who === 'auto' ? kept.person || kept.hands : kept[who];
  $('#reuse-row').hidden = !saved || config.preset;
  if (!saved) $('#f-reuse').checked = false;
  const reuse = $('#f-reuse').checked;
  const drawnNew = who !== 'none' && !reuse && !config.preset;
  const show = { sex: drawnNew, age: drawnNew, skin: drawnNew, head: drawnNew && who === 'person', outfit: drawnNew && who === 'person' && typeId !== 'clothing_tryon', nails: drawnNew && who === 'hands', place: !photos.environment.length };
  for (const [key, on] of Object.entries(show)) $(`#set-${key}`).hidden = !on;
  $('#more-person').hidden = !drawnNew;
  $('#say-row').hidden = $('#say-count').hidden = !t?.spoken;
  countWords();
}
// Counted as core.wordCount does. No lookbehind: older iPhones cannot read it.
const words = (s) => s.replace(/[\u064B-\u065F\u0670]/g, '').replace(/(\p{L})[،,؛;؟?!…]+(?=\p{L})/gu, '$1 ').replace(/(\p{L}{2})\.+(?=\p{L}{2})/gu, '$1 ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
function countWords() {
  const n = words($('#f-say').value), all = config.lengths.map((l) => lengthOf(l.seconds, paceNow())), fit = all.find((l) => n <= l.most), max = all.at(-1).most;
  // Words in Latin letters are read with a foreign accent in a Darija or Arabic video.
  const latin = n && /darija|arab|دارجة|عرب/i.test(language()) && !/[\u0600-\u06FF]/.test($('#f-say').value);
  $('#say-count').textContent = !n ? `Up to ${max} words, said exactly as written.`
    : !fit ? `Too long: ${n} words, and ${max} is the most.`
      : `${n} words: they fit a ${fit.seconds} s video or longer.${n < fit.least ? ` Add ${fit.least - n} more to fill ${fit.seconds} s.` : ''}${latin ? ` The video is in ${language()}: write them in Arabic letters, or choose another language.` : ''}`;
  $('#say-count').classList.toggle('bad', !fit);
}
$('#f-say').addEventListener('input', countWords);
$('#langs').addEventListener('change', countWords);
$('#paces').addEventListener('change', countWords);
$('#f-reuse').addEventListener('change', () => { showPicks(); price(); });
async function loadKept() {
  kept = await api('/api/people');
  showPicks();
}

// ---------- brief ----------
const currentType = () => config.types.find((t) => t.id === (job?.type ?? typeId));
function pickType(id) {
  typeId = id;
  const radio = form.querySelector(`input[name="type"][value="${id}"]`);
  if (radio) radio.checked = true;
  const t = config.types.find((x) => x.id === id);
  $('#needs').textContent = t ? `Photos that help: ${t.needs.join('; ')}.` : '';
  showPicks();
  price();
}
function price() {
  if (!config) return;
  if (proMode) { $('#start').textContent = 'Build the brief · free'; return; }
  const noPerson = config.preset || $('#f-reuse').checked || config.types.find((x) => x.id === typeId)?.who === 'none';
  const sheets = config.demo === 'none' ? (noPerson ? 0 : config.prices.sheet[0]) + config.prices.sheet[photos.environment.length] : 0;
  $('#start').textContent = `Show me the angles · ${sheets ? `${usd(sheets)} for pictures` : 'no image cost'}`;
}

let sending = false;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  $('#err-form').textContent = '';
  const name = form.elements.name;
  if (!name.value.trim()) {
    $('#facts').open = true;
    name.setAttribute('aria-invalid', 'true');
    $('#err-name').textContent = 'Give the product a name.';
    return name.focus();
  }
  // Left empty, the video would be spoken in English without anyone having chosen it.
  if (!language()) {
    $('#err-language').textContent = 'Choose the language spoken in the video.';
    return (form.querySelector('input[name="lang"]:checked')?.value === 'other' ? form.elements.otherLanguage : form.querySelector('input[name="lang"]')).focus();
  }
  if (proMode && !form.elements.description.value.trim()) {
    $('#facts').open = true;
    $('#err-form').textContent = 'Paste the product description: the brief is written from it.';
    return form.elements.description.focus();
  }
  if (!photos.product.length) {
    dropError('product', 'Add at least one photo of the product.');
    return $('#f-product').focus();
  }
  const f = new FormData(form);
  const get = (k) => f.get(k) ?? '';
  sending = true;
  $('#start').setAttribute('aria-disabled', 'true');
  try {
    const made = (await api('/api/jobs', {
      ...(proMode ? { pro: true, angle: get('angle').trim() } : { angles: true, confirmed: true }),
      type: typeId, aspect: get('aspect'), camera: get('camera'), pace: get('pace'), description: get('description').trim(), direction: get('direction'),
      product: { name: get('name').trim(), price: get('price').trim(), fact: get('fact').trim(), size: get('size').trim(), language: language() },
      voices: card.voices, reference: card.reference,
      notes: { character: $('#more-person').hidden ? '' : get('character'), environment: get('environment') }, photos,
      presenter: Object.fromEntries(['sex', 'age', 'skin', 'head', 'outfit', 'nails'].filter((k) => !$(`#set-${k}`).hidden).map((k) => [k, chosen(k)])),
      place: $('#set-place').hidden ? '' : chosen('place'), reuse: $('#f-reuse').checked, say: $('#say-row').hidden ? '' : get('say'),
    })).job;
    keepPrefs({ language: language(), aspect: get('aspect') });
    clearDrop();
    show(made);
    listVideos();
  } catch (err) { $('#err-form').textContent = why(err); }
  sending = false;
  $('#start').removeAttribute('aria-disabled');
});

/** A blank first screen. The card's fields are reset when it is filled again. */
function clearDrop() {
  forgetDraft();
  reading?.abort();
  attached = [];
  words_.value = linkField.value = reviewsField.value = '';
  $('#link-row').hidden = $('#reviews-row').hidden = true;
  $('#byhand').hidden = true;
  dropFail('');
  chips();
  for (const k of Object.keys(photos)) { photos[k] = []; thumbs(k); dropError(k, ''); }
}

// ---------- the job in hand ----------
function setHash(id) { window.history.replaceState(null, '', id ? `#${id}` : location.pathname); }
/** Puts a job on screen. Its pack is fetched when it has one and it was not given. */
function show(next, together = []) {
  leaveFinish();
  mode = 'job'; job = next; pack = together.length > 1 ? together : []; view = null; choosing = null; solo = false; drawn = ''; packNote = '';
  setHash(job.id);
  // A Pro video opens in the Pro tab, also after a reload.
  if (job.pro && config.pro && !proMode) { proMode = true; paintMode(); }
  $('#result').replaceChildren();
  draw();
  follow();
  arrive();
  if ((job.pack && !pack.length) || job.demoId) refresh();
}
// The demo of the job in hand, when it has one. It is a small job of its own.
let demo = null;
const demoNow = () => (demo && demo.clipOf === job?.id ? demo : null);
function takeAnswer(answer) {
  if ('demo' in answer) demo = answer.demo;
  if (answer.pack?.length > 1) pack = answer.pack;
  else if (answer.job && !answer.job.pack) pack = [];
  if (answer.job) {
    job = answer.job;
    const i = pack.findIndex((j) => j.id === job.id);
    if (i >= 0) pack[i] = job;
  }
}
/** Reads the job again, unless another one was opened meanwhile. */
async function refresh() {
  const id = job.id;
  const answer = await api(`/api/jobs/${id}`);
  if (mode !== 'job' || job?.id !== id) return false;
  takeAnswer(answer);
  draw();
  return true;
}
// Words typed on the script screen and not yet in the script, per job. They outlast a redraw.
const typed = new Map(); // job id -> { text, sent }
const edited = (i) => (i.type === 'checkbox' ? i.checked !== i.defaultChecked : i.value !== i.defaultValue);
// Edits to the script, the words or the facts that were never saved are not thrown away without asking.
function keepEdits() {
  const area = $('#prompt');
  const changed = mode === 'job' && ((area && job?.script.prompt && area.value !== job.script.prompt) || [...typed.values()].some((t) => !t.sent)
    || [...document.querySelectorAll('.facts input, .facts [data-field], .brief-screen [data-field]')].some(edited));
  if (changed && !confirm('Your unsaved changes will be lost. Carry on?')) return false;
  typed.clear();
  return true;
}
// Closing or reloading the page would drop what was typed into a brief and not yet approved.
addEventListener('beforeunload', (e) => {
  if ([...document.querySelectorAll('.brief-screen [data-field]')].some(edited)) e.preventDefault();
});
function newVideo(force) {
  const unsent = mode !== 'job' && (words_.value.trim() || reviewsField.value.trim() || attached.length || mode === 'confirm');
  if (force !== true && (!keepEdits() || (unsent && !confirm('What you added here will be cleared. Carry on?')))) return;
  clearTimeout(timer);
  leaveFinish();
  job = null; pack = []; view = null; solo = false; drawn = '';
  setHash('');
  $('#result').replaceChildren();
  clearDrop();
  mode = 'drop';
  if (proMode) return toConfirm({});
  showScreen();
  $('#new').hidden = true;
  markList();
  arrive();
}

// ---------- the Pro tab ----------
function paintMode() {
  for (const b of document.querySelectorAll('#modes button')) b.setAttribute('aria-pressed', String((b.dataset.mode === 'pro') === proMode));
  $('#pro-fields').hidden = !proMode;
  $('#back').hidden = proMode;
  $('#confirm-h').textContent = proMode ? 'Pro brief' : 'Is this right?';
  $('#confirm-sub').textContent = proMode ? 'Give the product, its description and your angle. You read and change the brief before anything is paid.' : 'Correct anything that is wrong. Only what is written here is said.';
  $('#facts-more').textContent = proMode ? 'Change the name, price or description' : 'Change the name, price or text';
}
$('#modes').addEventListener('click', (e) => {
  const next = e.target.closest('button')?.dataset.mode;
  if (!next || (next === 'pro') === proMode || !keepEdits()) return;
  proMode = next === 'pro';
  typed.clear();
  paintMode();
  newVideo(true);
  if (proMode) $('#facts').open = true;
  listVideos();
});
$('#new').addEventListener('click', newVideo);
// The address holds the open video, so the skip link moves the focus without changing it.
$('.skip').addEventListener('click', (e) => { e.preventDefault(); $('#main').focus(); });

// ---------- follow a job ----------
const sheetsOf = (j) => Object.values(j.sheets);
const scriptDue = (j) => j.script.status === 'none' && j.brief.status === 'ready' && sheetsOf(j).every((s) => s.status === 'ready') && (!j.angles || (Boolean(j.picked) && j.direct?.status === 'ready'));
const planning = (j) => ['none', 'working'].includes(j.brief.status) || (j.brief.status === 'ready' && ['none', 'working'].includes(j.direct?.status));
// A later video of a pack is picked but has no pictures until the first one's are copied to it.
const awaitsShared = (j) => {
  const head = j.pack && pack.find((x) => x.id === j.pack.id);
  return Boolean(head) && head !== j && Boolean(j.picked) && j.script.status === 'none' && sheetsOf(head).every((s) => s.status === 'ready');
};
// Just approved: the answer can arrive a moment before the first picture is marked as being drawn.
const justApproved = (j) => Boolean(j.pro?.approved) && j.script.status === 'none' && sheetsOf(j).some((s) => s.status === 'none');
const working = (j) => j && (justApproved(j) || awaitsShared(j) || planning(j) || sheetsOf(j).some((s) => s.status === 'working') || j.script.status === 'working' || scriptDue(j) || filming(j) || j.post?.status === 'working');
let acting = false;
async function act(action, body, near) {
  if (acting) return false; // one request at a time: a second click does nothing
  acting = true;
  calm();
  $('#result').setAttribute('aria-busy', 'true');
  try {
    takeAnswer(await api(`/api/jobs/${job.id}/${action}`, body));
    draw(); follow();
    return true;
  }
  catch (err) { oops(why(err), near); return false; }
  finally { acting = false; $('#result').removeAttribute('aria-busy'); }
}
function follow() {
  clearTimeout(timer);
  if (mode !== 'job') return;
  if (!group().some(working) && !working(job) && !(demoNow() && filming(demoNow()))) { listVideos(); return; }
  const id = job.id;
  timer = setTimeout(async () => {
    try { if (!(await refresh())) return; }
    catch (err) { if (err.status === 401) return; say(why(err), true); }
    if (job?.id === id) follow();
  }, 1000);
}

function statusLine() {
  if (mode !== 'job') return '';
  if (job.brief.status === 'failed') return `Could not read the description: ${job.brief.error}`;
  if (job.brief.status !== 'ready') return 'Reading your product…';
  if (group().some(filming)) return 'Making your video. This can take a few minutes; you can leave this open.';
  if (job.direct?.photoUnusable) return 'This photo cannot be used.';
  const screen = screenNow();
  if (job.pro && screen === 'angles' && job.direct?.status !== 'working' && (job.direct?.status === 'angles' || choosing === job.id)) return 'Pick an angle and change what you want in it. Text only, nothing is paid.';
  if (job.pro && screen === 'angles') return job.direct?.status === 'working' ? (job.pro.picked || job.pro.brief ? 'Working on the brief…' : 'Finding six angles…') : job.pro.approved ? 'This brief is approved. Change what you want, then approve the changes.' : job.direct?.status === 'review' || job.direct?.status === 'ready' ? 'Read the brief and change what you want. Nothing is drawn until you approve it.' : 'The brief was not written.';
  if (screen === 'finish') return 'Your video is ready. Add the words, then save it.';
  if (job.direct?.status === 'working') return 'Planning your angles…';
  if (screen === 'angles') return open('angles') ? 'Pick the one that sounds like your shop.' : planning(job) ? 'Planning your angles…' : 'The angles were not written.';
  if (group().some((j) => j.script.status === 'working')) return 'Writing and checking the script…';
  if (sheetsOf(job).some((s) => s.status === 'working')) return 'Drawing the pictures…';
  if (group().length > 1) {
    const ready = group().filter((j) => j.video.status === 'done').length;
    const missing = group().flatMap((j, i) => (['failed', 'unknown'].includes(j.video.status) ? [`“${titleOf(j, i)}”`] : []));
    if (ready || missing.length) return `${ready} of ${group().length} videos are ready.${missing.length ? ` Not made: ${missing.join(', ')}.` : ''}`;
    return 'Three openings of one product. Read them, then approve.';
  }
  if (job.video.status === 'done') return 'Your video is ready.';
  if (demoNow() && filming(demoNow())) return 'Making your demo. This can take a few minutes; you can leave this open.';
  if (job.script.status === 'ready') return hasDemo(job.seconds) ? 'Read the script. You can try a short demo before you pay for the whole video.' : 'Read the words, then approve the video.';
  return working(job) ? 'Getting the script ready…' : 'This video needs your attention.';
}

function sheetCard(kind, s) {
  const place = kind.startsWith('environment');
  const title = { environment: 'The place', environment2: 'The second place', character2: 'The second person' }[kind] ?? 'The presenter';
  const busy = s.status === 'working';
  // A new place picture is paid, so the button says what it costs.
  const cost = config.demo === 'none' ? ` · ${usd(config.prices.sheet[kind === 'environment' ? job.photos.environment.length : 0])}` : '';
  const what = title.toLowerCase();
  return el('figure', { className: `sheet ${s.status}` },
    s.file ? el('img', { src: `/media/${job.id}/${s.file}`, alt: title }) : el('div', { className: 'skeleton' }, busy ? `Drawing ${place ? what : kind === 'character' ? 'your presenter' : what}` : s.error ?? 'Not drawn yet'),
    el('figcaption', {}, el('span', {}, title),
      s.preset || s.status !== 'ready' || kind !== 'character' ? null : el('button', { type: 'button', disabled: Boolean(s.saved), textContent: s.saved ? 'Saved for your next videos' : 'Use this person again', onclick: async () => { if (keepEdits() && await act('keep', {})) loadKept(); } }),
      s.shared ? el('small', {}, 'Made with the first video') : null,
      s.preset || s.shared ? null : el('button', { type: 'button', disabled: busy || filming(job) || job.script.status === 'working', textContent: `${s.file ? 'Redraw' : 'Try'} ${what}${s.file ? '' : ' again'}${cost}`, onclick: () => { if (keepEdits()) act('sheet', { kind }); } })),
    !s.shared && s.setting && !busy && job.direct?.setting && s.setting !== job.direct.setting ? el('p', { className: 'hint' }, 'The place picture was made for another idea.') : null,
    s.file && s.error ? el('p', { className: 'hint' }, `No new picture was made, so this one is kept: ${s.error}`) : null,
    s.error && s.charge ? el('p', { className: 'hint' }, chargeText(s.charge)) : null,
    s.preset || s.shared || job.script.status === 'none' ? null : el('p', { className: 'hint' }, 'The script is written again for the new picture.'));
}

/** What each @Image number stands for, in the order the files are sent: product photos, presenter, place. */
function plainNames(text) {
  const names = [...job.photos.product.map(() => 'your product'), ...(job.sheets.character?.file ? ['the presenter'] : []), ...(job.sheets.environment?.file ? ['the place'] : []), ...(job.sheets.character2?.file ? ['the second person'] : []), ...(job.sheets.environment2?.file ? ['the second place'] : [])];
  return text.replace(/(?:the product in )?@Image(\d+)/gi, (all, n) => names[n - 1] ?? all).replace(/your product(?:(?:,| and) your product)+/g, 'your product').replace(/^./, (c) => c.toUpperCase());
}
const SAYS = / Says: "([^"]*)"/g;
// The second voice's words and the note that announces them.
const REPLY = / ?First the second voice, [^,]*, Says: "([^"]*)"/;
// The vowel marks in the script are for the video model; the shop reads the plain words. A doubled letter stays.
const plainSaid = (s) => s.replace(/[\u064B-\u0650\u0652-\u065F\u0670]/g, '');
const saysIn = (text) => [...text.matchAll(SAYS)].map((m) => plainSaid(m[1]));
const spokenIn = (prompt) => plainSaid(/exactly these words and nothing else: "([^"]+)"/.exec(prompt ?? '')?.[1] ?? '')
  ||
  String(prompt ?? '').split('\n').flatMap((l) => (/^[\d.]+s to /.test(l) ? saysIn(l) : [])).join(' ');
// Said to the video model in every shot; it tells the shop nothing.
const REPEATED = / ?(?:(?:The product keeps its exact shape, size and front|The talking never stops while|The talking carries on while|The voice carries on over it)[^.]*\.|A short beat, then the person in the picture answers\.|By [\d.]+s the last word is finished.*? until [\d.]+s\.)/g;
/** The video shot by shot, read from the script itself: what is seen, the words that fall there and the sound. */
function shotsOf(prompt) {
  const beats = [...prompt.matchAll(/^(\d+(?:\.\d+)?)s to (\d+(?:\.\d+)?)s:\s*(.+)$/gm)], line = spokenIn(prompt).split(/\s+/).filter(Boolean);
  if (!beats.length) return [];
  const sounds = /^SFX: (.*)$/m.exec(prompt)?.[1] ?? '', from = config.silence, talk = Number(beats.at(-1)[2]) - 2 * from;
  const wordAt = (s) => Math.round(Math.min(1, Math.max(0, (s - from) / talk)) * line.length);
  return beats.map(([, a, b, what], i) => ({
    from: Number(a), to: Number(b),
    seen: plainNames(what.replace(REPLY, '').replace(SAYS, '').replace(/^SHOT \d+\. /, '').replace(/^(The same view as shot 1\.) [^.]*\./, '$1').replace(REPEATED, '').replace(/ ?\(?where it is normally worn\)?/g, '')).replace(/([.!?] )(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()),
    said: saysIn(what).length ? [REPLY.test(what) ? `Other voice: ${REPLY.exec(what)[1]}` : '', saysIn(what.replace(REPLY, '')).join(' ')].filter(Boolean).join(' · ') : / Says: "/.test(prompt) ? '' : line.slice(wordAt(Number(a)), wordAt(Number(b))).join(' '),
    sound: new RegExp(`Shot ${i + 1}: ([^.]*)`).exec(sounds)?.[1] ?? '',
  }));
}
function storyboard(prompt) {
  const shots = shotsOf(prompt);
  if (!shots.length) return null;
  return el('section', { className: 'beats', ariaLabel: 'What the video shows' }, el('h3', {}, 'Your video, shot by shot'),
    el('p', { className: 'hint' }, `${shots.length === 1 ? 'One shot with no cut' : `${shots.length} shots joined by cuts`}, ${job.seconds} seconds in all. A cut may fall a word earlier or later than shown.`),
    el('ol', {}, ...shots.map((s, i) => el('li', {},
      el('p', { className: 'when' }, el('strong', {}, `Shot ${i + 1}`), el('span', {}, `${s.from}–${s.to} s`)),
      el('dl', {}, el('div', {}, el('dt', {}, 'Seen'), el('dd', { dir: 'auto' }, s.seen)),
        s.said ? el('div', {}, el('dt', {}, 'Said'), el('dd', { className: 'said', dir: 'auto' }, s.said)) : null,
        s.sound ? el('div', {}, el('dt', {}, 'Sound'), el('dd', { dir: 'auto' }, s.sound)) : null)))));
}

// The waiting screen. One node is kept while the job waits, so its animation never restarts.
let waiting = null;
const started = new Map();
function waitSteps(j) {
  if (filming(j)) return ['video', ['Sending your script', 'Filming your video', 'Ready to check'], j.video.status === 'submitting' ? 0 : 1];
  const drawing = sheetsOf(j).some((s) => s.status === 'working');
  if (j.pro && !j.pro.approved) return ['angles', ['Reading your product', j.pro.picked || j.pro.brief ? 'Writing the brief' : 'Finding six angles'], j.brief.status === 'ready' ? 1 : 0];
  if (j.angles && !j.picked) return ['angles', ['Reading your product', 'Planning your angles'], j.brief.status === 'ready' ? 1 : 0];
  if (j.angles) return ['script', ['Drawing the pictures', 'Writing and checking the script'], drawing ? 0 : 1];
  const at = j.brief.status !== 'ready' ? 0 : j.script.status === 'working' ? 3 : drawing ? 2 : 1;
  return ['script', ['Reading your description', 'Planning the video', 'Drawing the pictures', 'Writing and checking the script'], at];
}
const since = (key) => {
  if (!started.has(key)) started.set(key, Date.now());
  return Math.floor((Date.now() - started.get(key)) / 1000);
};
function waitingScreen(j) {
  const [kind, steps, at] = waitSteps(j);
  const key = `${j.id}/${kind}`;
  if (waiting?.dataset.key !== key) {
    since(key);
    // The product on a phone screen of the shape that was chosen.
    const art = el('div', { className: `finder ${shapeClass(j.aspect)}`, ariaHidden: 'true' }, el('img', { src: `/media/${j.id}/${j.photos.product[0]}`, alt: '' }),
      el('span', { className: 'rec' }, kind === 'video' ? 'Filming' : 'Writing'));
    waiting = el('div', { className: 'wait' }, art,
      el('p', { className: 'now-step' }), el('ol', { className: 'progress' }, ...steps.map((s) => el('li', {}, el('span', {}, s)))),
      el('ul', { className: 'early' }), el('p', { className: 'clock' }), el('p', { className: 'hint' }, kind === 'video' ? 'This can take a few minutes. You can leave this page open and come back.' : 'Usually under a minute. Nothing is filmed until you approve the price.'));
    waiting.dataset.key = key;
  }
  [...$('.progress', waiting).children].forEach((li, i) => { li.className = i < at ? 'done' : i === at ? 'now' : ''; });
  $('.now-step', waiting).textContent = steps[at];
  $('.clock', waiting).textContent = clock(since(key));
  // Each idea is shown as it comes: first what it is, then its words once they are checked.
  const early = kind === 'angles' && !j.pro ? j.direct?.early ?? [] : [];
  $('.early', waiting).replaceChildren(...early.map((c) => el('li', { className: c.ready ? 'ready' : '' }, el('strong', {}, c.seconds ? `${lengthTag(c.seconds)} · ${c.title}` : c.title), c.line ? el('q', { dir: 'auto' }, c.line) : el('span', { dir: 'auto' }, c.idea),
    c.ready ? null : el('small', {}, 'Checking the words…'))));
  return waiting;
}
setInterval(() => {
  if (waiting?.isConnected) $('.clock', waiting).textContent = clock(since(waiting.dataset.key));
}, 500);

// What was chosen for this video, by the shop or for it.
function decisions() {
  const by = (name) => (name === 'you' ? 'Chosen by you' : 'Chosen for you');
  const d = job.direct, s = job.script;
  const busy = filming(job) || s.status === 'working';
  const row = (what, value, note, extra) => el('li', {}, el('span', {}, what), el('strong', { dir: 'auto' }, value), note ? el('em', {}, note) : null, extra ?? null);
  const use = (action, index) => el('button', { type: 'button', className: 'another', disabled: busy, textContent: 'Use this', title: 'Writes the script again. No picture or video is paid for.', onclick: () => { if (keepEdits()) act(action, { index }); } });
  const rows = [row('Kind of video', currentType()?.label ?? '', by(job.brief.pickedBy ?? 'you'))];
  if (d?.status === 'ready') {
    if (d.idea) rows.push(row('Idea', d.idea, by(d.ideaBy)));
    // With angles, the other ideas are on the angle screen.
    if (s.status === 'ready' && !job.angles) (d.concepts ?? []).forEach((c, i) => { if (c.idea !== d.idea) rows.push(row('Other idea', c.idea, null, use('idea', i))); });
    if (s.status === 'ready' && job.filming) rows.push(row('Camera', job.filming === 'tripod' ? 'On a tripod' : 'Handheld', by(['tripod', 'handheld'].includes(job.camera) ? 'you' : null)));
    const shots = (job.scenes?.shots ?? []).map((x) => plainNames(x.action ?? '')).filter(Boolean);
    rows.push(row('What happens', shots.length ? shots.map((x, i) => `${i + 1}. ${x.replace(/[\s.]*$/, '.')}`).join(' ') : 'The plain steps for this product', job.scenes?.changed ? 'Written for this product' : null,
      job.pro ? null : el('button', { type: 'button', className: 'another', disabled: busy, textContent: 'Try another', title: 'Writes the script again. No picture or video is paid for.', onclick: () => { if (keepEdits()) act('style', {}); } })));
  }
  const L = job.lines;
  const spoken = s.status === 'ready' ? spokenIn(s.prompt) : null;
  // Typed by the shop, or changed by hand in the script: the script says what is said.
  if (spoken && (L?.chosen == null || L.options[L.chosen].line !== spoken)) rows.push(row('Spoken line', spoken, by(job.say || L?.chosen != null ? 'you' : null)));
  if (s.status === 'ready' && L?.chosen != null) {
    L.options.forEach((o, i) => {
      if (o.problems.length) return;
      const picked = i === L.chosen;
      if (picked && o.line !== spoken) return;
      rows.push(row(picked ? 'Spoken line' : 'Other line', o.line, picked ? by(L.by) : o.how,
        picked ? null : use('line', i)));
    });
  }
  if (s.status === 'ready') rows.push(row('Claim check', s.violations.length ? `${s.violations.length} to fix` : 'Passed'));
  return el('details', { className: 'panel' }, el('summary', {}, 'Decisions'), el('div', { className: 'decisions' }, el('ul', {}, ...rows)));
}

/** Where and how the product is used, as the AI read it and as every shot has to follow it. A wrong guess is corrected here. */
function usageFields(disabled = false) {
  const u = job.product.usage ?? { area: 'none', items: [] }, inputs = {};
  const field = (key, label, input, hint) => {
    inputs[key] = input;
    input.disabled = disabled;
    input.dataset.field = '';
    return el('label', { className: 'field' }, label, hint ? el('small', {}, hint) : null, input);
  };
  const line = (key, label, max, hint) => field(key, label, el('input', { defaultValue: u[key] ?? '', maxLength: max, dir: 'auto' }), hint);
  const area = el('select', {}, ...Object.entries(config.areas).map(([value, textContent]) => el('option', { value, textContent, selected: value === u.area })));
  area.defaultValue = u.area; // a dropdown has none of its own, so it always looked edited
  const node = el('div', { className: 'usage' },
    u.stated ? null : el('p', { className: 'hint' }, 'AI guessed how this product is used. Every shot follows it, so correct it if it is wrong.'),
    field('area', 'Where it goes', area), line('how', 'How it is used', 240), line('act', 'What the hand does in the video', 120), line('never', 'Never show', 160),
    field('items', 'Items in the pack', el('textarea', { rows: 3, defaultValue: (u.items ?? []).join('\n'), dir: 'auto' }), 'One on each line, the main one first. Empty for one product.'));
  return {
    node,
    value: () => ({ ...Object.fromEntries(['area', 'how', 'act', 'never'].map((k) => [k, inputs[k].value.trim()])), items: inputs.items.value.split('\n').map((x) => x.trim()).filter(Boolean) }),
    sent: () => { for (const i of Object.values(inputs)) i.defaultValue = i.value; },
  };
}
const usagePanel = (usage, open = false) => el('details', { className: 'panel', open }, el('summary', {}, 'How the product is used'), usage.node);

// What was read from the shop's text. A wrong price or fact is corrected here, before anything is paid.
function understood() {
  const d = job.direct, s = job.script, p = job.product;
  const busy = filming(job) || !['ready', 'failed'].includes(s.status);
  const field = (key, label, max, hint) => el('label', { className: 'field' }, label, hint ? el('small', {}, hint) : null, el('input', { name: key, defaultValue: p[key] ?? '', maxLength: max, disabled: busy, dir: 'auto' }));
  const error = el('p', { className: 'error', role: 'alert' }), usage = usageFields(busy);
  const box = el('details', { className: 'panel facts', open: s.status === 'failed' || s.violations?.length > 0 }, el('summary', {}, 'What we understood'),
    field('name', 'Product', 160), field('fact', 'Main fact', 300),
    el('div', { className: 'row' }, field('size', 'Size', 300), field('price', 'Price', 80, 'Said only if you give one.')),
    field('language', 'Spoken language', 60), usage.node, error,
    el('button', { type: 'button', disabled: busy, textContent: 'Save and rewrite', onclick: () => {
      const facts = Object.fromEntries([...box.querySelectorAll('input[name]')].map((i) => [i.name, i.value.trim()]));
      error.textContent = !facts.name ? 'Give the product a name.' : !facts.language ? 'Say which language is spoken.' : '';
      const area = $('#prompt');
      if (error.textContent || (area && area.value !== s.prompt && !confirm('Your unsaved changes to the script will be lost. Carry on?'))) return;
      act('facts', { ...facts, usage: usage.value() });
    } }), el('p', { className: 'hint' }, 'Writes the script again. No picture or video is paid for.'));
  return box;
}

/** What the studio had to guess, said where the money is approved. */
function gapsNote(facts) {
  const gaps = job.direct?.unresolved ?? [];
  if (!gaps.length) return null;
  return el('div', { className: 'gaps' }, el('strong', {}, 'Check before you pay:'), el('ul', {}, ...gaps.map((x) => el('li', { dir: 'auto' }, x))),
    el('button', { type: 'button', className: 'link', textContent: 'Check the facts', onclick: () => {
      facts.open = true;
      facts.scrollIntoView({ block: 'start' });
      $('summary', facts).focus({ preventScroll: true });
    } }));
}

/** Good or bad, kept with this script. It changes nothing by itself. */
function ratingRow() {
  const pick = (verdict, label) => {
    const b = el('button', { type: 'button', textContent: label, ariaPressed: String(job.script.rating === verdict), onclick: () => act('rate', { verdict }) });
    b.dataset.key = `rate-${verdict}`;
    return b;
  };
  return el('div', { className: 'actions rating', role: 'group', ariaLabel: 'Rate this script' }, el('span', {}, 'Is this script good?'), pick('good', 'Good'), pick('bad', 'Bad'));
}

/** One spoken word is changed here, without opening the full instructions. */
function wordsEditor(line, gate) {
  if (REPLY.test(job.script.prompt ?? '')) return el('p', { className: 'hint' }, 'Two voices speak here. Change the words in the brief.');
  const id = job.id, most = lengthOf(job.seconds, job.pace)?.most;
  const area = el('textarea', { rows: 4, id: 'said', value: typed.get(id)?.text ?? line, maxLength: 600, dir: 'auto' });
  area.dataset.key = 'said';
  const count = el('p', { className: 'hint', id: 'said-count' });
  const use = el('button', { type: 'button', textContent: 'Use these words', onclick: async () => {
    const full = $('#prompt');
    if (full && full.value !== job.script.prompt && !confirm('Your unsaved changes to the full instructions will be lost. Carry on?')) return;
    const mine = typed.get(id) ?? { text: area.value };
    typed.set(id, { ...mine, sent: true });
    rewording = id;
    if (!await act('say', { text: area.value }, area)) { rewording = null; typed.set(id, { ...mine, sent: false }); }
  } });
  use.dataset.key = 'use-words';
  const sync = () => {
    const n = words(area.value), changed = area.value !== line;
    count.textContent = most ? `${n} of ${most} words for ${job.seconds} seconds.` : `${n} words.`;
    count.classList.toggle('bad', n > most);
    use.disabled = !changed;
    gate();
  };
  area.addEventListener('input', () => { if (area.value === line) typed.delete(id); else typed.set(id, { text: area.value, sent: false }); sync(); });
  sync();
  return el('details', { className: 'panel wordsedit', open: typed.has(id) }, el('summary', {}, 'Change the words said'),
    el('label', { className: 'field' }, 'Words said', area), count,
    el('div', { className: 'actions' }, use), el('p', { className: 'hint' }, `Writes the script again with exactly these words. No picture or video is paid for.`));
}

const pictures = () => el('details', { className: 'panel', open: sheetsOf(job).some((s) => s.status === 'failed') }, el('summary', {}, 'Pictures'),
  el('div', { className: 'sheets' }, ...Object.entries(job.sheets).map(([k, s]) => sheetCard(k, s))));
// Every take was paid for, so the older ones stay within reach.
function takes() {
  const old = job.takes ?? [];
  return old.length ? el('details', { className: 'note' }, el('summary', {}, `Earlier takes (${old.length})`),
    el('ul', {}, ...old.map((t, i) => el('li', {}, el('a', { href: `/media/${job.id}/${t.file}`, download: `${job.type}-take-${i + 1}.${t.file.split('.').pop()}` }, `Download take ${i + 1}`), ` · ${t.seconds} s`)))) : null;
}
/** The video paid for before, kept within sight while a newer try is unsettled or has failed. */
function earlierVideo() {
  const t = job.video.status === 'done' || filming(job) ? null : job.takes?.at(-1);
  if (!t) return null;
  const src = `/media/${job.id}/${t.file}`, ext = t.file.split('.').pop();
  return el('section', { className: 'earlier', ariaLabel: 'Your earlier video' }, el('h3', {}, 'Your earlier video'),
    ext === 'svg' ? el('img', { src, alt: 'Your earlier video' }) : el('video', { src, controls: true, preload: 'metadata', playsInline: true }),
    el('p', {}, el('a', { href: src, download: `${job.type}-video.${ext}`, className: 'button' }, 'Download it')));
}
/** A new take that failed, said beside the video that is still there. */
function failedTake() {
  const f = job.failure, s = job.script;
  if (!f) return null;
  const retry = s.status === 'ready' && !s.violations.length ? el('button', { type: 'button', className: 'primary', textContent: `Try again · ${s.price ? usd(s.price) : 'free in demo'}`, onclick: async () => {
    if (await act('video', { key: job.script.key })) { view = null; drawn = ''; draw(); }
  } }) : null;
  if (retry) retry.dataset.key = 'retry';
  return el('div', { className: 'alert failed-take' }, el('p', {}, el('strong', {}, 'The new video failed. Your earlier video is still here.')),
    el('p', {}, f.error ?? ''), el('p', {}, chargeText(f.charge)), retry ? el('div', { className: 'actions' }, retry) : null);
}
const removeRow = () => el('p', { className: 'remove' }, el('button', { type: 'button', className: 'link', textContent: 'Remove from my list', onclick: remove }),
  el('small', { className: 'hint' }, ' This only hides it. Its photos, videos and text stay saved.'));

// ---------- angles ----------
const chosenAngle = new Map(); // what is selected on the angle screen, per job, across redraws
const TONE_WORDS = { excited: 'Excited', teasing: 'Teasing', surprised: 'Surprised', confiding: 'Like telling a friend', matter_of_fact: 'Plain and sure' };
const titleOf = (j, i) => j.direct?.title ?? config.angles?.[j.direct?.angle] ?? `Video ${i + 1}`;
const radio = (name, value, checked, disabled, onchange) => {
  const input = el('input', { type: 'radio', name, value, checked, disabled, onchange });
  input.dataset.key = `${name}-${value}`;
  return input;
};
// The brief of a Pro job: what each worker wrote, open to change, and one button that pays for the pictures.
const BRIEF_BEAT = [['feel', 'Voice'], ['face', 'Face'], ['framing', 'Shot'], ['action', 'Action'], ['sfx', 'Sound'], ['silent', 'Understood with the sound off']];
let choosing = null; // the job whose angles are on screen although it already has a brief
const angleAt = new Map(); // job id -> the angle selected, across redraws
function angleScreen() {
  const d = job.direct, options = job.pro.options, b = job.pro.brief;
  const was = options.findIndex((a) => a.idea === job.pro.picked?.idea);
  let at = Math.min(angleAt.get(job.id) ?? Math.max(0, was), options.length - 1);
  const edit = {}, inputs = {};
  const put = () => {
    const chosen = was === at ? job.pro.picked : options[at];
    for (const [k, input] of Object.entries(inputs)) { edit[k] = chosen[k]; input.value = input.defaultValue = chosen[k]; }
  };
  const field = ([k, label, rows]) => {
    const input = inputs[k] = el(rows > 1 ? 'textarea' : 'input', { dir: 'auto', ...(rows > 1 ? { rows } : {}) });
    input.dataset.field = '';
    input.addEventListener('input', () => { edit[k] = input.value; });
    return el('label', { className: 'field' }, label, input);
  };
  const cards = options.map((a, i) => el('label', { className: 'angle' }, radio('pro-angle', String(i), i === at, false, () => {
    const dirty = Object.values(inputs).some((x) => x.value !== x.defaultValue);
    if (dirty && !confirm('What you changed in this angle will be lost. Carry on?')) { cards[at].querySelector('input').checked = true; return; }
    at = i; angleAt.set(job.id, i); put();
  }), el('span', {}, a.seconds ? el('small', { className: 'tag' }, `${lengthTag(a.seconds)} · ${filmPrice(a.seconds)}`) : null, el('strong', {}, a.title), el('span', { className: 'idea', dir: 'auto' }, a.idea), el('small', { dir: 'auto' }, `Opens on: ${a.hook}`), el('small', { dir: 'auto' }, `For: ${a.who}`), el('small', { dir: 'auto' }, a.why))));
  const fields = [['idea', 'Idea', 2], ['hook', 'First second', 1], ['who', 'Buyer', 1]].map(field);
  put();
  const usage = usageFields();
  const write = el('button', { type: 'button', className: 'primary', textContent: 'Write the brief for this angle · free', onclick: async () => {
    if (b && !confirm('A new brief replaces the one you have, and that one is not kept. Carry on?')) return;
    for (const x of Object.values(inputs)) x.defaultValue = x.value;
    usage.sent();
    choosing = null;
    if (!await act('plan', { angle: at, edit, usage: usage.value() }, write)) choosing = b ? job.id : null;
  } });
  const more = el('button', { type: 'button', textContent: 'Six other angles · free', onclick: async () => {
    if (!keepEdits()) return;
    angleAt.delete(job.id);
    await act('plan', { more: true }, more);
  } });
  return [el('div', { className: 'brief-screen' },
    d?.error ? el('p', { className: 'alert' }, d.error) : null,
    el('p', { className: 'hint' }, 'AI proposed these from your description and photos, with no research. Check each claim.'),
    el('fieldset', { className: 'angles' }, el('legend', { className: 'hint' }, `${options.length} angles`), ...cards), ...fields, usagePanel(usage, !job.product.usage?.stated),
    el('div', { className: 'actions' }, more, b ? el('button', { type: 'button', textContent: 'Back to the brief', onclick: () => { if (!keepEdits()) return; choosing = null; drawn_(); } }) : null),
    el('div', { className: 'approve' }, el('span', { className: 'hint' }, 'Next you read the brief. Nothing is drawn until you approve it.'), write)), removeRow()];
}
function proScreen() {
  const d = job.direct, b = job.pro.brief;
  if (job.brief.status === 'failed') return [el('p', { className: 'alert' }, `Could not read your product: ${job.brief.error}`), el('button', { type: 'button', textContent: 'Try again', onclick: () => act('script', {}) }), removeRow()];
  if (d?.photoUnusable) return [el('p', { className: 'alert' }, 'The photo does not show the product. Start a new video with a clear photo of it. No image was paid for.'), removeRow()];
  if (planning(job)) return [waitingScreen(job)];
  if (job.pro.options && (!b || choosing === job.id)) return angleScreen();
  if (!b) return [el('p', { className: 'alert' }, `The brief was not written.${d?.error ? ` ${d.error}` : ''}`), el('button', { type: 'button', className: 'primary', textContent: 'Build the brief again', onclick: () => act('plan', {}) }), removeRow()];

  const edit = structuredClone(b), inputs = [], usage = usageFields();
  inputs.push(...usage.node.querySelectorAll('[data-field]'));
  const field = (label, value, set, rows = 1) => {
    const input = el(rows > 1 ? 'textarea' : 'input', { dir: 'auto', ...(rows > 1 ? { rows } : {}) });
    input.value = input.defaultValue = value ?? '';
    input.dataset.field = '';
    input.addEventListener('input', () => { set(input.value); count(); });
    inputs.push(input);
    return el('label', { className: 'field' }, label, input);
  };
  const counter = el('p', { className: 'hint' });
  const count = () => {
    const n = words(edit.beats.flatMap((x) => [x.reply, x.says]).join(' ')), most = lengthOf(job.seconds, job.pace).most;
    counter.textContent = `${n} words for ${job.seconds} seconds. ${most} is the most.`;
    counter.classList.toggle('bad', n > most);
  };
  const fact = (what, value) => (value ? [el('dt', {}, what), el('dd', { dir: 'auto' }, value)] : []);
  const why = el('dl', { className: 'why' }, ...fact('For', b.purpose.who), ...fact('Built on', b.purpose.fact), ...fact('Then they', b.purpose.action),
    ...fact('Insight', b.insight), ...fact('Stakes', b.stakes), ...fact('First second', b.hook.picture), ...fact('It asks', b.hook.question), ...fact('Answered', b.hook.answer),
    ...fact('Only this product', b.swap), ...fact('They keep', b.takeaway), ...fact('Seen with sound off', b.proof_beat));
  // The second person and place. What is switched off here is left out when the brief is checked.
  const spoken = currentType()?.spoken, companion = b.cast.companion ?? { voice: 'none' };
  const tick = (label, on, set) => {
    const box = el('input', { type: 'checkbox', defaultChecked: Boolean(on), checked: Boolean(on) });
    box.dataset.field = '';
    box.addEventListener('change', () => set(box.checked));
    return el('label', { className: 'check' }, box, label);
  };
  const voice = el('select', {}, ...[['none', 'Nobody else'], ['off', 'A voice from behind the phone · free'], ['seen', 'A second person in the picture · one more picture']].map(([value, textContent]) => el('option', { value, textContent, selected: value === companion.voice })));
  voice.dataset.field = '';
  voice.defaultValue = voice.value; // a dropdown has none of its own, so it always looked edited
  edit.cast.companion ??= { voice: 'none' };
  // Boxes about someone else are there only when there is someone else.
  const onlyOther = [], onlySeen = [];
  const showOther = () => {
    for (const box of onlyOther) box.hidden = voice.value === 'none';
    for (const box of onlySeen) box.hidden = voice.value !== 'seen';
  };
  const other = (box, list = onlyOther) => { list.push(box); return box; };
  voice.addEventListener('change', () => { edit.cast.companion.voice = voice.value; showOther(); });
  const two = spoken && job.seconds >= 9;
  const others = job.seconds < 9 ? null : el('fieldset', { className: 'beat' }, el('legend', {}, 'Cast and places'),
    two ? el('label', { className: 'field' }, 'Someone else', voice) : null,
    two ? other(field('Who they are', companion.who, (v) => { edit.cast.companion.who = v; })) : null,
    two ? other(field('What they look like', companion.person_note, (v) => { edit.cast.companion.person_note = v; }), onlySeen) : null,
    field('Second place (empty for one place)', b.cast.second_place, (v) => { edit.cast.second_place = v; }));
  const beats = b.beats.map((beat, i) => el('fieldset', { className: 'beat' }, el('legend', {}, `Shot ${i + 1}${beat.role ? ` · ${beat.role}` : ''}${beat.job ? `: ${beat.job}` : ''}`),
    two ? other(field('The other voice, heard first', beat.reply, (v) => { edit.beats[i].reply = v; })) : null,
    spoken ? field('Words', beat.says, (v) => { edit.beats[i].says = v; }, 2) : null,
    el('p', { className: 'hint', dir: 'auto' }, plainNames([beat.framing, beat.action].filter(Boolean).map((t) => t.replace(/[\s.]*$/, '.')).join(' '))),
    el('details', {}, el('summary', {}, 'Change how it is filmed and said'),
      two ? other(tick('The second person is in the picture', beat.other, (v) => { edit.beats[i].other = v; }), onlySeen) : null,
      job.seconds >= 9 ? tick('Filmed in the second place', beat.second, (v) => { edit.beats[i].second = v; }) : null,
      ...BRIEF_BEAT.map(([k, label]) => field(label, beat[k], (v) => { edit.beats[i][k] = v; })),
      el('dl', { className: 'why' }, ...fact('Feeling', beat.why), ...fact('Because', beat.because), ...fact('So next', beat.therefore)))));
  const cast = [...['sex', 'age', 'head', 'outfit'].map((k) => config.choices[k][job.pro.chosen?.[k] ?? b.cast[k]]), job.pro.note || b.cast.person_note].filter(Boolean).join(', ');
  count();
  showOther();

  // An estimate: a second picture already drawn for the same description costs nothing again.
  const more = [b.beats.some((x) => x.other) && job.sheets.character2?.status !== 'ready', b.beats.some((x) => x.second) && job.sheets.environment2?.status !== 'ready'].filter(Boolean).length;
  const missing = (kind) => job.sheets[kind] && job.sheets[kind].status !== 'ready';
  const sheets = config.demo === 'none' ? (missing('environment') ? config.prices.sheet[job.photos.environment.length] : 0) + (missing('character') ? config.prices.sheet[0] : 0) + more * config.prices.sheet[0] : 0;
  const drawn = sheetsOf(job).every((s) => s.status === 'ready') && !more;
  const approve = el('button', { type: 'button', className: 'primary', textContent: drawn ? 'Approve the changes · free' : `Approve and draw the pictures${sheets ? ` · ${usd(sheets)}` : ''}`,
    onclick: async () => {
      // What is typed is what is sent, so the redraw that follows loses nothing. A send that fails leaves it unsaved.
      const before = inputs.map((i) => i.defaultValue), label = approve.textContent;
      for (const i of inputs) i.defaultValue = i.value;
      approve.disabled = true;
      approve.textContent = 'Checking the words…';
      const sent = await act('brief', { brief: edit, usage: usage.value() }, approve);
      approve.disabled = false;
      approve.textContent = label;
      if (!sent) inputs.forEach((i, at) => { i.defaultValue = before[at]; });
      else if (job.pro.approved) { view = null; drawn_(); }
    } });
  approve.dataset.key = 'approve';
  const change = el('input', { maxLength: 500, dir: 'auto', placeholder: 'For example: start with the price' });
  const again = el('button', { type: 'button', textContent: 'Write another brief', onclick: () => { if (confirm('A new brief replaces this one, and this one is not kept. Carry on?')) act('plan', { note: change.value, usage: usage.value() }); } });

  const angles = el('button', { type: 'button', textContent: job.pro.options ? 'Choose another angle' : 'Get six angles · free', onclick: async () => {
    if (!keepEdits()) return;
    choosing = job.id;
    if (job.pro.options) drawn_(); else await act('plan', { more: true }, angles);
  } });
  return [el('div', { className: 'brief-screen' },
    el('p', { className: 'hint' }, 'AI wrote this from your description and it can be wrong. Check every claim before you approve: the words below are what gets said.'),
    d.error ? el('p', { className: 'alert' }, `No new brief was written, so this one is kept: ${d.error}`) : null,
    d.problems?.length ? el('div', { className: 'alert' }, el('strong', {}, 'Fix these first:'), el('ul', {}, ...d.problems.map((x) => el('li', {}, x)))) : null,
    job.pro.review ? el('div', { className: 'panel' }, el('strong', {}, job.pro.review.reaches && !job.pro.review.notes.length ? 'Reviewer: the goal comes across' : 'Reviewer notes, your call'),
      job.pro.review.silent ? el('p', { className: 'hint', dir: 'auto' }, `A viewer with the sound off saw: ${job.pro.review.silent}`) : null,
      job.pro.review.notes.length ? el('ul', {}, ...job.pro.review.notes.map((x) => el('li', { dir: 'auto' }, x))) : null) : null,
    usagePanel(usage, d.problems?.some((x) => x.startsWith('Wrong use'))),
    field('Idea', b.idea, (v) => { edit.idea = v; }, 2), el('details', {}, el('summary', {}, 'Why this video'), why), ...beats, counter, others,
    cast ? el('p', { className: 'hint', dir: 'auto' }, `Person: ${cast}. ${b.cast.why}`) : null,
    b.unresolved.length ? el('details', { className: 'panel' }, el('summary', {}, `Would make it better (${b.unresolved.length})`), el('ul', {}, ...b.unresolved.map((x) => el('li', {}, x)))) : null,
    el('label', { className: 'field' }, 'Ask for a change', change), el('div', { className: 'actions' }, again, angles),
    el('div', { className: 'approve' }, el('span', { className: 'hint' }, `Then you read the script and approve the video · ${filmPrice(job.seconds)}.`), approve)), removeRow()];
}
const drawn_ = () => { drawn = ''; draw(); };
function anglesScreen() {
  if (job.pro) return proScreen();
  const d = job.direct;
  const presenter = job.sheets.character ? ['character', job.sheets.character] : Object.entries(job.sheets)[0];
  const strip = presenter ? el('div', { className: 'presenter' }, sheetCard(...presenter)) : null;
  if (job.brief.status === 'failed') return [el('p', { className: 'alert' }, `Could not read your product: ${job.brief.error}`), el('button', { type: 'button', textContent: 'Try again', onclick: () => act('script', {}) }), removeRow()];
  if (d?.photoUnusable) return [el('p', { className: 'alert' }, 'The photo does not show the product. Start a new video with a clear photo of it. No image was paid for.'), removeRow()];
  if (planning(job)) return [waitingScreen(job)];
  const concepts = d?.concepts ?? [];
  if (d?.status !== 'ready' || !concepts.length) return [el('p', { className: 'alert' }, `The angles were not written.${d?.error ? ` ${d.error}` : ''}`), el('button', { type: 'button', className: 'primary', textContent: 'Try again', onclick: () => act('script', {}) }), strip, removeRow()];

  const own = job.sayFirst ?? job.say;
  const secondsOf = (c) => c.seconds ?? job.seconds;
  const groups = config.lengths.map((l) => ({ ...l, at: concepts.flatMap((c, i) => (secondsOf(c) === l.seconds ? [i] : [])) })).filter((g) => g.at.length);
  const mine = job.picked?.angles;
  const sel = chosenAngle.get(job.id) ?? { at: mine?.length > 1 ? `all-${secondsOf(concepts[mine[0]] ?? concepts[0])}` : String(mine?.[0] ?? groups[0].at[0]) };
  if (sel.at.startsWith('all-') ? !groups.some((g) => `all-${g.seconds}` === sel.at && g.at.length >= 3) : !concepts[sel.at]) sel.at = String(groups[0].at[0]);
  chosenAngle.set(job.id, sel);
  const busy = filming(job) || job.script.status === 'working';

  const button = el('button', { type: 'button', className: 'primary', disabled: busy, onclick: pickAngles });
  button.dataset.key = 'pick';
  const sync = () => { button.textContent = sel.at.startsWith('all-') ? 'Write all three' : 'Write this video'; };
  const choose = (value) => () => { sel.at = value; sync(); };
  const card = (i) => {
    const c = concepts[i];
    return el('label', { className: 'angle' }, radio('angle', String(i), sel.at === String(i), busy, choose(String(i))),
      el('span', {}, el('strong', {}, c.title ?? config.angles?.[c.angle] ?? `Angle ${i + 1}`),
        // No checked line yet, the shop's own words, or a video without speech: the idea stands in for the quote.
        c.line ? el('q', { dir: 'auto' }, c.line) : el('span', { className: 'idea', dir: 'auto' }, c.idea),
        c.goal ? el('small', {}, `Goal: ${c.goal.split(':')[0]}`) : null,
        c.tone ? el('small', {}, TONE_WORDS[c.tone] ?? c.tone) : null,
        c.problems?.length ? el('small', c.line ? { className: 'bad' } : {}, c.line ? 'This opening will be written again' : 'The opening is written after you pick it') : null));
  };
  const group_ = (g) => {
    const value = `all-${g.seconds}`, total = config.packPrice?.[g.seconds] ?? config.prices.video[g.seconds] * 3;
    const cards = g.at.map(card);
    if (g.at.length >= 3) cards.push(el('label', { className: 'angle all' }, radio('angle', value, sel.at === value, busy, choose(value)),
      el('span', {}, el('strong', {}, `All three ${g.label} openings`),
        el('span', {}, `3 videos of ${g.seconds} s · ${config.demo === 'none' ? usd(total) : 'free in demo'}`), el('small', {}, 'Post all three and keep the one that sells.'))));
    return el('section', { className: 'length-group', ariaLabel: `${g.label} angles` },
      el('h3', {}, `${lengthTag(g.seconds)} · ${filmPrice(g.seconds)}`),
      el('p', { className: 'hint' }, `${g.purpose}.${hasDemo(g.seconds) ? ' Read the whole script and try a short demo before you pay for it.' : ''}`),
      el('div', { className: 'angles' }, ...cards));
  };
  sync();
  return [strip,
    el('fieldset', { className: 'angle-groups' }, el('legend', { className: 'vh' }, 'Angle and length'), ...groups.map(group_)),
    own ? el('p', { className: 'hint' }, 'Your own words are said, whichever angle you choose.') : null,
    el('div', { className: 'approve' }, el('span', { className: 'hint' }, 'Writing is free. You approve the price of the video next.'), button),
    removeRow()];
}
async function pickAngles() {
  if (acting) return;
  const sel = chosenAngle.get(job.id);
  const seconds = Number(sel.at.slice(4));
  const angles = sel.at.startsWith('all-') ? job.direct.concepts.flatMap((c, i) => ((c.seconds ?? job.seconds) === seconds ? [i] : [])).slice(0, 3) : [Number(sel.at)];
  solo = false; packNote = '';
  view = null;
  // A finished video stays finished while its new script is written, so the script screen is asked for.
  if (await act('pick', { angles })) go('video');
}

// ---------- the demo ----------
/** Pays for or settles the demo, which is a job of its own, then reads the whole job again. */
async function actDemo(id, action, body, near) {
  if (acting) return;
  acting = true;
  calm();
  try {
    await api(`/api/jobs/${id}/${action}`, body);
    drawn = '';
    await refresh();
    follow();
  }
  catch (err) { oops(why(err), near); }
  finally { acting = false; }
}
/** The demo of a Medium or Long video: what it says, its price, and the clip once it is made. */
function demoPanel() {
  const d = demoNow(), s = d?.script, v = d?.video;
  const box = el('section', { className: 'demo', ariaLabel: 'Demo' }, el('h3', {}, d && s.status === 'ready' ? `Try it first: a ${d.seconds} s demo` : 'Try it first'));
  if (!d || s.status !== 'ready') {
    box.append(el('p', { className: 'hint' }, s?.status === 'failed' ? `The demo was not written: ${s.error}` : 'This script has no demo. Write a new script to get one.'));
    return { box, button: null };
  }
  box.append(el('p', { className: 'hint' }, `A short piece of your ${lengthOf(job.seconds)?.label ?? ''} video, built on its proof shot and made as its own clip. It is filmed again for the whole video, so the two will not match frame for frame, and the demo is paid on top.`));
  if (s.say) box.append(el('p', {}, 'It says: ', el('q', { dir: 'auto' }, plainSaid(s.say))));
  if (s.violations.length) box.append(el('ul', { className: 'problems' }, ...s.violations.map((x) => el('li', {}, x))));
  if (v.status === 'done') {
    const src = `/media/${d.id}/${v.file}`, ext = v.file.split('.').pop();
    if (v.of && v.of !== job.script.prompt) box.append(el('p', { className: 'hint' }, 'This clip is from an earlier script.'));
    box.append(ext === 'svg' ? el('img', { className: 'phone', src, alt: 'Your demo' }) : el('video', { className: `phone ${shapeClass(job.aspect)}`, src, controls: true, preload: 'metadata', playsInline: true }),
      el('p', {}, el('a', { href: src, download: `${job.type}-demo.${ext}` }, 'Download the demo')));
  }
  if (filming(d)) box.append(el('p', { role: 'status' }, 'Filming the demo… this can take a few minutes. ', el('span', { className: 'clock' }, clock(since(`${d.id}/video`)))));
  if (v.status === 'failed') box.append(el('p', { className: 'alert' }, `The demo failed: ${v.error} ${chargeText(v.charge)}`));
  if (v.status === 'unknown') {
    box.append(el('div', { className: 'alert' }, el('p', {}, v.error), el('p', {}, chargeText(v.charge)),
      el('div', { className: 'actions' },
        v.pollingUrl ? el('button', { type: 'button', textContent: 'Check again (free)', onclick: () => actDemo(d.id, 'resolve', { action: 'resume' }) }) : null,
        el('button', { type: 'button', textContent: 'I checked, let me try again', onclick: () => actDemo(d.id, 'resolve', { action: 'acknowledge' }) }))));
    return { box, button: null };
  }
  if (filming(d)) return { box, button: null };
  const button = el('button', { type: 'button', className: v.status === 'done' ? '' : 'primary',
    textContent: `${v.status === 'done' ? 'Make another demo' : v.status === 'failed' ? 'Try the demo again' : 'Make the demo'} · ${s.price ? usd(s.price) : 'free in demo'}`,
    onclick: () => actDemo(d.id, 'video', { key: s.key }, button) });
  button.dataset.key = 'demo';
  button.disabled = s.violations.length > 0 || job.script.violations.length > 0 || s.of !== job.script.prompt;
  box.append(el('div', { className: 'actions' }, button));
  return { box, button };
}

// ---------- script and price ----------
function scriptScreen() {
  if (job.brief.status !== 'ready') {
    return job.brief.status === 'failed'
      ? [el('button', { type: 'button', textContent: 'Try again', onclick: () => act('script', {}) }), removeRow()]
      : [waitingScreen(job)];
  }
  const d = job.direct, s = job.script, v = job.video;
  const unknown = d?.photoUnusable && d.unresolved?.length ? el('details', { className: 'note' }, el('summary', {}, `Not said in your text (${d.unresolved.length})`), el('ul', {}, ...d.unresolved.map((x) => el('li', {}, x)))) : null;
  if (d?.photoUnusable) return [el('p', { className: 'alert' }, 'The photo does not show the product. Add a clear photo of it and make the script again. No image was paid for.'), unknown, removeRow()];
  const picked = el('p', { className: 'chips' }, job.direct?.title ? el('span', {}, job.direct.title) : null, el('span', {}, `${lengthTag(job.seconds)} · ${job.aspect ?? '9:16'} · ${config.resolution}`), el('span', {}, job.product.language));
  const inFlight = filming(job), done = v.status === 'done', failed = v.status === 'failed';
  const other = job.pro?.brief && !inFlight ? el('p', { className: 'back-angle' }, el('button', { type: 'button', textContent: 'Back to the brief', disabled: s.status === 'working', onclick: () => { if (keepEdits()) go('angles'); } }))
    : job.angles && !inFlight ? el('p', { className: 'back-angle' }, el('button', { type: 'button', textContent: 'Other angle', disabled: !open('angles') || s.status === 'working', onclick: () => { if (keepEdits()) go('angles'); } }),
    pack.length > 1 && solo ? el('button', { type: 'button', textContent: 'Back to the pack of three', onclick: () => { if (!keepEdits()) return; solo = false; go('video'); } }) : null) : null;
  const alerts = [], script = [];
  let approveBar = null;
  // A Pro job's facts are changed in its brief.
  const facts = job.pro ? null : understood();
  // A script that is in the textarea as it was written no longer needs the words kept aside.
  // After a try that failed they are still not in it.
  const kept = typed.get(job.id);
  if (s.status === 'ready' && kept?.sent) { if (s.error) kept.sent = false; else typed.delete(job.id); }

  if (s.status === 'failed') alerts.push(el('p', { className: 'alert' }, `The script failed: ${s.error}`), el('button', { type: 'button', onclick: () => act('script', {}), textContent: 'Write it again' }));
  if (s.status === 'ready' && s.error) alerts.push(el('p', { className: 'alert' }, `The new script failed, so the earlier one is kept: ${s.error}`));
  if (s.status === 'none' && !working(job)) alerts.push(el('p', { className: 'alert' }, sheetsOf(job).some((x) => x.shared) ? 'The script is waiting for the pictures of the first video. Redo them there.' : 'The script is waiting for a picture. Draw it again below.'));
  if (s.status === 'ready') {
    const area = el('textarea', { rows: 12, value: s.prompt, readOnly: inFlight, id: 'prompt', spellcheck: false, dir: 'auto' });
    // Until the demo is made, its button is the first one to press.
    const trial = hasDemo(job.seconds) && !inFlight && !done ? demoPanel() : null;
    const approve = el('button', { type: 'button', className: done || (trial?.button && demoNow().video.status !== 'done') ? '' : 'primary', disabled: inFlight || s.violations.length > 0 || v.status === 'unknown',
      textContent: `${done ? 'Make another take' : failed ? 'Try again' : 'Make the video'} · ${s.price ? usd(s.price) : 'free in demo'}`,
      onclick: async () => { if (await act('video', { key: job.script.key })) { view = null; drawn = ''; draw(); } } });
    approve.dataset.key = 'approve';
    const whyNot = () => (s.violations.length ? 'Fix the points above first.' : done || failed ? 'This is paid again.' : `${job.seconds} s · ${config.resolution} · ${job.aspect ?? '9:16'}`);
    const note = el('span', { className: 'hint' }, whyNot());
    const save = el('button', { type: 'button', hidden: true, textContent: 'Check and save my changes', onclick: () => act('script', { prompt: area.value }) });
    // The price on screen is for the script as it is saved: anything typed and not yet in it holds the button.
    const gate = () => {
      const changed = area.value !== s.prompt, newWords = typed.has(job.id);
      save.hidden = !changed;
      approve.disabled = inFlight || changed || newWords || s.violations.length > 0 || v.status === 'unknown';
      if (trial?.button) trial.button.disabled = changed || newWords || s.violations.length > 0 || demoNow()?.script.of !== s.prompt;
      note.textContent = changed ? 'Save your changes first.' : newWords ? 'Use your new words first.' : whyNot();
    };
    area.addEventListener('input', gate);
    if (s.violations.length) alerts.push(el('div', { className: 'alert' }, el('strong', {}, 'Fix these first:'), el('ul', {}, ...s.violations.map((x) => el('li', {}, x))),
      s.unchecked ? el('button', { type: 'button', textContent: 'Check it again', onclick: () => { if (keepEdits()) act('script', { prompt: s.prompt }); } }) : null));
    const line = spokenIn(s.prompt);
    const editor = line && !inFlight && currentType()?.spoken ? wordsEditor(line, gate) : null;
    script.push(line ? el('blockquote', { className: 'words' }, el('p', { dir: 'auto' }, line)) : null, editor, storyboard(s.prompt));
    if (!inFlight && facts) script.push(gapsNote(facts));
    if (!inFlight) approveBar = el('div', { className: done ? 'actions retake' : 'approve' }, note, approve);
    script.push(trial?.box ?? null, approveBar, el('details', { className: 'panel', open: s.violations.length > 0 }, el('summary', {}, 'Advanced: the full instructions'),
      el('label', { htmlFor: 'prompt', className: 'hint' }, 'You can edit it. Changes are checked again before you can pay.'), area,
      el('div', { className: 'actions' }, save, el('button', { type: 'button', className: 'link', disabled: inFlight, textContent: 'Write a new script', onclick: () => { if (keepEdits()) act('script', {}); } }))));
  }
  if (failed) alerts.push(el('div', { className: 'alert' }, el('p', {}, `The video failed: ${v.error}`), el('p', {}, chargeText(v.charge))));
  if (done && job.failure) alerts.push(failedTake());
  if (v.status === 'unknown') {
    alerts.push(el('div', { className: 'alert' }, el('p', {}, v.error), el('p', {}, chargeText(v.charge)),
      el('div', { className: 'actions' },
        v.pollingUrl ? el('button', { type: 'button', textContent: 'Check again (free)', onclick: () => act('resolve', { action: 'resume' }) }) : null,
        el('button', { type: 'button', textContent: 'I checked, let me try again', onclick: () => act('resolve', { action: 'acknowledge' }) }))));
  }
  if (s.status === 'failed' && !inFlight && facts) alerts.push(gapsNote(facts));
  if (s.status === 'ready' && !inFlight) script.splice(script.indexOf(approveBar), 0, ratingRow());
  alerts.push(earlierVideo());
  const panels = [facts, decisions(), pictures()];
  let out;
  if (inFlight) out = [waitingScreen(job), takes(), el('details', { className: 'panel' }, el('summary', {}, 'Script and pictures'), ...[picked, ...script, ...panels].filter(Boolean))];
  else if (working(job) && s.status !== 'ready') out = [other, ...alerts, waitingScreen(job), takes()];
  else out = [other, ...alerts, picked, ...script, ...panels, takes()];
  if (!inFlight && !working(job)) out.push(removeRow());
  return out;
}

// ---------- three openings ----------
let packNote = '';
function stateOf(j) {
  const v = j.video.status, s = j.script;
  if (v === 'submitting') return ['Sending', ''];
  if (v === 'rendering') return ['Filming', ''];
  if (v === 'done') return j.failure ? ['Ready. The new try failed.', 'bad'] : ['Ready', ''];
  if (v === 'unknown') return ['Needs a check. Open it.', 'bad'];
  if (v === 'failed') return ['The video failed. It can be made again.', 'bad'];
  if (s.status === 'failed') return ['Not written. Open it to try again.', 'bad'];
  if (s.status !== 'ready') return [working(j) ? 'Writing…' : 'Waiting for a picture', ''];
  return s.violations.length ? [`${s.violations.length} to fix. Open it.`, 'bad'] : ['Ready to film', ''];
}
const openAlone = (j) => { if (!keepEdits()) return; job = j; solo = true; drawn = ''; setHash(j.id); go('video'); refresh().then(follow).catch(() => {}); };
function packScreen() {
  const all = pack, busy = all.some(filming);
  const todo = all.filter((j) => j.script.status === 'ready' && ['idle', 'failed'].includes(j.video.status));
  const left = all.filter((j) => j.video.status !== 'done' && !filming(j));
  const cols = el('div', { className: 'pack' }, ...all.map((j, i) => {
    const s = j.script, [state, bad] = stateOf(j), line = spokenIn(s.prompt);
    const b = el('button', { type: 'button', textContent: 'Open alone', ariaLabel: `Open ${titleOf(j, i)} alone`, onclick: () => openAlone(j) });
    b.dataset.key = `open-${j.id}`;
    return el('section', { ariaLabel: titleOf(j, i) },
      el('h3', {}, titleOf(j, i)),
      line ? el('p', { className: 'line', dir: 'auto' }, line) : null,
      el('p', { className: `state ${bad}` }, state, filming(j) ? el('span', { className: 'clock' }, ` ${clock(since(`${j.id}/video`))}`) : null),
      j.video.status === 'failed' ? el('p', { className: 'hint' }, `${j.video.error} ${chargeText(j.video.charge)}`) : null,
      j.video.status === 'unknown' ? el('p', { className: 'hint' }, chargeText(j.video.charge)) : null,
      j.video.status === 'done' && j.failure ? el('p', { className: 'hint' }, `${j.failure.error} ${chargeText(j.failure.charge)}`) : null,
      s.status === 'ready' && s.violations.length ? el('ul', { className: 'problems' }, ...s.violations.map((x) => el('li', {}, x))) : null,
      s.status === 'ready' || s.status === 'failed' || j.video.status !== 'idle' ? b : null);
  }));
  const total = todo.reduce((t, j) => t + (j.script.price ?? 0), 0);
  const blocked = left.length !== todo.length || todo.some((j) => j.script.violations.length);
  const approve = el('button', { type: 'button', className: 'primary', disabled: busy || blocked || acting,
    textContent: `Make ${todo.length === 1 ? '1 video' : `${todo.length} videos`} · ${total ? usd(total) : 'free in demo'}`, onclick: () => approvePack(todo) });
  approve.dataset.key = 'approve';
  const one = todo[0]?.script.price;
  const each = todo.length === 1 ? `1 video of ${todo[0].seconds} s, ${one ? usd(one) : 'free in demo'}. It is paid when it is sent.`
    : `${todo.length} videos of ${todo[0]?.seconds} s, ${one ? `${usd(one)} each` : 'free in demo'}. Each is paid when it is sent.`;
  // Why the last try stopped, said above the button that was pressed.
  const refused = packNote ? el('p', { className: 'error oops', role: 'alert' }, packNote) : null;
  return [
    el('p', { className: 'back-angle' }, el('button', { type: 'button', textContent: 'Other angle', disabled: busy || !open('angles') || all.some((j) => j.script.status === 'working'), onclick: () => go('angles') })),
    cols,
    !busy && todo.length && hasDemo(todo[0].seconds) ? el('p', { className: 'hint' }, 'Open one alone to try its demo before you pay for all of them.') : null,
    !busy && open('finish') ? el('p', { className: 'back-angle' }, el('button', { type: 'button', textContent: 'Finish the ones that are ready', onclick: () => go('finish') })) : null,
    busy ? el('p', { className: 'hint' }, 'This can take a few minutes. You can leave this page open and come back.') : null,
    todo.length && !busy ? el('div', { className: 'approve' }, refused, el('span', { className: 'hint' }, blocked ? 'Every script must be ready and clean first.' : each), approve) : refused,
    ...(busy || all.some(working) ? [] : [removeRow()])];
}
/** One after another, each with its own approval. The first refusal stops the rest. */
async function approvePack(todo) {
  if (acting) return;
  acting = true;
  packNote = '';
  const sent = [];
  const first = job.id;
  for (const j of todo) {
    const title = titleOf(j, pack.findIndex((x) => x.id === j.id));
    try {
      const answer = await api(`/api/jobs/${j.id}/video`, { key: j.script.key });
      const i = pack.findIndex((x) => x.id === j.id);
      if (i >= 0) pack[i] = answer.job;
      if (job?.id === answer.job.id) job = answer.job;
      sent.push(title);
    } catch (err) {
      packNote = `${sent.length ? `Started: ${sent.join(', ')}. ` : 'Nothing was started. '}“${title}” was not started: ${why(err)}`;
      break;
    }
  }
  acting = false;
  if (mode !== 'job' || job?.id !== first) return;
  drawn = '';
  await refresh().catch(() => draw());
  follow();
}

// ---------- finish and post ----------
let finish = null; // the finishing screen of one take: { key, node, player, state, ... }
const CTAS = ['Order on WhatsApp', 'Link in bio', 'Cash on delivery'];
const CTAS_DARIJA = ['طلبي دابا فواتساب', 'الدفع عند الاستلام', 'الرابط فالبيو'];
const slug = (s) => String(s ?? '').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40) || 'video';
const saidOf = (j) => j.video.said ?? spokenIn(j.script.prompt);

/** What this video was finished with; else what the first of the pack got, with its own words; else the defaults. */
function finishOf(j) {
  const first = pack.length > 1 && !solo ? pack[0] : null;
  const from = j.finish ?? (first?.finish && first !== j ? { ...first.finish, text: undefined } : {});
  const price = from.price ?? j.product.price ?? '', cta = from.cta ?? '';
  return { captions: from.captions ?? true, look: from.look ?? 'bold', text: from.text ?? saidOf(j), price, cta, end: from.end ?? Boolean(price || cta) };
}
const saves = new Map(); // job id -> the settings waiting to be saved
async function flush(id) {
  const waiting_ = saves.get(id);
  if (!waiting_) return;
  clearTimeout(waiting_.timer);
  saves.delete(id);
  const tell = (text) => { if (finish?.id === id) finish.saved.textContent = text; };
  try {
    const { job: next } = await api(`/api/jobs/${id}/finish`, waiting_.settings);
    for (const j of [job, ...pack]) if (j?.id === id) j.finish = next?.finish ?? waiting_.settings;
    if (!saves.has(id)) tell('Your choices are saved.');
  } catch (err) { tell(''); if (mode === 'job') oops(`Your finishing choices were not saved: ${why(err)}`, $('.save .actions')); }
}
function keepFinish(j, settings) {
  j.finish = { ...settings };
  clearTimeout(saves.get(j.id)?.timer);
  saves.set(j.id, { settings: { ...settings }, timer: setTimeout(() => flush(j.id), 800) });
  if (finish?.id === j.id) finish.saved.textContent = 'Saving your choices…';
}
function leaveFinish() {
  if (!finish) return;
  for (const id of [...saves.keys()]) flush(id);
  finish.stop?.abort();
  finish.player?.destroy();
  finish = null;
}

function buildFinish(key) {
  const j = job, v = j.video, src = `/media/${j.id}/${v.file}`, ext = v.file.split('.').pop();
  const state = finishOf(j);
  let endChosen = j.finish?.end !== undefined;
  const me = { key, id: j.id, state, player: null, stop: null };
  let resting = true; // the preview waits on a frame that has a caption, so a change of look is seen; playing starts from the beginning
  const plain = el('a', { href: src, download: `${slug(j.product.name)}-plain.${ext}`, className: 'button' }, 'Without captions');
  const canvas = el('canvas', { className: shapeClass(j.aspect), role: 'img', ariaLabel: 'Preview of your video with its captions' });
  const play = el('button', { type: 'button', textContent: 'Play', disabled: true, onclick: () => {
    if (me.player.playing) return me.player.pause();
    if (resting) me.player.seek(0);
    resting = false;
    me.player.play();
  } });
  const range = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: 0, disabled: true, ariaLabel: 'Position in the video', oninput: () => { resting = false; me.player.pause(); me.player.seek(Number(range.value)); } });
  const time = el('span', { className: 'time' }, '0:00');
  const exportNote = el('p', { className: 'hint', role: 'status' });
  const save = el('button', { type: 'button', className: 'primary', textContent: 'Save the video', disabled: true, onclick: saveVideo });
  const cancel = el('button', { type: 'button', textContent: 'Cancel', hidden: true, onclick: () => me.stop?.abort() });

  const change = () => {
    if (!endChosen) { state.end = Boolean(state.price || state.cta); end.checked = state.end; }
    for (const b of ctas.children) b.setAttribute('aria-pressed', String(b.textContent === state.cta));
    me.player?.set({ ...state });
    keepFinish(j, state);
  };
  const tick = (label, checked, onchange) => {
    const input = el('input', { type: 'checkbox', checked, onchange: () => onchange(input.checked) });
    return [el('label', { className: 'check' }, input, label), input];
  };
  const [captions] = tick('Captions', state.captions, (on) => { state.captions = on; change(); });
  const [endRow, end] = tick('End card: two seconds with the price and your call to action', state.end, (on) => { endChosen = true; state.end = on; change(); });
  const looks = el('div', { className: 'seg', role: 'radiogroup', ariaLabel: 'Caption look' }, ...Object.entries({ bold: 'Bold', clean: 'Clean', box: 'Box' }).map(([id, label]) =>
    el('label', { className: 'pick' }, el('input', { type: 'radio', name: 'look', value: id, checked: state.look === id, onchange: () => { state.look = id; change(); } }), el('span', {}, label))));
  const text = el('textarea', { rows: 3, value: state.text, maxLength: 600, dir: 'auto', oninput: () => { state.text = text.value; change(); } });
  const priceField = el('input', { value: state.price, maxLength: 40, dir: 'auto', oninput: () => { state.price = priceField.value; change(); } });
  const darija = /darija|دارج/i.test(j.product.language ?? '');
  const ctaField = el('input', { value: state.cta, maxLength: 60, dir: 'auto', oninput: () => { state.cta = ctaField.value; change(); } });
  const ctas = el('div', { className: 'seg ctas', role: 'group', ariaLabel: 'Ready-made calls to action' }, ...(darija ? [...CTAS_DARIJA, ...CTAS] : CTAS).map((words_) =>
    el('button', { type: 'button', dir: 'auto', textContent: words_, ariaPressed: String(state.cta === words_), onclick: () => { state.cta = state.cta === words_ ? '' : words_; ctaField.value = state.cta; change(); } })));

  me.saved = el('p', { className: 'hint', role: 'status' });
  const settings = el('div', { className: 'finish-set' },
    captions,
    el('div', { className: 'set' }, el('span', {}, 'Look'), looks),
    el('label', { className: 'field' }, 'Caption text', el('small', {}, 'Drawn exactly as written here.'), text),
    el('label', { className: 'field' }, 'Price', priceField),
    el('label', { className: 'field' }, 'Call to action', ctaField), ctas,
    endRow, me.saved,
    el('div', { className: 'save' }, exportNote, el('div', { className: 'actions' }, save, cancel, plain)));
  const preview = el('div', { className: 'preview' }, canvas, el('div', { className: 'controls' }, play, range, time));

  const onchange = () => {
    const p = me.player;
    play.textContent = p.playing ? 'Pause' : 'Play';
    range.max = p.duration;
    range.value = p.time;
    time.textContent = `${clock(Math.floor(p.time))} / ${clock(Math.round(p.duration))}`;
  };
  import('./finish.js').then(async (lib) => {
    if (finish !== me) return;
    const still = !/\.(mp4|webm)$/.test(v.file);
    me.player = lib.createFinisher({ ...(still ? { still: src } : { src }), seconds: v.seconds ?? j.seconds, aspect: j.aspect ?? '9:16', canvas });
    me.player.onchange(onchange);
    me.player.set({ ...state });
    await me.player.ready;
    if (finish !== me) return;
    me.player.seek(1);
    play.disabled = range.disabled = false;
    onchange();
    const can = lib.canExport();
    save.disabled = !can.ok;
    if (!can.ok) exportNote.textContent = `This browser cannot save captions: ${can.reason} Save the plain file instead.`;
  }).catch((e) => { if (finish === me) exportNote.textContent = `The preview did not load: ${e.message} You can still save the plain file.`; });

  async function saveVideo() {
    if (me.stop) return;
    me.stop = new AbortController();
    save.disabled = true;
    cancel.hidden = false;
    settings.classList.add('saving');
    const progress = (part, paused) => { exportNote.textContent = paused ? 'Paused. Come back to this tab to carry on.' : `Adding your captions, ${Math.round(part * 100)}%. Keep this tab open.`; };
    progress(0);
    try {
      const { blob, ext: made } = await me.player.render({ signal: me.stop.signal, onprogress: (part, more) => progress(part, more?.paused) });
      const url = URL.createObjectURL(blob);
      const a = el('a', { href: url, download: `${slug(j.product.name)}-${slug(j.direct?.title ?? j.type)}.${made}` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      exportNote.textContent = `Saved as ${a.download}`;
    } catch (e) {
      exportNote.textContent = e.name === 'AbortError' ? 'Saving was cancelled.' : `The video was not saved: ${e.message}`;
    }
    me.stop = null;
    save.disabled = false;
    cancel.hidden = true;
    settings.classList.remove('saving');
  }

  me.head = el('div', { className: 'finish-head' });
  me.after = el('div', { className: 'finish-after' });
  me.alert = el('div', {});
  me.node = el('div', { className: 'finish' }, me.head, me.alert, el('div', { className: `take ${j.aspect === '16:9' ? 'wide' : ''}` }, preview, settings), me.after);
  return me;
}

/** The text posted with the video. */
function postBox() {
  const p = job.post;
  const write = el('button', { type: 'button', disabled: p?.status === 'working', textContent: p?.status === 'ready' ? 'Write it again' : p?.status === 'working' ? 'Writing…' : 'Write it',
    onclick: async () => { await flush(job.id); act('post', {}); } });
  write.dataset.key = 'post';
  const all = p?.status === 'ready' ? [p.caption, (p.hashtags ?? []).map((h) => `#${h.replace(/^#/, '')}`).join(' ')].filter(Boolean).join('\n\n') : '';
  const copy = el('button', { type: 'button', textContent: 'Copy', onclick: async () => {
    try { await navigator.clipboard.writeText(all); copy.textContent = 'Copied'; }
    catch { getSelection().selectAllChildren($('.post-text')); oops('Select the text and copy it.', copy); }
  } });
  copy.dataset.key = 'copy';
  return el('section', { className: 'post', ariaLabel: 'Text for the post' }, el('h3', {}, 'Text for the post'),
    p?.status === 'failed' ? el('p', { className: 'alert' }, `The text was not written: ${p.error}`) : null,
    all ? el('p', { className: 'post-text', dir: 'auto' }, all) : null,
    el('div', { className: 'actions' }, write, all ? copy : null));
}
const notes = new Map(); // job id -> the open "something is wrong" note
function afterRows() {
  const j = job, v = j.video, s = j.script;
  const checks = currentType()?.checks ?? [];
  const count = el('span', { className: 'hint' });
  const tally = () => { count.textContent = `${checks.filter((c) => ticked.has(`${j.id}/${v.file}/${c}`)).length} of ${checks.length} checked`; };
  tally();
  const check = (c) => {
    const id = `${j.id}/${v.file}/${c}`;
    const input = el('input', { type: 'checkbox', checked: ticked.has(id), onchange: () => { ticked[input.checked ? 'add' : 'delete'](id); keepTicks(); tally(); } });
    input.dataset.key = id;
    return el('label', { className: 'check' }, input, c);
  };
  const open_ = notes.has(j.id);
  const note = el('input', { maxLength: 500, value: notes.get(j.id) ?? '', dir: 'auto', placeholder: 'For example: the clasp looks wrong', oninput: () => notes.set(j.id, note.value) });
  note.dataset.key = 'note';
  const wrong = el('button', { type: 'button', textContent: 'Something is wrong', ariaExpanded: String(open_), onclick: () => {
    if (open_) notes.delete(j.id); else notes.set(j.id, j.feedback?.note ?? '');
    draw(true);
    $('.wrong-note input')?.focus();
  } });
  wrong.dataset.key = 'wrong';
  const more = el('button', { type: 'button', textContent: 'This one worked, make more like it', onclick: async () => {
    if (acting) return;
    acting = true;
    more.setAttribute('aria-disabled', 'true');
    try { await flush(j.id); show((await api(`/api/jobs/${j.id}/more`, {})).job); listVideos(); }
    catch (err) { oops(why(err), more); more.removeAttribute('aria-disabled'); }
    acting = false;
  } });
  more.dataset.key = 'more';
  const redo = el('button', { type: 'button', textContent: 'Rewrite with this note', title: 'Writes the script again. No picture or video is paid for.', onclick: async () => {
    const why_ = note.value.trim();
    if (!why_) return oops('Write what is wrong first.', note);
    if (!await act('feedback', { verdict: 'bad', note: why_ })) return;
    notes.delete(j.id);
    if (await act('script', { note: why_ })) { solo = pack.length > 1; go('video'); }
  } });
  redo.dataset.key = 'redo';
  const take = s.status === 'ready' && !s.violations.length ? el('button', { type: 'button', textContent: `Make another take · ${s.price ? usd(s.price) : 'free in demo'}`, onclick: async () => {
    if (await act('video', { key: job.script.key })) { view = null; draw(); }
  } }) : null;
  if (take) take.dataset.key = 'take';
  return [
    postBox(),
    el('section', { className: 'checklist', ariaLabel: 'Check before posting' }, el('h3', {}, 'Check before posting'), count, ...checks.map(check),
      el('p', { className: 'hint' }, 'Turn on the AI-generated label when you post it.')),
    el('div', { className: 'actions' }, more, wrong),
    open_ ? el('div', { className: 'wrong-note' }, el('label', { className: 'field' }, 'What is wrong?', note), redo) : null,
    el('div', { className: 'actions quiet' }, take),
    takes(), removeRow()];
}
function finishScreen() {
  // In a pack the finished videos are switched between; an unfinished one is seen on the Video step.
  const all = group();
  if (all.length > 1 && job.video.status !== 'done') job = all.find((j) => j.video.status === 'done') ?? job;
  const key = `${job.id}/${job.video.file}`;
  if (finish?.key !== key) { leaveFinish(); finish = buildFinish(key); }
  const inPack = all.length > 1;
  finish.head.hidden = !inPack;
  finish.head.replaceChildren(...(inPack ? [el('div', { className: 'thumbsw', role: 'group', ariaLabel: 'Which video' }, ...all.map((j, i) => {
    const b = el('button', { type: 'button', ariaPressed: String(j.id === job.id), disabled: j.video.status !== 'done', onclick: () => { job = j; setHash(j.id); drawn = ''; draw(); } },
      el('img', { src: `/media/${j.id}/${j.photos.product[0]}`, alt: '' }), el('span', {}, titleOf(j, i)));
    b.dataset.key = `video-${j.id}`;
    return b;
  })), el('button', { type: 'button', textContent: 'Use the same finish for all three', onclick: () => {
    const from = finish.state;
    for (const j of all) if (j.id !== job.id) { keepFinish(j, { ...from, text: j.finish?.text ?? saidOf(j) }); flush(j.id); }
    say('The same captions look, price and call to action are now on all three.');
  } })] : []));
  finish.alert.replaceChildren(...[failedTake()].filter(Boolean));
  finish.after.replaceChildren(...afterRows().filter(Boolean));
  return [finish.node];
}

// ---------- drawing ----------
// Checks ticked and panels opened survive a redraw.
// The ticks are also kept in this browser, so a reload does not lose them.
const TICKS = 'ugc-ticks';
const ticked = new Set((() => { try { return JSON.parse(localStorage.getItem(TICKS)) ?? []; } catch { return []; } })()), opened = new Map();
const keepTicks = () => { try { localStorage.setItem(TICKS, JSON.stringify([...ticked].slice(-300))); } catch { /* storage is off */ } };
const HEAD = { angles: 'Pick an angle', finish: 'Finish and post' };
// The post box is rebuilt on each redraw, so what happened to it is told in a line that stays on the page.
let postWriting = null;
function announcePost() {
  const line = $('#announce');
  if (job.post?.status === 'working') { postWriting = job.id; line.textContent = ''; }
  else if (postWriting === job.id) { postWriting = null; if (job.post?.status === 'ready') line.textContent = 'The text is written.'; }
}
// A focused control that is disabled for a moment (the post text is being written) gets the focus back later.
let wanted = null;
let rewording = null; // the job whose words are being replaced: the keyboard goes back to them afterwards
function draw(force = false) {
  if (mode !== 'job') return;
  const was = shownScreen, screen = screenNow();
  const moved = showScreen();
  $('#new').hidden = false;
  $('#result-head').textContent = (job.pro && screen === 'angles' ? 'The brief' : HEAD[screen]) ?? (job.product.name || job.product.description.slice(0, 60));
  announcePost();
  markList();
  say(statusLine());
  // Redraw only on real change, so typing in the script and playing the video are never interrupted.
  const stamp = JSON.stringify([screen, solo, job.id, packNote, group().map((j) => ({ ...j, finish: null })), demoNow()]);
  if (stamp === drawn && !force) return;
  drawn = stamp;
  const box = $('#result');
  for (const d of box.querySelectorAll('details')) opened.set(d.firstElementChild.textContent, d.open);
  const active = box.contains(document.activeElement) ? document.activeElement : null;
  const held = active ? { key: active.dataset.key, text: active.textContent, caret: active.selectionStart }
    : !moved && wanted?.id === job.id && document.activeElement === document.body ? wanted : null;
  wanted = null;
  if (screen !== 'finish') leaveFinish();
  const out = (screen === 'angles' ? anglesScreen() : screen === 'finish' ? finishScreen() : group().length > 1 ? packScreen() : scriptScreen()).filter(Boolean); // a bare null would print as "null"
  box.className = `on-${screen}`;
  // The finishing screen is kept as it is: moving it would stop the preview.
  if (!(out.length === 1 && box.firstChild === out[0] && box.childNodes.length === 1)) box.replaceChildren(...out);
  for (const d of box.querySelectorAll('details')) if (opened.has(d.firstElementChild.textContent) && !job.script.violations?.length) d.open = opened.get(d.firstElementChild.textContent);
  if (held && document.activeElement !== active) {
    const again = held.key ? box.querySelector(`[data-key="${CSS.escape(held.key)}"]`) : [...box.querySelectorAll('button, summary')].find((b) => b.textContent === held.text);
    again?.focus({ preventScroll: true });
    if (again?.disabled) wanted = { ...held, id: job.id };
    if (again && held.caret != null && again.type === 'text') again.setSelectionRange(held.caret, held.caret);
  }
  // Writing the script swaps the screen for a moment, which would leave the keyboard nowhere.
  if (rewording === job.id && !working(job) && $('#said')) { rewording = null; $('#said').focus({ preventScroll: true }); return; }
  // A screen that moved on by itself (the script is filmed, the video is ready) starts at its top.
  if (moved && was !== 'drop' && was !== 'confirm' && (document.activeElement === document.body || !document.activeElement)) arrive();
}

// Taken off the list, not erased: the files stay, so it can be put back.
async function remove() {
  if (!keepEdits()) return;
  const ids = group().map((j) => j.id);
  try { for (const id of ids) await api(`/api/jobs/${id}/hide`, { hidden: true }); }
  catch (err) { oops(why(err)); return; }
  clearTimeout(timer);
  leaveFinish();
  drawn = '';
  const undo = el('button', { type: 'button', textContent: 'Undo', onclick: async () => {
    try {
      let back;
      for (const id of ids) back = (await api(`/api/jobs/${id}/hide`, { hidden: false })).job;
      const main = ids.length > 1 ? (await api(`/api/jobs/${ids[0]}`)).job : back;
      show(main); listVideos();
    } catch (err) { oops(why(err), undo); }
  } });
  $('#result-head').textContent = 'Removed';
  $('#result').replaceChildren(el('div', { className: 'nothing' }, el('p', {}, 'Removed from your list. Nothing is deleted: its photos, videos and text stay saved.'), undo));
  job = null; pack = []; mode = 'job'; setHash('');
  for (const b of document.querySelectorAll('.steps button')) b.disabled = true;
  say('');
  undo.focus();
  listVideos();
}

const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });
function markList() {
  for (const b of $('#history ul').querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.id === job?.id));
}
async function listVideos() {
  let jobs;
  try { ({ jobs } = await api('/api/jobs')); }
  catch { $('#history ul').replaceChildren(el('li', { className: 'empty' }, 'Your videos could not be listed. Reload the page.')); return; }
  if (proMode) jobs = jobs.filter((j) => j.pro);
  if (!jobs.length) { $('#history ul').replaceChildren(el('li', { className: 'empty' }, 'Your videos will be listed here.')); return; }
  const focused = $('#history').contains(document.activeElement) ? document.activeElement.dataset.id : null;
  $('#history ul').replaceChildren(...jobs.map((j) => {
    const state = j.video.status === 'done' ? (j.failure ? 'Ready, new try failed' : 'Ready') : filming(j) ? 'Filming' : j.video.status === 'failed' ? 'Video failed' : j.video.status === 'unknown' ? 'Needs a check' : j.script.status === 'ready' ? 'Waiting for you' : j.angles && !j.picked && j.direct?.status === 'ready' ? 'Pick an angle' : j.pro && !j.pro.approved && j.direct?.status === 'review' ? 'Read the brief' : 'Draft';
    const b = el('button', { type: 'button', onclick: () => openJob(j) },
      j.photos.product.length ? el('img', { src: `/media/${j.id}/${j.photos.product[0]}`, alt: '' }) : el('span', {}),
      el('span', {}, el('strong', {}, j.product.name || j.product.description.slice(0, 40)), el('small', {}, `${state}${j.pack ? ` · ${j.direct?.title ?? config.angles?.[j.direct?.angle] ?? `${j.pack.at} of ${j.pack.of}`}` : ''} · ${day.format(new Date(j.createdAt))}`)));
    b.dataset.id = j.id;
    b.setAttribute('aria-current', String(j.id === job?.id));
    return el('li', {}, b);
  }));
  if (focused) $(`#history button[data-id="${focused}"]`)?.focus();
}
function openJob(j) {
  if (!keepEdits()) return;
  if (mode !== 'job') saveDraft(); // what was being added is kept for later
  show(j);
}

// ---------- start ----------
// No key gate when the server runs without one, so a missing session route is fine.
showAccount((await api('/api/session').catch(() => null))?.name ?? null);
try { config = await api('/api/config'); }
catch (err) {
  // Without the settings nothing can be drawn, so say so instead of showing a dead form.
  $('#banner').hidden = false;
  $('#banner').textContent = 'The studio did not answer. Check that it is running, then reload this page.';
  throw err;
}
showMoney(config.money);
$('#limits').textContent = [
  `Videos are ${config.lengths.map((l) => `${l.label} (${l.seconds} s)`).join(', ').replace(/, (?=[^,]+$)/, ' or ')}.`,
  `You can add up to ${MAX_IMAGES} pictures, a voice note of up to ${MAX_VOICE_SECONDS / 60 === 1 ? '1 minute' : `${MAX_VOICE_SECONDS} seconds`} and a video under 18 MB.`,
  config.codeVideos != null ? `Your code makes ${config.codeVideos} video${config.codeVideos === 1 ? '' : 's'}, with up to ${config.codeVideos * config.tries.draws} pictures and ${config.codeVideos * config.tries.writes} scripts.` : '',
  config.demo === 'none' ? `The studio stops spending at ${usd(config.money.cap)} in all.` : '',
].filter(Boolean).join(' ');
if (config.preset) $('.drop[data-group="character"]').hidden = true;
if (config.demo !== 'none') {
  $('#banner').hidden = false;
  $('#banner').textContent = config.demo === 'all'
    ? 'Demo mode: the agents and pictures are fake. Nothing is generated or billed.'
    : 'No OpenRouter key: pictures and video are placeholders. Add OPENROUTER_API_KEY to the .env file and restart.';
}
$('#types').replaceChildren(...[{ id: 'auto', label: 'Auto', bestFor: 'The agents decide from your text' }, ...config.types].map((t) => el('label', { className: 'type' },
  el('input', { type: 'radio', name: 'type', value: t.id, defaultChecked: t.id === 'auto', onchange: () => pickType(t.id) }),
  el('span', {}, el('strong', {}, t.label), el('small', {}, t.bestFor)))));
$('#shapes').replaceChildren(...config.aspects.map((a, i) => el('label', { className: 'shape' },
  el('input', { type: 'radio', name: 'aspect', value: a, defaultChecked: i === 0 }),
  el('span', {}, el('i', { className: shapeClass(a), ariaHidden: 'true' }), el('strong', {}, a), el('small', {}, SHAPES[a] ?? '')))));
$('#person-picks').replaceChildren(picks('sex'), picks('age'));
$('#place-picks').replaceChildren(picks('place'));
$('#more-picks').replaceChildren(...['skin', 'head', 'outfit', 'nails'].map(picks));
if (config.preset) $('#person-picks').hidden = true;
$('#modes').hidden = !config.pro;
$('#paces').replaceChildren(...config.paces.map((p, i) => el('label', { className: 'pick' },
  el('input', { type: 'radio', name: 'pace', value: p.id, defaultChecked: i === 0 }), el('span', {}, p.label))));
await loadKept();
price();
$('#new').hidden = true;
const asked = /^#([a-f0-9]{12})$/.exec(location.hash)?.[1];
let resumed = false;
if (asked) {
  try {
    const answer = await api(`/api/jobs/${asked}`);
    if (!answer.job.hidden) {
      show(answer.job, answer.pack ?? []);
      resumed = true;
    }
  } catch { setHash(''); }
}
if (!resumed && !restoreDraft()) { showScreen(); $('#new').hidden = !(words_.value || attached.length); }
await listVideos();
