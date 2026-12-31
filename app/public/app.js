// One page, no framework. The server holds the truth; this renders the current job.
const $ = (s, el = document) => el.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids.filter((k) => k !== null && k !== false && k !== undefined));
  return node;
};
const usd = (n) => `$${n.toFixed(2)}`;
const photos = { product: [], character: [], environment: [] };
const form = $('#brief');
let config, job = null, timer = null, typeId = 'auto', drawn = '';

async function api(url, body) {
  const res = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: 'The app did not answer.' }));
  if (res.status === 401) relock();
  if (!res.ok) throw Object.assign(new Error(json.error), { status: res.status });
  return json;
}
const say = (text, bad = false) => { const s = $('#status'); if (s.textContent !== text) s.textContent = text; s.classList.toggle('bad', bad); };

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
    if (name !== account) { showAccount(name); newVideo(true); history(); } else { say(statusLine()); follow(); }
  } catch (err) { error.textContent = err.status ? err.message : 'The studio did not answer.'; input.select(); }
});
function showAccount(name) {
  account = name;
  $('#account').hidden = !name;
  $('#name').textContent = name ?? '';
}
$('#signout').addEventListener('click', async () => {
  if (!keepEdits()) return;
  try { await api('/api/leave', {}); } finally { location.assign('/'); }
});

// ---------- attachments ----------
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1536 / Math.max(img.width, img.height));
  const c = el('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.9);
}
const dropError = (group, text) => { $(`.drop[data-group="${group}"] .error`).textContent = text; };
async function add(group, files) {
  const max = Number($(`.drop[data-group="${group}"]`).dataset.max);
  for (const file of files) {
    if (!file.type.startsWith('image/')) continue;
    if (photos[group].length >= max) { dropError(group, `At most ${max} photos there.`); break; }
    try { photos[group].push(await shrink(file)); dropError(group, ''); } catch { dropError(group, `Could not read ${file.name}. Use JPG, PNG or WebP.`); }
  }
  thumbs(group);
}
function thumbs(group) {
  const list = $(`.drop[data-group="${group}"] .thumbs`);
  list.replaceChildren(...photos[group].map((src, i) =>
    el('li', {}, el('img', { src, alt: `${group} photo ${i + 1}` }),
      el('button', { type: 'button', className: 'x', ariaLabel: `Remove ${group} photo ${i + 1}`, textContent: '×', onclick: () => { photos[group].splice(i, 1); dropError(group, ''); thumbs(group); } }))));
  if (config && group === 'environment') showPicks();
  price();
}
for (const drop of document.querySelectorAll('.drop')) {
  const group = drop.dataset.group;
  const input = $('input', drop);
  input.addEventListener('change', () => { add(group, [...input.files]); input.value = ''; });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); add(group, [...e.dataTransfer.files]); });
}
addEventListener('paste', (e) => { if (e.clipboardData.files.length) add('product', [...e.clipboardData.files]); });

// ---------- tabs ----------
function showTab(tab) {
  document.body.dataset.tab = tab;
  for (const [id, name] of [['tab-req', 'req'], ['tab-video', 'video']]) {
    if (name === tab) $(`#${id}`).setAttribute('aria-current', 'page'); else $(`#${id}`).removeAttribute('aria-current');
  }
}
$('#tab-req').addEventListener('click', () => showTab('req'));
$('#tab-video').addEventListener('click', () => showTab('video'));
const nothingYet = () => el('div', { className: 'nothing' }, el('p', {}, 'No video yet. Add your product first.'),
  el('button', { type: 'button', className: 'primary', textContent: 'Go to Requirements', onclick: () => showTab('req') }));

// ---------- length, shape ----------
const SHAPES = { '9:16': 'Reels, TikTok', '3:4': 'Feed', '1:1': 'Square', '16:9': 'Wide' };
const shapeClass = (a) => `ar-${(a ?? '9:16').replace(':', 'x')}`;
const lengthOf = (seconds) => config.lengths.find((l) => l.seconds === seconds);
const filmPrice = (seconds) => (config.demo === 'none' ? usd(config.prices.video[seconds]) : 'free in demo');

// ---------- sample product ----------
const SAMPLE = 'Silver necklace in two strands: one with amber-coloured stone chips, one chain with flat silver charms (a hand, a key and Amazigh signs). Toggle clasp at the front.';
$('#sample').addEventListener('click', async () => {
  if ((photos.product.length || description.value.trim()) && !confirm('Replace your product photos and description with the sample?')) return;
  try {
    const blob = await (await fetch('/img/sample.jpg')).blob();
    photos.product.length = 0;
    await add('product', [new File([blob], 'sample.jpg', { type: 'image/jpeg' })]);
    description.value = SAMPLE;
    description.dispatchEvent(new Event('input'));
  } catch { dropError('product', 'The sample did not load. Try again.'); }
});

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
  const drawn = who !== 'none' && !reuse && !config.preset;
  const show = { sex: drawn, age: drawn, skin: drawn, head: drawn && who === 'person', outfit: drawn && who === 'person' && typeId !== 'clothing_tryon', nails: drawn && who === 'hands', place: !photos.environment.length };
  for (const [key, on] of Object.entries(show)) $(`#set-${key}`).hidden = !on;
  $('#more-person').hidden = !drawn;
  $('#say-row').hidden = $('#say-count').hidden = !t?.spoken;
  countWords();
}
// Counted as core.wordCount does. No lookbehind: older iPhones cannot read it.
const words = (s) => s.replace(/(\p{L})[،,؛;؟?!…]+(?=\p{L})/gu, '$1 ').replace(/(\p{L}{2})\.+(?=\p{L}{2})/gu, '$1 ').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
function countWords() {
  const n = words($('#f-say').value), fit = config.lengths.find((l) => n <= l.most), max = config.lengths.at(-1).most;
  $('#say-count').textContent = !n ? `Up to ${max} words. They are said in the shortest video they fit; the other two are written from them.`
    : !fit ? `Too long: ${n} words, and ${max} is the most.`
      : `${n} words: said word for word in the ${fit.label.toLowerCase()} video (${fit.seconds} s). The other two are written from them.${n < fit.least ? ` Add ${fit.least - n} more to fill it.` : ''}`;
  $('#say-count').classList.toggle('bad', !fit);
}
$('#f-say').addEventListener('input', countWords);
$('#f-reuse').addEventListener('change', () => { showPicks(); price(); });
async function loadKept() {
  kept = await api('/api/people');
  showPicks();
}

// ---------- brief ----------
const currentType = () => config.types.find((t) => t.id === (job?.type ?? typeId));
function pickType(id) {
  typeId = id;
  const t = config.types.find((x) => x.id === id);
  $('#needs').textContent = t ? `Photos that help: ${t.needs.join('; ')}.` : '';
  showPicks();
  price();
}
function price() {
  if (!config) return;
  const noPerson = config.preset || $('#f-reuse').checked || config.types.find((x) => x.id === typeId)?.who === 'none';
  const sheets = config.demo === 'none' ? (noPerson ? 0 : config.prices.sheet[0]) + config.prices.sheet[photos.environment.length] : 0;
  $('#start').textContent = `Make my 3 scripts · ${sheets ? `about ${usd(sheets)}` : 'no image cost'}`;
}

const description = form.elements.description;
description.addEventListener('input', () => { description.removeAttribute('aria-invalid'); $('#err-description').textContent = ''; });
let sending = false;
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  $('#err-form').textContent = '';
  if (!description.value.trim()) {
    description.setAttribute('aria-invalid', 'true');
    $('#err-description').textContent = 'Paste the product description.';
    return description.focus();
  }
  if (!photos.product.length) {
    dropError('product', 'Add at least one photo of the product.');
    return $('#f-product').focus();
  }
  if (!keepEdits()) return;
  const f = new FormData(form);
  const get = (k) => f.get(k) ?? '';
  sending = true;
  $('#start').setAttribute('aria-disabled', 'true');
  try {
    say('Saving…');
    ({ job } = await api('/api/jobs', {
      type: typeId, aspect: get('aspect'), camera: get('camera'), description: get('description'), direction: get('direction'),
      product: { language: get('language') }, notes: { character: $('#more-person').hidden ? '' : get('character'), environment: get('environment') }, photos,
      presenter: Object.fromEntries(['sex', 'age', 'skin', 'head', 'outfit', 'nails'].filter((k) => !$(`#set-${k}`).hidden).map((k) => [k, chosen(k)])),
      place: $('#set-place').hidden ? '' : chosen('place'), reuse: $('#f-reuse').checked, say: $('#say-row').hidden ? '' : get('say'),
    }));
    draw();
    follow();
    showTab('video');
    $('#result-head').focus();
    scrollTo({ top: 0 });
  } catch (err) { $('#err-form').textContent = err.message; say(statusLine()); }
  sending = false;
  $('#start').removeAttribute('aria-disabled');
});

// ---------- phases ----------
function phase(j) {
  if (!j) return 'empty';
  if (j.brief.status === 'failed' || j.direct?.photoUnusable) return 'blocked';
  if (['submitting', 'rendering'].includes(j.video.status)) return 'rendering';
  if (j.video.status === 'done') return 'done';
  if (j.script.status === 'ready' || j.script.status === 'failed' || j.video.status !== 'idle') return 'review';
  return working(j) ? 'working' : 'review';
}
let shown = 'empty';
function layout() {
  const now = phase(job);
  $('#new').hidden = !job;
  $('#result-head').textContent = job ? job.product.name || job.product.description.slice(0, 60) : 'Your video';
  for (const b of $('#history ul').querySelectorAll('button')) b.setAttribute('aria-current', String(b.dataset.id === job?.id));
  $('#dot').hidden = !['working', 'rendering', 'done'].includes(now);
  $('#dot').classList.toggle('ready', now === 'done');
  if (now === shown) return;
  shown = now;
  document.body.dataset.phase = now;
}
// Edits to the script or the facts that were never saved are not thrown away without asking.
function keepEdits() {
  const area = $('#prompt');
  const changed = (area && job?.script.prompt && area.value !== job.script.prompt) || [...document.querySelectorAll('.facts input')].some((i) => i.value !== i.defaultValue);
  return !changed || confirm('Your unsaved changes will be lost. Carry on?');
}
function newVideo(force) {
  if (force !== true && !keepEdits()) return;
  clearTimeout(timer);
  job = null; drawn = '';
  $('#result').replaceChildren(nothingYet());
  layout();
  say(statusLine());
  showTab('req');
  description.focus();
}
$('#new').addEventListener('click', newVideo);

// ---------- follow a job ----------
/** The scripts of a job, shortest first: the chosen one is on the job itself, the others wait in job.cuts. */
const cutsOf = (j) => (j.cuts ?? []).map((c) => (c.seconds === j.seconds ? { seconds: c.seconds, script: j.script } : c));
const cutsBusy = (j) => cutsOf(j).some((c) => c.seconds !== j.seconds && c.script.status === 'working');
const working = (j) => j && (cutsBusy(j) || ['none', 'working'].includes(j.brief.status) || ['none', 'working'].includes(j.direct?.status) || Object.values(j.sheets).some((s) => s.status === 'working') || j.script.status === 'working' || (j.script.status === 'none' && j.brief.status === 'ready' && Object.values(j.sheets).every((s) => s.status === 'ready')) || ['submitting', 'rendering'].includes(j.video.status));
let acting = false;
async function act(action, body) {
  if (acting) return; // one request at a time: a second click does nothing
  acting = true;
  $('#result').setAttribute('aria-busy', 'true');
  try { ({ job } = await api(`/api/jobs/${job.id}/${action}`, body)); draw(); follow(); }
  catch (err) { say(err.message, true); }
  finally { acting = false; $('#result').removeAttribute('aria-busy'); }
}
function follow() {
  clearTimeout(timer);
  if (!working(job)) { history(); return; }
  const id = job.id;
  timer = setTimeout(async () => {
    try {
      const next = (await api(`/api/jobs/${id}`)).job;
      if (job?.id !== id) return; // another video was opened meanwhile
      job = next; draw();
    } catch (err) { if (err.status === 401) return; say(err.message, true); }
    follow();
  }, 1000);
}

function statusLine() {
  if (!job) return '';
  if (job.brief.status === 'failed') return `Could not read the description: ${job.brief.error}`;
  if (job.brief.status !== 'ready') return 'Reading your description…';
  if (['submitting', 'rendering'].includes(job.video.status)) return 'Making your video. This can take a few minutes; you can leave this open.';
  if (job.video.status === 'done') return 'Your video is ready. Check it before you post it.';
  if (job.direct?.photoUnusable) return 'This photo cannot be used.';
  if (job.direct?.status === 'working') return 'Planning the video…';
  if (job.script.status === 'working') return 'Writing and checking the script…';
  if (Object.values(job.sheets).some((s) => s.status === 'working')) return 'Drawing the pictures…';
  if (job.script.status === 'ready') return !job.cuts ? 'Read the script, then approve the video.' : cutsBusy(job) ? 'This script is ready. The other lengths are still being written…' : 'Three scripts for the same product. Choose a length, read it, then approve the video.';
  return 'A picture needs your attention.';
}

function sheetCard(kind, s) {
  const title = kind === 'environment' ? 'The place' : 'The presenter';
  const busy = s.status === 'working';
  // A new place picture is paid, so the button says what it costs.
  const cost = config.demo === 'none' ? ` · ${usd(config.prices.sheet[kind === 'environment' ? job.photos.environment.length : 0])}` : '';
  return el('figure', { className: `sheet ${s.status}` },
    s.file ? el('img', { src: `/media/${job.id}/${s.file}`, alt: title }) : el('div', { className: 'skeleton' }, busy ? 'Drawing…' : s.error ?? 'Not made yet'),
    el('figcaption', {}, el('span', {}, title),
      s.preset || s.status !== 'ready' || kind !== 'character' ? null : el('button', { type: 'button', disabled: Boolean(s.saved), textContent: s.saved ? 'Saved for your next videos' : 'Use this person again', onclick: () => { if (keepEdits()) act('keep', {}).then(loadKept); } }),
      s.preset ? null : waits(el('button', { type: 'button', disabled: busy, textContent: `${s.file ? 'Redraw' : 'Try'} the ${kind === 'environment' ? 'place' : 'presenter'}${s.file ? '' : ' again'}${cost}`, onclick: () => { if (keepEdits()) act('sheet', { kind }); } }))),
    s.setting && !busy && job.direct?.setting && s.setting !== job.direct.setting ? el('p', { className: 'hint' }, 'The place picture was made for another idea.') : null,
    s.file && s.error ? el('p', { className: 'hint' }, `No new picture was made, so this one is kept: ${s.error}`) : null,
    s.preset ? null : el('p', { className: 'hint' }, job.cuts ? 'The scripts are written again for the new picture.' : 'The script is written again for the new picture.'));
}

/** What each @Image number stands for, in the order the files are sent: product photos, presenter, place. */
function plainNames(text) {
  const names = [...job.photos.product.map(() => 'your product'), ...(job.sheets.character?.file ? ['the presenter'] : []), ...(job.sheets.environment?.file ? ['the place'] : [])];
  return text.replace(/(?:the product in )?@Image(\d+)/gi, (all, n) => names[n - 1] ?? all).replace(/your product(?:(?:,| and) your product)+/g, 'your product').replace(/^./, (c) => c.toUpperCase());
}
const SAYS = / Says: "([^"]*)"/;
const spokenIn = (prompt) => /exactly these words and nothing else: "([^"]+)"/.exec(prompt ?? '')?.[1]
  ?? String(prompt ?? '').split('\n').flatMap((l) => (/^[\d.]+s to /.test(l) ? SAYS.exec(l)?.[1] ?? [] : [])).join(' ');
// Said to the video model in every shot; it tells the shop nothing.
const REPEATED = / ?(The product keeps its exact shape, size and front|The talking never stops while|The voice carries on over it)[^.]*\./g;
/** The video shot by shot, read from the script itself: what is seen, the words that fall there and the sound. */
function shotsOf(prompt) {
  const beats = [...prompt.matchAll(/^(\d+(?:\.\d+)?)s to (\d+(?:\.\d+)?)s:\s*(.+)$/gm)], line = spokenIn(prompt).split(/\s+/).filter(Boolean);
  if (!beats.length) return [];
  const sounds = /^SFX: (.*)$/m.exec(prompt)?.[1] ?? '', from = config.silence, talk = Number(beats.at(-1)[2]) - 2 * from;
  const wordAt = (s) => Math.round(Math.min(1, Math.max(0, (s - from) / talk)) * line.length);
  return beats.map(([, a, b, what], i) => ({
    from: Number(a), to: Number(b),
    seen: plainNames(what.replace(SAYS, '').replace(/^SHOT \d+\. /, '').replace(/^(The same view as shot 1\.) [^.]*\./, '$1').replace(REPEATED, '')).replace(/([.!?] )(\p{Ll})/gu, (_, a, b) => a + b.toUpperCase()),
    said: SAYS.exec(what)?.[1] ?? (/ Says: "/.test(prompt) ? '' : line.slice(wordAt(Number(a)), wordAt(Number(b))).join(' ')),
    sound: new RegExp(`Shot ${i + 1}: ([^.]*)`).exec(sounds)?.[1] ?? '',
  }));
}
function storyboard(prompt) {
  const shots = shotsOf(prompt);
  if (!shots.length) return null;
  const l = job.cuts && lengthOf(job.seconds);
  return el('section', { className: 'beats', ariaLabel: 'What the video shows' }, el('h3', {}, `${l ? `${l.label} video` : 'Your video'}, shot by shot`),
    el('p', { className: 'hint' }, `${shots.length === 1 ? 'One shot with no cut' : `${shots.length} shots joined by cuts`}, ${job.seconds} seconds in all. A cut may fall a word earlier or later than shown.`),
    el('ol', {}, ...shots.map((s, i) => el('li', {},
      el('p', { className: 'when' }, el('strong', {}, `Shot ${i + 1}`), el('span', {}, `${s.from}–${s.to} s`)),
      el('dl', {}, el('div', {}, el('dt', {}, 'Seen'), el('dd', { dir: 'auto' }, s.seen)),
        s.said ? el('div', {}, el('dt', {}, 'Said'), el('dd', { className: 'said', dir: 'auto' }, s.said)) : null,
        s.sound ? el('div', {}, el('dt', {}, 'Sound'), el('dd', { dir: 'auto' }, s.sound)) : null)))));
}

// The three scripts side by side. It is redrawn alone while the others are written, so the script in hand can be read and edited.
const picker = el('section', { className: 'cuts', ariaLabel: 'Choose a length' });
let pickerDrawn = '';
function drawPicker() {
  const off = ['submitting', 'rendering'].includes(job.video.status) || job.script.status === 'working', cuts = cutsOf(job);
  picker.hidden = !cuts.some((c) => c.script.status === 'ready');
  const now = JSON.stringify([job.id, job.seconds, off, cuts.map(({ script: s }) => [s.status, s.prompt, s.violations?.length, s.error])]);
  if (now === pickerDrawn) return;
  pickerDrawn = now;
  const focused = picker.contains(document.activeElement) ? document.activeElement.dataset.seconds : null;
  picker.replaceChildren(...cuts.map(({ seconds, script: s }) => {
    const l = lengthOf(seconds), line = spokenIn(s.prompt), mine = seconds === job.seconds;
    const state = s.status === 'working' ? 'Writing…' : s.status === 'failed' ? 'Not written. Choose it to try again.' : s.status !== 'ready' ? 'Choose it to have it written.' : s.violations.length ? `${s.violations.length} to fix before filming` : '';
    const b = el('button', { type: 'button', className: `cut ${s.status}`, disabled: off || (s.status === 'working' && !mine), ariaPressed: String(mine), ariaLabel: `${l.label}, ${seconds} seconds, ${filmPrice(seconds)}`,
      onclick: async () => { if (mine || !keepEdits()) return; await act('cut', { seconds }); } },
      el('span', { className: 'cut-head' }, el('strong', {}, l.label), el('span', {}, `${seconds} s · ${filmPrice(seconds)}`)),
      el('span', { className: 'cut-brief' }, l.brief),
      s.status === 'ready' && line ? el('q', { dir: 'auto' }, line) : null,
      s.status === 'ready' ? el('span', { className: 'cut-foot' }, [`${shotsOf(s.prompt).length} shots`, line ? `${words(line)} words` : ''].filter(Boolean).join(' · ')) : null,
      state ? el('span', { className: `cut-state ${s.violations?.length || s.status === 'failed' ? 'bad' : ''}` }, state) : null);
    b.dataset.seconds = seconds;
    return b;
  }));
  if (focused) picker.querySelector(`[data-seconds="${focused}"]`)?.focus();
}
/** Changes to all three scripts wait until the last one is written. */
const waits = (button) => { if (!button.disabled) button.dataset.waits = ''; return button; };
function holdButtons() { for (const b of $('#result').querySelectorAll('[data-waits]')) b.disabled = cutsBusy(job); }

// The waiting screen. One node is kept while the job waits, so its animation never restarts.
let waiting = null;
const started = new Map();
function waitSteps(j) {
  if (['submitting', 'rendering'].includes(j.video.status)) return ['video', ['Sending your script', 'Filming your video', 'Ready to check'], j.video.status === 'submitting' ? 0 : 1];
  const drawing = Object.values(j.sheets).some((s) => s.status === 'working');
  const at = j.brief.status !== 'ready' ? 0 : j.script.status === 'working' ? 3 : drawing ? 2 : 1;
  return ['script', ['Reading your description', 'Planning the video', 'Drawing the pictures', `Writing and checking ${j.cuts ? 'three scripts' : 'the script'}`], at];
}
function waitingScreen(j) {
  const [kind, steps, at] = waitSteps(j);
  const key = `${j.id}/${kind}`;
  if (waiting?.dataset.key !== key) {
    if (!started.has(key)) started.set(key, Date.now());
    // The product on a phone screen of the shape that was chosen.
    const art = el('div', { className: `finder ${shapeClass(j.aspect)}`, ariaHidden: 'true' }, el('img', { src: `/media/${j.id}/${j.photos.product[0]}`, alt: '' }),
      el('span', { className: 'rec' }, kind === 'video' ? 'Filming' : 'Writing'));
    waiting = el('div', { className: `wait ${kind}` }, art,
      el('p', { className: 'now-step' }), el('ol', { className: 'progress' }, ...steps.map((s) => el('li', {}, el('span', {}, s)))),
      el('p', { className: 'clock' }), el('p', { className: 'hint' }, kind === 'video' ? 'This can take a few minutes. You can leave this page open and come back.' : 'Usually a minute or two. Nothing is filmed until you approve the price.'));
    waiting.dataset.key = key;
  }
  [...$('.progress', waiting).children].forEach((li, i) => { li.className = i < at ? 'done' : i === at ? 'now' : ''; });
  $('.now-step', waiting).textContent = steps[at];
  return waiting;
}
setInterval(() => {
  if (!waiting?.isConnected) return;
  const s = Math.floor((Date.now() - started.get(waiting.dataset.key)) / 1000);
  $('.clock', waiting).textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}, 500);

// What was chosen for this video, by the shop or for it.
function decisions() {
  const by = (name) => (name === 'you' ? 'Chosen by you' : 'Chosen for you');
  const d = job.direct, s = job.script;
  const busy = job.video.status === 'submitting' || job.video.status === 'rendering' || s.status === 'working';
  const row = (what, value, note, extra) => el('li', {}, el('span', {}, what), el('strong', { dir: 'auto' }, value), note ? el('em', {}, note) : null, extra ?? null);
  const use = (action, index) => (action === 'line' ? (b) => b : waits)(el('button', { type: 'button', className: 'another', disabled: busy, textContent: 'Use this', title: 'Writes the script again. No picture or video is paid for.', onclick: () => { if (keepEdits()) act(action, { index }); } }));
  const rows = [row('Kind of video', currentType().label, by(job.brief.pickedBy ?? 'you'))];
  if (d?.status === 'ready') {
    if (d.idea) rows.push(row('Idea', d.idea, by(d.ideaBy)));
    if (s.status === 'ready') (d.concepts ?? []).forEach((c, i) => { if (c.idea !== d.idea) rows.push(row('Other idea', c.idea, null, use('idea', i))); });
    if (s.status === 'ready' && job.filming) rows.push(row('Camera', job.filming === 'tripod' ? 'On a tripod' : 'Handheld', by(['tripod', 'handheld'].includes(job.camera) ? 'you' : null)));
    rows.push(row('What happens', config.styles[d.pattern] ?? 'The usual steps for this kind', d.pattern ? by(d.patternBy) : null,
      waits(el('button', { type: 'button', className: 'another', disabled: busy, textContent: 'Try another', title: `Writes ${job.cuts ? 'all three scripts' : 'the script'} again. No picture or video is paid for.`, onclick: () => { if (keepEdits()) act('style', {}); } }))));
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
  return el('section', { className: 'decisions', ariaLabel: 'Decisions' }, el('h3', {}, 'Decisions'), el('ul', {}, ...rows));
}

// What was read from the shop's text. A wrong price or fact is corrected here, before anything is paid.
function understood() {
  const d = job.direct, s = job.script, p = job.product;
  const busy = ['submitting', 'rendering'].includes(job.video.status) || !['ready', 'failed'].includes(s.status);
  const gaps = d?.unresolved ?? [];
  const field = (key, label, max, hint) => el('label', { className: 'field' }, label, hint ? el('small', {}, hint) : null, el('input', { name: key, defaultValue: p[key] ?? '', maxLength: max, disabled: busy, dir: 'auto' }));
  const error = el('p', { className: 'error', role: 'alert' });
  const box = el('details', { className: 'facts', open: s.status === 'failed' || s.violations?.length > 0 }, el('summary', {}, gaps.length ? `What we understood · ${gaps.length} to check` : 'What we understood'),
    gaps.length ? el('ul', {}, ...gaps.map((x) => el('li', {}, x))) : null,
    field('name', 'Product', 160), field('fact', 'Main fact', 300),
    el('div', { className: 'row' }, field('size', 'Size', 300), field('price', 'Price', 80, 'Said only if you give one.')),
    field('language', 'Spoken language', 60), error,
    waits(el('button', { type: 'button', disabled: busy, textContent: 'Save and rewrite', onclick: () => {
      const facts = Object.fromEntries([...box.querySelectorAll('input')].map((i) => [i.name, i.value.trim()]));
      error.textContent = !facts.name ? 'Give the product a name.' : !facts.language ? 'Say which language is spoken.' : '';
      const area = $('#prompt');
      if (error.textContent || (area && area.value !== s.prompt && !confirm('Your unsaved changes to the script will be lost. Carry on?'))) return;
      act('facts', facts);
    } })), el('p', { className: 'hint' }, `Writes ${job.cuts ? 'all three scripts' : 'the script'} again. No picture or video is paid for.`));
  return box;
}

// Checks ticked and panels opened survive a redraw.
const ticked = new Set(), opened = new Map();
function remember() {
  for (const d of $('#result').querySelectorAll('details')) opened.set(d.firstElementChild.textContent, d.open);
}

function draw() {
  layout();
  say(statusLine());
  // Redraw only on real change, so typing in the script and playing the video are never interrupted.
  // The other lengths have their own place on the page.
  if (job.brief.status === 'ready') drawPicker();
  const stamp = JSON.stringify({ ...job, cuts: null });
  if (stamp === drawn) { holdButtons(); return; }
  drawn = stamp;
  remember();
  const focused = $('#result').contains(document.activeElement) ? document.activeElement.textContent : null;
  const video = $('#result video');
  if (job.brief.status !== 'ready') {
    $('#result').replaceChildren(job.brief.status === 'failed'
      ? el('button', { type: 'button', textContent: 'Try again', onclick: () => act('script', {}) })
      : waitingScreen(job));
    return;
  }
  const picked = el('p', { className: 'chips' }, el('span', {}, `${job.seconds} s · ${job.aspect ?? '9:16'} · ${config.resolution}`), el('span', {}, job.product.language));
  const d = job.direct;
  const unknown = d?.photoUnusable && d.unresolved.length ? el('details', { className: 'note' }, el('summary', {}, `Not said in your text (${d.unresolved.length})`), el('ul', {}, ...d.unresolved.map((x) => el('li', {}, x)))) : null;
  if (d?.photoUnusable) {
    $('#result').replaceChildren(el('p', { className: 'alert' }, 'The photo does not show the product. Add a clear photo of it and make the script again. No image was paid for.'), ...(unknown ? [unknown] : []));
    return;
  }
  const pictures = el('div', { className: 'sheets' }, ...Object.entries(job.sheets).map(([k, s]) => sheetCard(k, s)));
  const s = job.script, v = job.video;
  const inFlight = ['submitting', 'rendering'].includes(v.status);
  const again = v.status === 'done' || v.status === 'failed';
  const alerts = [], script = [];
  let approveBar = null;

  if (s.status === 'failed') alerts.push(el('p', { className: 'alert' }, `The script failed: ${s.error}`), el('button', { type: 'button', onclick: () => act('script', {}), textContent: 'Write it again' }));
  if (s.status === 'ready' && s.error) alerts.push(el('p', { className: 'alert' }, `The new script failed, so the earlier one is kept: ${s.error}`));
  if (s.status === 'ready') {
    const area = el('textarea', { rows: 12, value: s.prompt, readOnly: inFlight, id: 'prompt', spellcheck: false, dir: 'auto' });
    const approve = el('button', { type: 'button', className: again ? '' : 'primary', disabled: inFlight || s.violations.length > 0 || v.status === 'unknown',
      textContent: `${again ? 'Make another take' : 'Make the video'} · ${s.price ? usd(s.price) : 'free in demo'}`,
      onclick: () => act('video', { key: s.key }) });
    const why = el('span', { className: 'hint' }, s.violations.length ? 'Fix the points above first.' : again ? 'This is paid again.' : `${job.seconds} s · ${config.resolution} · ${job.aspect ?? '9:16'}`);
    const save = el('button', { type: 'button', hidden: true, textContent: 'Check and save my changes', onclick: () => act('script', { prompt: area.value }) });
    area.addEventListener('input', () => {
      const changed = area.value !== s.prompt;
      save.hidden = !changed;
      approve.disabled = inFlight || changed || s.violations.length > 0 || v.status === 'unknown';
      why.textContent = changed ? 'Save your changes first.' : s.violations.length ? 'Fix the points above first.' : `${job.seconds} s · ${config.resolution} · ${job.aspect ?? '9:16'}`;
    });
    if (s.violations.length) alerts.push(el('div', { className: 'alert' }, el('strong', {}, 'Fix these first:'), el('ul', {}, ...s.violations.map((x) => el('li', {}, x))),
      s.unchecked ? el('button', { type: 'button', textContent: 'Check it again', onclick: () => { if (keepEdits()) act('script', { prompt: s.prompt }); } }) : null));
    script.push(storyboard(s.prompt), el('details', { open: s.violations.length > 0 }, el('summary', {}, 'Edit the script'),
      el('label', { htmlFor: 'prompt', className: 'hint' }, 'You can edit it. Changes are checked again before you can pay.'), area,
      el('div', { className: 'actions' }, save, el('button', { type: 'button', className: 'link', disabled: inFlight, textContent: 'Write a new script', onclick: () => { if (keepEdits()) act('script', {}); } }))));
    approveBar = el('div', { className: again ? 'actions retake' : 'approve' }, why, approve);
  }
  if (v.status === 'failed') alerts.push(el('p', { className: 'alert' }, `The video failed: ${v.error}`));
  if (v.status === 'unknown') {
    alerts.push(el('div', { className: 'alert' }, el('p', {}, v.error),
      el('div', { className: 'actions' },
        v.pollingUrl ? el('button', { type: 'button', textContent: 'Check again (free)', onclick: () => act('resolve', { action: 'resume' }) }) : null,
        el('button', { type: 'button', textContent: 'I checked, let me try again', onclick: () => act('resolve', { action: 'acknowledge' }) }))));
  }

  // Every take was paid for, so the older ones stay within reach.
  const old = job.takes ?? [];
  const takes = old.length ? el('details', { className: 'note' }, el('summary', {}, `Earlier takes (${old.length})`),
    el('ul', {}, ...old.map((t, i) => el('li', {}, el('a', { href: `/media/${job.id}/${t.file}`, download: `${job.type}-take-${i + 1}.${t.file.split('.').pop()}` }, `Download take ${i + 1}`), ` · ${t.seconds} s`)))) : null;
  // The script comes first: it is what gets approved. What led to it is under it.
  const pick = job.cuts ? picker : null;
  const work = [picked, ...script, decisions(), understood(), pictures];
  let out;
  if (inFlight) {
    out = [waitingScreen(job), takes, el('details', {}, el('summary', {}, 'Script and pictures'), ...[pick, ...work].filter(Boolean))];
  } else if (working(job) && s.status !== 'ready') {
    out = [...alerts, pick, decisions(), waitingScreen(job), takes];
  } else if (v.status === 'done') {
    const src = `/media/${job.id}/${v.file}`;
    const media = !v.file.endsWith('.mp4') ? el('img', { src, alt: 'Demo placeholder, no video was generated', className: `phone ${shapeClass(job.aspect)}` })
      : video?.getAttribute('src') === src ? video : el('video', { src, controls: true, playsInline: true, className: `phone ${shapeClass(job.aspect)}` });
    const note = el('input', { placeholder: 'What is wrong? (optional)', maxLength: 500, value: job.feedback?.note ?? '', ariaLabel: 'What is wrong with this take', dir: 'auto' });
    const rate = (verdict) => el('button', { type: 'button', ariaPressed: String(job.feedback?.verdict === verdict), textContent: verdict === 'good' ? 'Good to post' : 'Not right', onclick: () => act('feedback', { verdict, note: note.value }) });
    const rejected = job.feedback?.verdict === 'bad';
    const redo = el('button', { type: 'button', className: rejected ? 'primary' : '', textContent: 'Rewrite with this note', title: 'Writes the script again. No picture or video is paid for.', onclick: async () => {
      const words = note.value.trim();
      if (!words) { note.focus(); say('Write what is wrong first.', true); return; }
      if (!keepEdits()) return;
      await act('feedback', { verdict: 'bad', note: words });
      if (job.feedback?.note === words) await act('script', { note: words });
    } });
    const checks = currentType().checks;
    const done = el('span', { className: 'hint' });
    const count = () => { done.textContent = `${checks.filter((c) => ticked.has(`${job.id}/${v.file}/${c}`)).length} of ${checks.length} checked`; };
    count();
    const check = (c) => {
      const id = `${job.id}/${v.file}/${c}`;
      return el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: ticked.has(id), onchange: (e) => { ticked[e.target.checked ? 'add' : 'delete'](id); count(); } }), ` ${c}`);
    };
    out = [el('div', { className: `take ${job.aspect === '16:9' ? 'wide' : ''}` }, media,
      el('div', {}, el('div', { className: 'checklist' }, el('h3', {}, 'Check before posting'), done, ...checks.map(check),
        el('p', { className: 'hint' }, 'Turn on the AI-generated label when you post it.')),
      note, el('div', { className: 'actions' }, rate('good'), rate('bad'), redo, el('a', { href: src, download: `${job.type}.${v.file.split('.').pop()}`, className: rejected ? 'button' : 'button primary' }, 'Download')))),
      pick && el('h3', { className: 'cuts-title' }, 'Film another length'), pick, ...alerts, takes, el('details', {}, el('summary', {}, 'Script and pictures'), ...work.filter(Boolean)), approveBar];
  } else {
    out = [pick, ...alerts, takes, ...work, approveBar];
  }
  if (!inFlight && !working(job)) {
    out.push(el('p', { className: 'remove' }, el('button', { type: 'button', className: 'link', textContent: 'Remove from my list', onclick: remove })));
  }
  $('#result').replaceChildren(...out.filter(Boolean)); // a bare null would print as "null"
  for (const d of $('#result').querySelectorAll('details')) if (opened.has(d.firstElementChild.textContent) && !s.violations?.length) d.open = opened.get(d.firstElementChild.textContent);
  holdButtons();
  if (focused) [...$('#result').querySelectorAll('button, summary')].find((b) => b.textContent === focused)?.focus();
}

// Taken off the list, not erased: the files stay, so it can be put back.
async function remove() {
  if (!keepEdits()) return;
  const id = job.id;
  try { await api(`/api/jobs/${id}/hide`, { hidden: true }); }
  catch (err) { say(err.message, true); return; }
  clearTimeout(timer);
  job = null; drawn = '';
  const undo = el('button', { type: 'button', textContent: 'Undo', onclick: async () => {
    try {
      ({ job } = await api(`/api/jobs/${id}/hide`, { hidden: false }));
      $('#result').replaceChildren();
      draw(); history(); $('#result-head').focus();
    } catch (err) { say(err.message, true); }
  } });
  $('#result').replaceChildren(el('div', { className: 'nothing' }, el('p', {}, 'Removed from your list. Its files are not deleted.'), undo));
  layout();
  say('');
  undo.focus();
  history();
}

const day = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' });
async function history() {
  let jobs;
  try { ({ jobs } = await api('/api/jobs')); }
  catch { $('#history ul').replaceChildren(el('li', { className: 'empty' }, 'Your videos could not be listed. Reload the page.')); return; }
  if (!jobs.length) { $('#history ul').replaceChildren(el('li', { className: 'empty' }, 'Your videos will be listed here.')); return; }
  $('#history ul').replaceChildren(...jobs.map((j) => {
    const state = j.video.status === 'done' ? 'Ready' : ['submitting', 'rendering'].includes(j.video.status) ? 'Filming' : j.script.status === 'ready' ? 'Waiting for you' : 'Draft';
    const b = el('button', { type: 'button', onclick: () => { if (!keepEdits()) return; job = j; drawn = ''; $('#result').replaceChildren(); draw(); follow(); showTab('video'); $('#result-head').focus(); } },
      j.photos.product.length ? el('img', { src: `/media/${j.id}/${j.photos.product[0]}`, alt: '' }) : el('span', {}),
      el('span', {}, el('strong', {}, j.product.name || j.product.description.slice(0, 40)), el('small', {}, `${state} · ${day.format(new Date(j.createdAt))}`)));
    b.dataset.id = j.id;
    b.setAttribute('aria-current', String(j.id === job?.id));
    return el('li', {}, b);
  }));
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
if (config.preset) $('.drop[data-group="character"]').hidden = true;
if (config.demo !== 'none') {
  $('#banner').hidden = false;
  $('#banner').textContent = config.demo === 'all'
    ? 'Demo mode: the agents and pictures are fake. Nothing is generated or billed.'
    : 'No OpenRouter key: pictures and video are placeholders. Add OPENROUTER_API_KEY to the .env file and restart.';
}
$('#types').replaceChildren(...[{ id: 'auto', label: 'Auto', bestFor: 'The agents decide from your text' }, ...config.types].map((t) => el('label', { className: 'type' },
  el('input', { type: 'radio', name: 'type', value: t.id, checked: t.id === typeId, onchange: () => pickType(t.id) }),
  el('span', {}, el('strong', {}, t.label), el('small', {}, t.bestFor)))));
$('#lengths').replaceChildren(...config.lengths.map((l) => el('li', {}, el('strong', {}, l.label), el('span', {}, `${l.seconds} s · ${l.shots} shots · ${filmPrice(l.seconds)}`), el('small', {}, l.brief))));
$('#shapes').replaceChildren(...config.aspects.map((a, i) => el('label', { className: 'shape' },
  el('input', { type: 'radio', name: 'aspect', value: a, checked: i === 0 }),
  el('span', {}, el('i', { className: shapeClass(a), ariaHidden: 'true' }), el('strong', {}, a), el('small', {}, SHAPES[a] ?? '')))));
$('#person-picks').replaceChildren(picks('sex'), picks('age'));
$('#place-picks').replaceChildren(picks('place'));
$('#more-picks').replaceChildren(...['skin', 'head', 'outfit', 'nails'].map(picks));
if (config.preset) $('#person-picks').hidden = true;
await loadKept();
price();
say(statusLine());
$('#result').replaceChildren(nothingYet());
await history();
