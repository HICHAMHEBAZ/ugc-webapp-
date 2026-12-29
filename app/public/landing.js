// The key gate on the landing page. The key is only ever sent in the body of POST /api/enter.
const $ = (s) => document.querySelector(s);
const form = $('#enter'), input = $('#key'), go = $('#go'), error = $('#key-error');
let sending = false;

const fail = (text) => { error.textContent = text; input.setAttribute('aria-invalid', 'true'); input.focus(); input.select(); };
input.addEventListener('input', () => { error.textContent = ''; input.removeAttribute('aria-invalid'); });
$('#show').addEventListener('click', (e) => {
  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  e.target.textContent = show ? 'Hide' : 'Show';
  e.target.setAttribute('aria-pressed', String(show));
});
const busy = (on) => {
  sending = on;
  go.setAttribute('aria-disabled', String(on));
  go.textContent = on ? 'Checking…' : 'Enter the studio';
  input.readOnly = on;
};

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (sending) return;
  if (!input.value.trim()) return fail('Type your access key first.');
  go.style.width = `${go.offsetWidth}px`;
  busy(true);
  let res;
  try {
    res = await fetch('/api/enter', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: input.value }) });
  } catch {
    busy(false);
    return fail('The studio did not answer. Check that it is running, then try again.');
  }
  if (res.ok) { go.textContent = 'Opening the studio…'; location.assign('/studio'); return; }
  busy(false);
  if (res.status === 429) {
    fail('Too many wrong keys. Wait a minute and try again.');
    go.setAttribute('aria-disabled', 'true');
    sending = true;
    setTimeout(() => busy(false), 60_000);
    return;
  }
  fail(res.status === 401 ? 'That key is not recognised. Check it and try again.' : 'Something went wrong on our side. Try again.');
});

function focusKey() { if (location.hash === '#enter' && !$('#signin').hidden) input.focus({ preventScroll: true }); }
addEventListener('hashchange', focusKey);
for (const link of document.querySelectorAll('a[href="#enter"]')) link.addEventListener('click', () => setTimeout(focusKey));
focusKey();

// The person who runs the studio sets CONTACT: an email, a WhatsApp number or an https link.
function showContact(contact) {
  if (!contact) return;
  const digits = contact.replace(/[^\d]/g, '');
  const [href, label] = /^https:\/\//.test(contact) ? [contact, 'Ask for one'] : contact.includes('@') ? [`mailto:${contact}`, `Email ${contact}`] : [`https://wa.me/${digits}`, 'Message us on WhatsApp'];
  const a = Object.assign(document.createElement('a'), { href, textContent: label, target: '_blank', rel: 'noreferrer' });
  $('#contact').replaceChildren(a);
}

// Runs beside the form, never in front of it.
fetch('/api/session').then((r) => r.json()).then(({ name, ready, contact }) => {
  showContact(contact);
  $('#nokeys').hidden = ready;
  if (!name || input.value) return;
  $('#signin').hidden = true;
    $('#signedin').hidden = false;
  $('#continue').textContent = `Continue as ${name}`;
  const nav = $('#navcta');
  nav.href = '/studio';
  nav.textContent = 'Open the studio';
}).catch(() => {});
$('#other').addEventListener('click', () => {
  $('#signedin').hidden = true;
  $('#signin').hidden = false;
  input.focus();
});

// Videos play only while on screen. "Pause videos" stops them all; reduced motion starts them stopped.
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const videos = [...document.querySelectorAll('video')], onScreen = new Set(), pause = $('#pause');
let paused = still;
const sync = () => {
  for (const v of videos) if (!paused && onScreen.has(v)) v.play().catch(() => {}); else v.pause();
  pause.textContent = paused ? 'Play videos' : 'Pause videos';
  pause.setAttribute('aria-pressed', String(paused));
};
pause.addEventListener('click', () => { paused = !paused; sync(); });
const watch = new IntersectionObserver((list) => {
  for (const x of list) onScreen[x.isIntersecting ? 'add' : 'delete'](x.target);
  sync();
});
for (const v of videos) { v.muted = true; watch.observe(v); }
sync();

const examples = [...document.querySelectorAll('.example')];
let at = 0;
$('#next-example').addEventListener('click', () => {
  examples[at].hidden = true;
  at = (at + 1) % examples.length;
  examples[at].hidden = false;
});

// The fan deals out once, and cards below the fold rise in. Without this script everything is already in place.
if (!still) {
  $('#fan').classList.add('open');
  const seen = new IntersectionObserver((list) => {
    for (const x of list) if (x.isIntersecting) { x.target.classList.remove('wait'); seen.unobserve(x.target); }
  });
  for (const el of document.querySelectorAll('.rise')) {
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.classList.add('wait');
    seen.observe(el);
  }
}
