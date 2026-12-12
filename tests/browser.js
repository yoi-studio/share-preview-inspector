// Drives index.html in an iframe and checks the rendered results and the
// resources the page requested. Run with scripts/browser-test.sh.
import { EXAMPLE, PROBLEM_EXAMPLE } from '../src/examples.js';

const out = document.getElementById('out');
window.addEventListener('error', (e) => { out.textContent = `ERROR ${e.message}`; });
window.addEventListener('unhandledrejection', (e) => { out.textContent = `ERROR ${e.reason && e.reason.stack || e.reason}`; });
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` :: ${detail}`}`);

const frame = document.getElementById('app');
// The iframe starts on about:blank; wait for the real page to finish loading.
while (!(frame.contentDocument?.getElementById('html-input') && frame.contentDocument.readyState === 'complete')) {
  await new Promise((r) => setTimeout(r, 50));
}
const win = frame.contentWindow;
const doc = frame.contentDocument;
const $ = (s) => doc.querySelector(s);
const text = (s) => ($(s)?.textContent || '').replace(/\s+/g, ' ').trim();
const tick = () => new Promise((r) => setTimeout(r, 50));
const resources = () => win.performance.getEntriesByType('resource').map((e) => e.name);
// Wait for app.js (a module) to attach its handlers.
for (let i = 0; i < 40 && !resources().some((u) => u.endsWith('/src/app.js')); i++) await tick();
await tick();
const before = resources();
await doc.fonts.ready;
const families = [...doc.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}/${f.style}`);
const fontFiles = ['instrument-serif-regular', 'instrument-serif-italic', 'familjen-grotesk-variable', 'jetbrains-mono-regular'];
check('studio fonts are fetched at page load, from this site', fontFiles.every((n) => before.some((u) => u.startsWith(location.origin) && u.endsWith(`/assets/fonts/${n}.woff2`))), JSON.stringify(before.filter((u) => u.includes('font'))));
check('studio fonts are in use', ['Instrument Serif', 'Familjen Grotesk', 'JetBrains Mono'].every((f) => families.some((x) => x.startsWith(f) || x.startsWith(`"${f}`))), JSON.stringify(families));

// Hostile input: external resources of every kind, plus markup in values.
const hostile = `<!doctype html><html><head>
<title>&lt;img src=x onerror=alert(1)&gt; title</title>
<meta property="og:title" content="<img src=https://evil.example/t.png>">
<meta property="og:image" content="https://images.example/og.png">
<link rel="stylesheet" href="https://styles.example/a.css">
<link rel="preload" as="image" href="https://preload.example/p.png">
<link rel="icon" href="https://icons.example/favicon.ico">
<script src="https://scripts.example/s.js"></script>
<style>@import url(https://styles.example/b.css); body{background:url(https://bg.example/bg.png)}</style>
<meta http-equiv="refresh" content="0;url=https://refresh.example/">
<base href="https://base.example/">
</head><body>
<img src="https://img.example/i.png" srcset="https://img.example/2x.png 2x">
<picture><source srcset="https://picture.example/p.webp"></picture>
<iframe src="https://frame.example/"></iframe>
<video poster="https://video.example/poster.jpg" src="https://video.example/v.mp4"></video>
<object data="https://object.example/o.swf"></object>
<svg><image href="https://svg.example/s.png"/></svg>
<script>window.parent.__pwned = true;</script>
</body></html>`;

$('#html-input').value = hostile;
$('#url-input').value = '';
$('#inspect-form').requestSubmit();
await tick();
await new Promise((r) => setTimeout(r, 500));
const after = resources();
const added = after.filter((u) => !before.includes(u));
check('no requests after inspecting hostile HTML', added.length === 0, JSON.stringify(added));
check('no request to any external host', !after.some((u) => !u.startsWith(location.origin)), JSON.stringify(after));
check('pasted markup rendered as text', text('.card-title') === '<img src=https://evil.example/t.png>', text('.card-title'));
check('no <img> elements created from input', doc.querySelectorAll('#results img').length === 0);
check('pasted script did not run', !window.__pwned && !win.__pwned);
check('no stray "null" text', !/\bnull\b/.test(text('#results')), text('#results').slice(0, 200));
check('image URL shown with Load image button', !!$('.load-image') && text('#sources').includes('https://images.example/og.png'));

// Example: complete Open Graph.
$('#example-btn').click();
await tick();
check('example: title', text('.card-title') === 'How we cut CI build times from 18 to 7 minutes', text('.card-title'));
check('example: domain', text('.card-domain') === 'ledgerline.example', text('.card-domain'));
check('example: source tag shown', text('#sources').includes('<meta property="og:title" content="How we cut CI build times from 18 to 7 minutes">'));
check('example: canonical matches og:url', text('#urls').includes('Match'));
check('example: focus moved to results', doc.activeElement === $('#results-heading'), doc.activeElement?.id);
check('example: still no external requests', !resources().some((u) => !u.startsWith(location.origin)));

// Problem example.
$('#problem-btn').click();
await tick();
check('problem: verdict counts fields, not issues', text('#results-heading') === '4 things to fix', text('#results-heading'));
check('problem: first og:title used', text('.card-title') === 'Ledgerline | Home', text('.card-title'));
check('problem: conflict listed', text('#issues').includes('og:title is declared 2 times'));
check('problem: url mismatch', text('#urls').includes('Mismatch'));
check('problem: relative image without base', text('.card-image').includes('Relative image URL'));
check('problem: missing description shown', text('.card-desc') === 'No description found');

// A link instead of HTML: explain how to get the HTML, never fetch it.
const preLink = resources();
$('#clear-btn').click();
$('#url-input').value = 'https://example.com/post';
$('#inspect-form').requestSubmit();
await tick();
check('link only: help shown, not an error', !$('#fetch-help').hidden && $('#html-error').hidden, text('#html-error'));
check('link only: view-source address shown', text('#fetch-help').includes('view-source:https://example.com/post'), text('#fetch-help'));
check('link only: results stay hidden', $('#results').hidden);

$('#clear-btn').click();
check('clear hides the help', $('#fetch-help').hidden);
$('#html-input').value = '  example.org/a?b=1 ';
$('#inspect-form').requestSubmit();
await tick();
check('link in HTML box: moved to the URL field', $('#url-input').value === 'https://example.org/a?b=1', $('#url-input').value);
check('link in HTML box: box emptied, help shown', $('#html-input').value === '' && !$('#fetch-help').hidden);
check('link in HTML box: nothing fetched', !resources().some((u) => !preLink.includes(u)), JSON.stringify(resources().filter((u) => !preLink.includes(u))));

$('#clear-btn').click();
$('#html-input').value = '<title>https://example.com</title>';
$('#inspect-form').requestSubmit();
await tick();
check('HTML containing a URL is still inspected', !$('#results').hidden && $('#fetch-help').hidden);

$('#clear-btn').click();
$('#url-input').value = 'https://keep.example/';
$('#html-input').value = 'https://other.example/';
$('#inspect-form').requestSubmit();
await tick();
check('link in HTML box: existing page URL kept', $('#url-input').value === 'https://keep.example/' && text('#fetch-help').includes('view-source:https://other.example/'), text('#fetch-help'));

// Load image is the only thing that makes an external request.
$('#example-btn').click();
await tick();
const preLoad = resources();
$('.load-image').click();
await new Promise((r) => setTimeout(r, 1500));
const loaded = resources().filter((u) => !preLoad.includes(u));
check('Load image requests exactly the declared image', loaded.length === 1 && loaded[0] === EXAMPLE.html.match(/og:image" content="([^"]+)"/)[1], JSON.stringify(loaded));

out.textContent = `${results.every((r) => r.startsWith('PASS')) ? 'ALL PASSED' : 'FAILURES'}\n${results.join('\n')}`;
document.title = 'DONE';
