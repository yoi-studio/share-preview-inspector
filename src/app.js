import { inspect, parsePageUrl, isHttpUrl, FALLBACKS, FIELD_LABELS } from './inspect.js';
import { EXAMPLE, PROBLEM_EXAMPLE } from './examples.js';

// Every string that comes from the pasted HTML is inserted as a text node.
// Nothing here assigns innerHTML, so pasted markup can never become DOM.

const $ = (id) => document.getElementById(id);

/** Create an element. Children may be nodes, strings (as text) or falsy (skipped). */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const ordinal = (n) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

const keyLabel = (key) => {
  if (key === 'title') return '<title>';
  if (key.startsWith('link:')) return `<link rel="${key.slice(5)}">`;
  if (!key.includes(':')) return `<meta name="${key}">`;
  return key;
};

const SEVERITY = {
  error: 'Error',
  conflict: 'Conflict',
  warning: 'Warning',
  info: 'Note',
};

// Issues group under the value they affect, in the order the page shows them.
const GROUPS = [
  ['title', ['title']],
  ['description', ['description']],
  ['image', ['image']],
  ['siteName', ['siteName']],
  ['urls', ['urls', 'canonical', 'ogUrl']],
  ['page', ['page', 'base']],
];
const GROUP_NAMES = {
  ...FIELD_LABELS,
  urls: 'Canonical and og:url',
  page: 'Page URL and <base>',
};
const groupOf = (field) => (GROUPS.find(([, fields]) => fields.includes(field)) || ['page'])[0];
const TO_FIX = new Set(['error', 'conflict', 'warning']);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------------------
// Rendering

/** Append children, skipping null/false (Element.append would insert the text "null"). */
function add(el, ...children) {
  el.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

function missing(text) {
  return h('span', { class: 'missing' }, text);
}

function tagBlock(decl) {
  return h('pre', { class: 'tag', tabindex: '0', 'aria-label': `Source tag, line ${decl.line}` },
    h('span', { class: 'line-no', 'aria-hidden': 'true' }, `L${decl.line}`),
    h('code', {}, decl.tag.length > 600 ? `${decl.tag.slice(0, 600)}…` : decl.tag));
}

/** The resolved form of a URL value. The declared form is in the tag block beside it. */
function resolvedUrl(c) {
  const u = c.url;
  let body;
  if (!u) body = missing('—');
  else if (u.status === 'absolute') body = h('code', { class: 'url' }, u.resolved);
  else if (u.status === 'resolved') body = [h('code', { class: 'url' }, u.resolved), ' ', h('span', { class: 'pill warn' }, 'from a relative path')];
  else if (u.status === 'relative-no-base') body = h('span', { class: 'pill warn' }, 'Relative, no base. Add the page URL to resolve it.');
  else body = h('span', { class: 'pill bad' }, 'Not a valid URL');
  return h('p', { class: 'resolved' }, h('span', { class: 'resolved__label' }, 'Resolves to'), ' ', body);
}

function candidateItem(c) {
  let status;
  if (c.used) status = h('span', { class: 'pill ok' }, 'used');
  else if (c.value === null) status = h('span', { class: 'pill warn' }, `skipped: no ${c.attr}`);
  else if (!c.value) status = h('span', { class: 'pill warn' }, 'skipped: empty');
  else status = h('span', { class: 'pill' }, 'not used');
  return h('li', {},
    h('p', { class: 'cand-head' }, h('code', {}, keyLabel(c.key)), ` line ${c.line} `, status),
    c.used ? null : tagBlock(c));
}

function candidateList(f) {
  const others = f.candidates.filter((c) => !c.used);
  if (!others.length) return null;
  // Nothing chosen: the skipped tags explain why, so show them.
  if (!f.chosen) return h('ol', { class: 'candidates candidates--open' }, others.map(candidateItem));
  return h('details', { class: 'candidates' },
    h('summary', {}, `${plural(others.length, 'other candidate')}`),
    h('ol', {}, others.map(candidateItem)));
}

/** A small margin mark beside a value: the worst thing to fix in its group. */
function fieldMark(result, group) {
  const list = result.issues.filter((i) => groupOf(i.field) === group && TO_FIX.has(i.severity));
  if (!list.length) return null;
  const worst = list[0].severity; // issues arrive sorted by severity
  const text = list.length === 1 ? SEVERITY[worst] : `${list.length} to fix`;
  return h('span', { class: `mark ${worst}` }, text);
}

function sourceRow(result, f) {
  const label = FIELD_LABELS[f.field];
  const c = f.chosen;
  const head = h('div', { class: 'row__head' }, h('h4', {}, label), fieldMark(result, f.field));
  const body = h('div', { class: 'row__body' });
  if (!c) {
    add(body, h('p', { class: 'value' }, missing(f.field === 'siteName' ? 'Not declared (optional)' : 'Not declared')), candidateList(f));
  } else {
    const rank = c.rank + 1;
    add(body,
      f.field === 'siteName' ? h('p', { class: 'value' }, c.value) : null,
      h('p', { class: 'meta' },
        h('code', {}, keyLabel(c.key)), ` · line ${c.line} · `,
        rank === 1 ? h('span', { class: 'pill ok' }, 'first choice') : h('span', { class: 'pill warn' }, `fallback, ${ordinal(rank)} of ${f.keys.length}`)),
      tagBlock(c),
      f.field === 'image' ? resolvedUrl(c) : null,
      candidateList(f));
  }
  return h('section', { class: 'row', 'aria-label': label }, head, body);
}

function domainRow(result) {
  const head = h('div', { class: 'row__head' }, h('h4', {}, 'Domain'));
  const body = h('div', { class: 'row__body' });
  if (result.domain) {
    add(body, h('p', { class: 'value' }, result.domain.host),
      h('p', { class: 'meta' }, `Host of the ${result.domain.source}. Checked og:url, then canonical, then the page URL.`));
  } else {
    add(body, h('p', { class: 'value' }, missing('Unknown')),
      h('p', { class: 'meta' }, 'No absolute og:url or canonical, and no page URL. Platforms show the domain of the shared link.'));
  }
  return h('section', { class: 'row', 'aria-label': 'Domain' }, head, body);
}

function imageArea(result) {
  const c = result.fields.image.chosen;
  const area = h('div', { class: 'card-image' });
  const status = h('p', { class: 'image-status', role: 'status' });
  if (!c) {
    add(area, h('div', { class: 'placeholder' }, missing('No image declared')));
    return area;
  }
  const url = c.url && c.url.resolved;
  if (!url) {
    add(area, h('div', { class: 'placeholder' },
      missing(c.url && c.url.status === 'relative-no-base' ? 'Relative image URL: add the page URL to resolve it' : 'Image URL cannot be resolved')));
    return area;
  }
  if (!isHttpUrl(url)) {
    add(area, h('div', { class: 'placeholder' }, missing('Image URL is not http(s); not loaded')));
    return area;
  }
  const button = h('button', { type: 'button', class: 'btn btn--ghost btn--small load-image' }, 'Load image');
  const placeholder = h('div', { class: 'placeholder' },
    h('p', {}, 'Image not loaded'),
    h('p', { class: 'host' }, `Contacts ${new URL(url).host}`),
    button, status);
  button.addEventListener('click', () => {
    button.disabled = true;
    button.textContent = 'Loading…';
    status.textContent = 'Loading image…';
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.alt = 'Declared share image';
    img.addEventListener('load', () => {
      const size = `${img.naturalWidth} × ${img.naturalHeight} px`;
      area.replaceChildren(img, h('p', { class: 'image-size', role: 'status' }, `Loaded: ${size}`));
    });
    img.addEventListener('error', () => {
      button.disabled = false;
      button.textContent = 'Try again';
      status.textContent = 'Couldn’t load it. The host may be down, block hotlinking, or not return an image.';
    });
    img.src = url;
  });
  add(area, placeholder);
  return area;
}

function card(result) {
  const { title, description } = result.fields;
  return h('article', { class: 'link-card', 'aria-label': 'Illustrative link card' },
    imageArea(result),
    h('div', { class: 'card-body' },
      h('p', { class: 'card-domain' }, result.domain ? result.domain.host : missing('unknown domain')),
      h('p', { class: 'card-title' }, title.chosen ? title.chosen.value : missing('No title found')),
      h('p', { class: 'card-desc' }, description.chosen ? description.chosen.value : missing('No description found'))));
}

function urlColumn(label, u) {
  const col = h('div', { class: 'url-col' }, h('h4', {}, label));
  if (!u.chosen) {
    add(col, h('p', { class: 'value' }, missing('Not declared')));
    return col;
  }
  add(col, tagBlock(u.chosen), resolvedUrl(u.chosen));
  const extra = u.candidates.length - 1;
  if (extra > 0) add(col, h('p', { class: 'meta' }, `${extra} more declaration${extra > 1 ? 's' : ''} after this one (line${extra > 1 ? 's' : ''} ${u.candidates.slice(1).map((c) => c.line).join(', ')}).`));
  return col;
}

function urlsSection(result) {
  const verdicts = {
    match: ['ok', 'Match: both resolve to the same URL.'],
    mismatch: ['bad', 'Mismatch: they resolve to different URLs.'],
    unresolved: ['warn', 'Can’t compare: one is relative and there’s no base. Add the page URL.'],
    incomplete: ['', 'Only one is declared, so there’s nothing to compare.'],
  };
  if (!result.canonical.chosen && !result.ogUrl.chosen) verdicts.incomplete[1] = 'Neither is declared.';
  const [cls, text] = verdicts[result.urlComparison];
  return [
    h('p', { class: `url-verdict pill ${cls}` }, text),
    h('div', { class: 'url-cols' },
      urlColumn('<link rel="canonical">', result.canonical),
      urlColumn('og:url', result.ogUrl)),
  ];
}

function issueGroups(issues) {
  return GROUPS
    .map(([group]) => [group, issues.filter((i) => groupOf(i.field) === group)])
    .filter(([, list]) => list.length)
    .map(([group, list]) => h('li', { class: 'issue-group' },
      h('h4', {}, GROUP_NAMES[group]),
      h('ul', {}, list.map((i) => h('li', { class: `issue ${i.severity}` },
        h('span', { class: 'sev' }, SEVERITY[i.severity]),
        h('span', { class: 'issue-msg' }, i.message))))));
}

function issuesList(result) {
  const fix = result.issues.filter((i) => TO_FIX.has(i.severity));
  const notes = result.issues.filter((i) => !TO_FIX.has(i.severity));
  return [
    fix.length
      ? h('ul', { class: 'issues' }, issueGroups(fix))
      : h('p', { class: 'all-clear' }, 'No errors, conflicts or warnings.'),
    notes.length ? h('div', { class: 'notes' },
      h('p', { class: 'eyebrow' }, fix.length ? 'Also worth knowing' : 'Worth knowing'),
      h('ul', { class: 'issues issues--notes' }, issueGroups(notes))) : null,
  ].filter(Boolean);
}

function rulesList(result) {
  const base = result.base;
  let baseText;
  if (base.source === 'base') baseText = `Relative URLs resolve against <base href> on line ${base.decl.line}: ${base.url}`;
  else if (base.source === 'page') baseText = `Relative URLs resolve against the page URL: ${base.url}`;
  else baseText = 'No page URL or absolute <base href>, so relative URLs are left unresolved.';
  return [
    h('p', {}, 'For each field the first non-empty value wins, in this order. If a tag appears twice, the first one in the document wins.'),
    h('dl', { class: 'rules' }, Object.entries(FALLBACKS).flatMap(([field, keys]) => [
      h('dt', {}, FIELD_LABELS[field]),
      h('dd', {}, h('ol', {}, keys.map((k) => h('li', {}, h('code', {}, keyLabel(k)))))),
    ])),
    h('p', { class: 'meta' }, baseText),
  ];
}

/** The headline counts fields that need a fix, not issues: one field can carry several. */
function verdict(result) {
  const n = new Set(result.issues.filter((i) => TO_FIX.has(i.severity)).map((i) => groupOf(i.field))).size;
  if (!n) return ['Nothing to fix'];
  return [h('em', {}, String(n)), ` thing${n === 1 ? '' : 's'} to fix`];
}

function summarize(result) {
  const counts = {};
  for (const i of result.issues) counts[i.severity] = (counts[i.severity] || 0) + 1;
  const parts = ['error', 'conflict', 'warning', 'info']
    .filter((s) => counts[s])
    .map((s) => plural(counts[s], SEVERITY[s].toLowerCase()));
  const t = result.fields.title.chosen;
  const lead = t ? `Title from ${keyLabel(t.key)}, line ${t.line}` : 'No title found';
  return [lead, plural(result.declarationCount, 'relevant tag'), parts.length ? parts.join(', ') : 'no issues'].join(' · ');
}

function render(result) {
  $('results-heading').replaceChildren(...verdict(result));
  $('summary').textContent = summarize(result);
  $('card').replaceChildren(card(result));
  $('sources').replaceChildren(
    sourceRow(result, result.fields.title),
    sourceRow(result, result.fields.description),
    sourceRow(result, result.fields.image),
    sourceRow(result, result.fields.siteName),
    domainRow(result));
  $('urls').replaceChildren(...urlsSection(result));
  $('issues').replaceChildren(...issuesList(result));
  $('rules').replaceChildren(...rulesList(result));
  $('results').hidden = false;
}

// ---------------------------------------------------------------------------
// Form

function setError(inputId, errorId, message) {
  const input = $(inputId);
  const error = $(errorId);
  error.textContent = message || '';
  error.hidden = !message;
  if (message) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const MOD = isMac ? '⌘' : 'Ctrl';

/**
 * A link where HTML was expected: one token, no markup, http(s) or a bare domain.
 * Returns the absolute URL, or null.
 */
function asLink(text) {
  const value = text.trim();
  if (!value || /[\s<>"]/.test(value)) return null;
  const candidate = /^https?:\/\//i.test(value) ? value
    : /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#]\S*)?$/i.test(value) ? `https://${value}` : null;
  return candidate ? parsePageUrl(candidate).url || null : null;
}

function hideFetchHelp() {
  $('fetch-help').hidden = true;
  $('fetch-help').replaceChildren();
}

/** Someone brought a link: explain how to get its HTML instead of calling it an error. */
function showFetchHelp(url) {
  const address = `view-source:${url}`;
  const copy = h('button', { type: 'button', class: 'text-btn' }, 'Copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      copy.textContent = 'Copied';
    } catch {
      // No clipboard access: select the address so a manual copy is one keystroke.
      getSelection().selectAllChildren(code);
      copy.textContent = `Press ${MOD} C`;
    }
  });
  const code = h('code', { class: 'url' }, address);
  $('fetch-help').replaceChildren(
    h('p', {}, h('strong', {}, 'This tool reads HTML; it doesn’t fetch pages.'), ' To get this page’s HTML:'),
    h('ol', {},
      h('li', {}, 'Open this address in a new tab:', h('span', { class: 'source-address' }, code, copy)),
      h('li', {}, 'Select all (', h('kbd', {}, MOD), ' ', h('kbd', {}, 'A'), ') and copy it.'),
      h('li', {}, 'Paste it above and press Inspect.')),
    h('p', { class: 'meta' }, 'You see the HTML your browser received. Platforms can be served different HTML, and tags added by JavaScript won’t appear in it.'));
  $('fetch-help').hidden = false;
}

/** If the HTML box holds a link, move it to the URL field and show how to get the HTML. */
function redirectLink() {
  const url = asLink($('html-input').value);
  if (!url) return false;
  if (!$('url-input').value.trim()) $('url-input').value = url;
  $('html-input').value = '';
  setError('html-input', 'html-error', '');
  showFetchHelp(url);
  $('html-input').focus();
  return true;
}

function run() {
  setError('html-input', 'html-error', '');
  setError('url-input', 'url-error', '');
  hideFetchHelp();
  if (redirectLink()) return;
  const html = $('html-input').value;
  const pageUrl = $('url-input').value;
  const page = parsePageUrl(pageUrl);
  if (!html.trim()) {
    if (page.url) showFetchHelp(page.url);
    else setError('html-input', 'html-error', 'Paste some HTML to inspect.');
    $('html-input').focus();
    return;
  }
  if (page.error) {
    setError('url-input', 'url-error', page.error);
    $('url-input').focus();
    return;
  }
  render(inspect(html, { pageUrl }));
  const heading = $('results-heading');
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function load(example) {
  $('html-input').value = example.html;
  $('url-input').value = example.pageUrl;
  run();
}

$('inspect-form').addEventListener('submit', (e) => {
  e.preventDefault();
  run();
});
$('inspect-form').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    run();
  }
});
$('html-input').addEventListener('input', (e) => {
  if (e.inputType === 'insertFromPaste') redirectLink();
});
$('shortcut').append(h('kbd', {}, MOD), ' ', h('kbd', {}, 'Enter'));

$('example-btn').addEventListener('click', () => load(EXAMPLE));
$('problem-btn').addEventListener('click', () => load(PROBLEM_EXAMPLE));
$('clear-btn').addEventListener('click', () => {
  $('html-input').value = '';
  $('url-input').value = '';
  setError('html-input', 'html-error', '');
  setError('url-input', 'url-error', '');
  hideFetchHelp();
  $('results').hidden = true;
  $('html-input').focus();
});
