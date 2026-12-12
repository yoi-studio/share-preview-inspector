import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { inspect, decodeEntities, resolveUrl, collectDeclarations } from '../src/inspect.js';
import { EXAMPLE, PROBLEM_EXAMPLE, EXAMPLE_IMAGE } from '../src/examples.js';

const head = (inner) => `<!doctype html><html><head>\n${inner}\n</head><body></body></html>`;
const has = (r, severity, field, pattern) =>
  r.issues.some((i) => i.severity === severity && i.field === field && pattern.test(i.message));

test('Open Graph page: every value comes from its og: tag', () => {
  const r = inspect(EXAMPLE.html, { pageUrl: EXAMPLE.pageUrl });
  assert.equal(r.fields.title.chosen.key, 'og:title');
  assert.equal(r.fields.title.chosen.value, 'How we cut CI build times from 18 to 7 minutes');
  assert.equal(r.fields.title.chosen.tag, '<meta property="og:title" content="How we cut CI build times from 18 to 7 minutes">');
  assert.equal(r.fields.title.chosen.line, 13);
  assert.equal(r.fields.description.chosen.key, 'og:description');
  assert.equal(r.fields.image.chosen.key, 'og:image');
  assert.equal(r.fields.image.chosen.url.status, 'absolute');
  assert.equal(r.fields.image.chosen.url.resolved, EXAMPLE_IMAGE);
  assert.equal(r.fields.siteName.chosen.value, 'Ledgerline Engineering');
  assert.equal(r.urlComparison, 'match');
  assert.deepEqual(r.domain, { host: 'ledgerline.example', source: 'og:url' });
  assert.deepEqual(r.issues.filter((i) => i.severity !== 'info'), []);
});

test('fallback-only HTML uses twitter: tags, then <title> and meta description', () => {
  const twitter = inspect(head(`
<title>Fallback title</title>
<meta name="twitter:title" content="Twitter title">
<meta name="twitter:image" content="https://cdn.example.com/t.png">`));
  assert.equal(twitter.fields.title.chosen.key, 'twitter:title');
  assert.equal(twitter.fields.image.chosen.key, 'twitter:image');
  assert.ok(has(twitter, 'info', 'title', /No usable og:title; the title falls back to twitter:title/));

  const plain = inspect(head(`
<title>
  Plain   &amp; simple
</title>
<meta name="description" content="Only a meta description.">
<link rel="image_src" href="https://cdn.example.com/legacy.jpg">`));
  assert.equal(plain.fields.title.chosen.key, 'title');
  assert.equal(plain.fields.title.chosen.value, 'Plain & simple');
  assert.equal(plain.fields.title.chosen.rank, 2);
  assert.equal(plain.fields.description.chosen.key, 'description');
  assert.equal(plain.fields.image.chosen.key, 'link:image_src');
  assert.ok(has(plain, 'info', 'description', /falls back to <meta name="description">/));
});

test('missing fields are reported, title as an error', () => {
  const r = inspect('<!doctype html><html><head><meta charset="utf-8"></head><body><h1>Hi</h1></body></html>');
  assert.equal(r.fields.title.chosen, null);
  assert.equal(r.fields.description.chosen, null);
  assert.equal(r.fields.image.chosen, null);
  assert.equal(r.domain, null);
  assert.ok(has(r, 'error', 'title', /No title found/));
  assert.ok(has(r, 'warning', 'description', /No description found/));
  assert.ok(has(r, 'warning', 'image', /No image found/));
  assert.ok(has(r, 'info', 'urls', /Neither/));
  assert.equal(r.issues[0].severity, 'error');
});

test('empty and content-less tags are skipped with a warning', () => {
  const r = inspect(head(`
<meta property="og:title" content="   ">
<meta property="og:description">
<title>Real title</title>`));
  assert.equal(r.fields.title.chosen.key, 'title');
  assert.ok(has(r, 'warning', 'title', /og:title on line 3 is empty/));
  assert.ok(has(r, 'warning', 'description', /og:description on line 4 has no content attribute/));
});

test('conflicting declarations are flagged', () => {
  const r = inspect(PROBLEM_EXAMPLE.html, { pageUrl: PROBLEM_EXAMPLE.pageUrl });
  // First og:title wins; the later one is a conflict.
  assert.equal(r.fields.title.chosen.value, 'Ledgerline | Home');
  assert.equal(r.fields.title.chosen.line, 9);
  assert.ok(has(r, 'conflict', 'title', /og:title is declared 2 times with different values \(lines 9, 15\)/));
  assert.ok(has(r, 'info', 'title', /twitter:title \(line 17\) differs: "Ledgerline pricing"/));
  assert.ok(has(r, 'info', 'title', /<title> \(line 5\) differs: "Pricing — Ledgerline"/));
  assert.ok(has(r, 'warning', 'description', /og:description on line 12 is empty/));
  // Canonical and og:url are kept separate and compared.
  assert.equal(r.canonical.chosen.value, 'https://ledgerline.example/pricing/');
  assert.equal(r.ogUrl.chosen.value, 'https://ledgerline.example/pricing?utm_source=newsletter');
  assert.equal(r.urlComparison, 'mismatch');
  assert.ok(has(r, 'conflict', 'urls', /different trailing slash, query string/));
});

test('multiple og:image tags are a list, not a conflict', () => {
  const r = inspect(head(`
<meta property="og:image" content="https://a.example/1.png">
<meta property="og:image" content="https://a.example/2.png">`));
  assert.equal(r.fields.image.chosen.value, 'https://a.example/1.png');
  assert.ok(has(r, 'info', 'image', /declared 2 times/));
  assert.ok(!r.issues.some((i) => i.severity === 'conflict'));
});

test('relative image URL without a base is flagged and left unresolved', () => {
  const r = inspect(PROBLEM_EXAMPLE.html);
  const img = r.fields.image.chosen;
  assert.equal(img.value, '/images/share/pricing.png');
  assert.equal(img.url.status, 'relative-no-base');
  assert.equal(img.url.resolved, null);
  assert.ok(has(r, 'warning', 'image', /relative URL "\/images\/share\/pricing.png".*add the page URL/));
});

test('relative image URL resolves against the page URL, and still warns', () => {
  const r = inspect(PROBLEM_EXAMPLE.html, { pageUrl: 'https://ledgerline.example/pricing/' });
  const img = r.fields.image.chosen;
  assert.equal(img.value, '/images/share/pricing.png');
  assert.equal(img.url.status, 'resolved');
  assert.equal(img.url.resolved, 'https://ledgerline.example/images/share/pricing.png');
  assert.ok(has(r, 'warning', 'image', /resolves to https:\/\/ledgerline.example\/images\/share\/pricing.png/));
});

test('<base href> takes part in resolution', () => {
  const html = head(`
<base href="/static/">
<meta property="og:image" content="img/share.png">
<meta property="og:url" content="//ledgerline.example/post">`);
  const r = inspect(html, { pageUrl: 'https://ledgerline.example/blog/post' });
  assert.equal(r.base.source, 'base');
  assert.equal(r.fields.image.chosen.url.resolved, 'https://ledgerline.example/static/img/share.png');
  assert.equal(r.ogUrl.chosen.url.resolved, 'https://ledgerline.example/post');

  const noPage = inspect(html);
  assert.equal(noPage.fields.image.chosen.url.status, 'relative-no-base');
  assert.equal(noPage.ogUrl.chosen.url.status, 'relative-no-base');
  assert.ok(has(noPage, 'info', 'base', /relative/));

  const absBase = inspect(head(`<base href="https://cdn.example.com/a/">\n<meta property="og:image" content="b.png">`));
  assert.equal(absBase.fields.image.chosen.url.resolved, 'https://cdn.example.com/a/b.png');
});

test('non-http image schemes and invalid page URLs are reported', () => {
  const r = inspect(head('<meta property="og:image" content="data:image/png;base64,AAAA">'));
  assert.ok(has(r, 'warning', 'image', /data: scheme/));
  const bad = inspect(head('<title>x</title>'), { pageUrl: 'example.com/page' });
  assert.ok(has(bad, 'error', 'page', /not a valid absolute URL/));
  assert.equal(bad.pageUrl, null);
});

test('tags inside comments, scripts, styles and SVG are ignored', () => {
  const r = inspect(`<!doctype html><html><head>
<!-- <meta property="og:title" content="commented out"> -->
<script>document.write('<meta property="og:title" content="from script">');</script>
<style>/* <title>style</title> */</style>
<textarea><meta property="og:description" content="in textarea"></textarea>
</head><body>
<svg><title>Icon title</title></svg>
<title>Page title</title>
</body></html>`);
  assert.equal(r.fields.title.chosen.value, 'Page title');
  assert.equal(r.fields.title.chosen.line, 8);
  assert.equal(r.fields.description.chosen, null);
});

test('attribute parsing follows HTML rules', () => {
  const decls = collectDeclarations(`
<META NAME=og:title CONTENT='Single &amp; quoted'>
<meta name="twitter:title" content=unquoted/>
<meta property="og:description" name="description" content="Both keys">
<meta content="first wins" content="second" property="og:site_name">
<link rel="Canonical  alternate" href="https://ledgerline.example/">`);
  const get = (k) => decls.filter((d) => d.key === k).map((d) => d.value);
  assert.deepEqual(get('og:title'), ['Single & quoted']);
  assert.deepEqual(get('twitter:title'), ['unquoted/']);
  assert.deepEqual(get('og:description'), ['Both keys']);
  assert.deepEqual(get('description'), ['Both keys']);
  assert.deepEqual(get('og:site_name'), ['first wins']);
  assert.deepEqual(get('link:canonical'), ['https://ledgerline.example/']);
  assert.equal(decls[0].tag, "<META NAME=og:title CONTENT='Single &amp; quoted'>");
  assert.equal(decls[0].line, 2);
});

test('character references decode deterministically', () => {
  assert.equal(decodeEntities('Caf&eacute; &mdash; &#8220;q&#x201D; &amp;&lt;b&gt;'), 'Café — “q” &<b>');
  assert.equal(decodeEntities('AT&T &amp R&D'), 'AT&T & R&D');
  assert.equal(decodeEntities('&unknownentity; &#150;'), '&unknownentity; –');
});

test('resolveUrl statuses', () => {
  assert.equal(resolveUrl('https://a.example/x', null).status, 'absolute');
  assert.equal(resolveUrl('x.png', null).status, 'relative-no-base');
  assert.equal(resolveUrl('//cdn.example/x.png', null).status, 'relative-no-base');
  assert.equal(resolveUrl('../x.png', 'https://a.example/b/c/').resolved, 'https://a.example/b/x.png');
  assert.equal(resolveUrl('http://[bad', null).status, 'invalid');
});

test('the UI never parses pasted markup as HTML or makes requests itself', () => {
  for (const f of readdirSync(new URL('../src/', import.meta.url))) {
    if (!f.endsWith('.js')) continue;
    const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    for (const banned of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'DOMParser', 'document.write', 'fetch(', 'XMLHttpRequest', 'sendBeacon', 'createContextualFragment']) {
      assert.ok(!src.replace(/\/\/.*$/gm, '').replace(/`<!doctype[\s\S]*?`/g, '').includes(banned), `${f} uses ${banned}`);
    }
  }
});
