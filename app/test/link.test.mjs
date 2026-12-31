// A link is an address a stranger typed: what is read from it, and what is never fetched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLink, isPublic, priceText, LIMITS } from '../lib/link.mjs';

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const lookup = async (host) => [{ address: host.startsWith('inside') ? '10.0.0.5' : '93.184.216.34', family: 4 }];
/** A web of fixed pages. `seen` holds every address that was asked for. */
function web(pages) {
  const seen = [];
  return {
    seen, lookup,
    doFetch: async (url, init) => {
      seen.push(url);
      assert.equal(init.redirect, 'manual');
      const p = pages[url];
      if (!p) return new Response('no', { status: 404 });
      return new Response(p.body ?? p, { status: p.status ?? 200, headers: p.headers ?? { 'content-type': p.body || typeof p === 'string' ? 'text/html' : 'image/png' } });
    },
  };
}

test('a Shopify product is read from its .js, with the currency from the page, written as DH', async () => {
  const w = web({
    'https://shop.ma/products/cup.js': { body: JSON.stringify({ title: 'Clay cup', description: '<p>Hand made&nbsp;in <b>Safi</b>.</p>', price: 24900, images: ['//cdn.shopify.com/a/cup.png?v=1'] }), headers: { 'content-type': 'application/json' } },
    'https://shop.ma/fr/products/cup': '<html lang="fr"><script>Shopify.currency = {"active":"MAD","rate":"1.0"};</script></html>',
    'https://cdn.shopify.com/a/cup.png?v=1&width=1600': { body: PNG, headers: { 'content-type': 'image/png' } },
  });
  const got = await readLink('shop.ma/fr/products/cup', w);
  assert.deepEqual([got.title, got.description, got.price, got.lang, got.site], ['Clay cup', 'Hand made in Safi .', '249 DH', 'fr', 'shop.ma']);
  assert.equal(got.images.length, 1);
  assert.equal(got.images[0].ext, 'png');
  assert.equal(w.seen[0], 'https://shop.ma/products/cup.js');
});

test('a product inside @graph of JSON-LD is found, with an aggregate offer', async () => {
  const ld = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage' }, { '@type': ['Product'], name: 'Argan oil', description: 'Pure &amp; cold pressed', image: [{ url: '/i/oil.jpg' }], offers: { '@type': 'AggregateOffer', lowPrice: '120.50', priceCurrency: 'MAD' } }] };
  const got = await readLink('https://a.ma/p', web({
    'https://a.ma/p': `<title>x</title><script type="application/ld+json">${JSON.stringify(ld)}</script>`,
    'https://a.ma/i/oil.jpg': { body: JPG, headers: {} },
  }));
  assert.deepEqual([got.title, got.description, got.price, got.images[0].ext], ['Argan oil', 'Pure & cold pressed', '120.50 DH', 'jpg']);
});

test('without structured data the og tags are read, and a file that is no picture is left out', async () => {
  const got = await readLink('https://a.ma/p', web({
    'https://a.ma/p': '<head><meta property="og:title" content="Sac en cuir"><meta content="Cousu &agrave; la main" property="og:description"><meta property="product:price:amount" content="1,249.00"><meta property="product:price:currency" content="EUR"><meta property="og:image" content="/bad.jpg"><meta property="og:image" content="/ok.png"></head>',
    'https://a.ma/bad.jpg': '<html>not a picture</html>',
    'https://a.ma/ok.png': { body: PNG, headers: {} },
  }));
  assert.deepEqual([got.title, got.description, got.price, got.images.map((i) => i.ext)], ['Sac en cuir', 'Cousu à la main', '1249 EUR', ['png']]);
  assert.equal(priceText('249,00', 'dhs'), '249 DH');
});

test('private and unusual addresses are never fetched', async () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', 'ff02::1', '2002:7f00:1::', 'nothing']) assert.equal(isPublic(a), false, a);
  for (const a of ['93.184.216.34', '2606:4700::1111']) assert.equal(isPublic(a), true, a);
  const w = web({});
  for (const bad of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'https://169.254.169.254/latest', 'http://localhost/', 'ftp://a.ma/x', 'https://a.ma:8443/x', 'https://u:p@a.ma/x', 'javascript:alert(1)', 'https://inside.ma/x']) {
    await assert.rejects(readLink(bad, w), { status: 400 }, bad);
  }
  assert.deepEqual(w.seen, []);
});

test('a redirect to a private address is refused before it is fetched, and redirects stop after four', async () => {
  for (const to of ['http://192.168.0.1/admin', 'https://inside.ma/x']) {
    const w = web({ 'https://a.ma/p': { status: 302, body: '', headers: { location: to } } });
    await assert.rejects(readLink('https://a.ma/p', w), { status: 400 });
    assert.deepEqual(w.seen, ['https://a.ma/p']);
  }
  const w = web({ 'https://a.ma/p': { status: 301, body: '', headers: { location: '/p' } } });
  await assert.rejects(readLink('https://a.ma/p', w), { status: 502 });
  assert.equal(w.seen.length, LIMITS.hops + 1);
});

test('reading stops at the size limit, and a picture over it is left out', async () => {
  let pulled = 0;
  const endless = () => new ReadableStream({ pull(c) { pulled += 100_000; c.enqueue(new Uint8Array(100_000).fill(32)); } });
  const got = await readLink('https://a.ma/p', {
    lookup,
    doFetch: async (url) => {
      if (url.endsWith('/big.png')) return new Response(Buffer.concat([PNG, Buffer.alloc(LIMITS.image)]));
      let first = true;
      const rest = endless().getReader();
      return new Response(new ReadableStream({ async pull(c) { if (first) { first = false; c.enqueue(Buffer.from('<title>Long page</title><meta property="og:image" content="/big.png">')); } else c.enqueue((await rest.read()).value); } }), { headers: { 'content-type': 'text/html' } });
    },
  });
  assert.equal(got.title, 'Long page');
  assert.deepEqual(got.images, []);
  assert.ok(pulled < LIMITS.html + 500_000, String(pulled));
});

test('social pages and shops that block readers say what to do instead', async () => {
  const w = web({ 'https://a.ma/p': { status: 403, body: 'no' }, 'https://b.ma/p': '<title>Just a moment...</title>' });
  await assert.rejects(readLink('https://www.instagram.com/p/x', w), { status: 422, message: /^Instagram does not let us read its pages/ });
  await assert.rejects(readLink('facebook.com/shop', w), { status: 422, message: /^Facebook/ });
  await assert.rejects(readLink('https://vm.tiktok.com/abc', w), { status: 422, message: 'Save the video and drop the file here.' });
  assert.deepEqual(w.seen, []);
  for (const url of ['https://a.ma/p', 'https://b.ma/p']) await assert.rejects(readLink(url, w), { status: 422, message: /does not let us read/ });
});
