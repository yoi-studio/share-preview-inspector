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

const FIELD_NAMES = {
  ...FIELD_LABELS,
  page: 'Page URL',
  base: '<base>',
  canonical: 'Canonical',
  ogUrl: 'og:url',
  urls: 'URLs',
};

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

function urlDetails(c) {
  const u = c.url;
  let resolved;
  if (!u) resolved = missing('—');
  else if (u.status === 'absolute') resolved = h('span', {}, h('code', { class: 'url' }, u.resolved), ' ', h('span', { class: 'badge ok' }, 'absolute'));
  else if (u.status === 'resolved') resolved = h('span', {}, h('code', { class: 'url' }, u.resolved), ' ', h('span', { class: 'badge warn' }, 'resolved from relative'));
  else if (u.status === 'relative-no-base') resolved = h('span', { class: 'badge warn' }, 'Relative, no base: add the page URL to resolve it');
  else resolved = h('span', { class: 'badge bad' }, 'Not a valid URL');
  return h('dl', { class: 'url-pair' },
    h('dt', {}, 'Declared'), h('dd', {}, h('code', { class: 'url' }, c.value)),
    h('dt', {}, 'Resolved'), h('dd', {}, resolved));
}

function candidateList(f) {
  if (f.candidates.length < 2) return null;
  return h('details', { class: 'candidates' },
    h('summary', {}, `All ${f.candidates.length} candidate tags`),
    h('ol', {}, f.candidates.map((c) => {
      let status;
      if (c.used) status = h('span', { class: 'badge ok' }, 'used');
      else if (c.value === null) status = h('span', { class: 'badge warn' }, `skipped: no ${c.attr} attribute`);
      else if (!c.value) status = h('span', { class: 'badge warn' }, 'skipped: empty');
      else status = h('span', { class: 'badge' }, 'not used');
      return h('li', {},
        h('div', { class: 'cand-head' }, h('code', {}, keyLabel(c.key)), ` line ${c.line} `, status),
        c.value ? h('p', { class: 'cand-value' }, c.value) : null);
    })));
}

function sourceRow(f) {
  const label = FIELD_LABELS[f.field];
  const c = f.chosen;
  const row = h('section', { class: 'source-row', 'aria-label': label });
  add(row, h('h4', {}, label));
  if (!c) {
    const tried = f.keys.map(keyLabel).join(' → ');
    add(row,
      h('p', { class: 'value' }, missing(f.field === 'siteName' ? 'Not declared (optional)' : 'Missing')),
      h('p', { class: 'meta' }, `Checked in order: ${tried}`),
      candidateList(f));
    return row;
  }
  const rank = c.rank + 1;
  add(row,
    h('p', { class: 'value' }, f.field === 'image' ? null : c.value),
    f.field === 'image' ? urlDetails(c) : null,
    h('p', { class: 'meta' },
      'From ', h('code', {}, keyLabel(c.key)), `, line ${c.line} · `,
      rank === 1 ? h('span', { class: 'badge ok' }, `1st choice of ${f.keys.length}`) : h('span', { class: 'badge warn' }, `fallback: ${ordinal(rank)} of ${f.keys.length}`)),
    tagBlock(c),
    candidateList(f));
  return row;
}

function domainRow(result) {
  const row = h('section', { class: 'source-row', 'aria-label': 'Domain' }, h('h4', {}, 'Domain'));
  if (result.domain) {
    add(row, h('p', { class: 'value' }, result.domain.host),
      h('p', { class: 'meta' }, `From ${result.domain.source} (checked og:url, then canonical, then the page URL)`));
  } else {
    add(row, h('p', { class: 'value' }, missing('Unknown')),
      h('p', { class: 'meta' }, 'No absolute og:url or canonical, and no page URL. Platforms show the domain of the shared link.'));
  }
  return row;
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
  const button = h('button', { type: 'button', class: 'load-image' }, 'Load image');
  const placeholder = h('div', { class: 'placeholder' },
    h('p', {}, 'Image not loaded'),
    h('p', { class: 'hint host' }, `Loading contacts ${new URL(url).host}`),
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
      status.textContent = 'Couldn’t load the image. The host may be unreachable, block hotlinking, or return something that is not an image.';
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
  add(col, urlDetails(u.chosen), tagBlock(u.chosen));
  const extra = u.candidates.length - 1;
  if (extra > 0) add(col, h('p', { class: 'meta' }, `${extra} more declaration${extra > 1 ? 's' : ''} after this one (lines ${u.candidates.slice(1).map((c) => c.line).join(', ')}).`));
  return col;
}

function urlsSection(result) {
  const verdicts = {
    match: ['ok', 'Match: both resolve to the same URL.'],
    mismatch: ['bad', 'Mismatch: these resolve to different URLs.'],
    unresolved: ['warn', 'Can’t compare: at least one is relative and there is no base. Add the page URL.'],
    incomplete: ['', 'Only one of the two is declared, so there is nothing to compare.'],
  };
  if (!result.canonical.chosen && !result.ogUrl.chosen) verdicts.incomplete[1] = 'Neither is declared.';
  const [cls, text] = verdicts[result.urlComparison];
  return [
    h('p', { class: `verdict badge ${cls}` }, text),
    h('div', { class: 'url-cols' },
      urlColumn('<link rel="canonical">', result.canonical),
      urlColumn('og:url', result.ogUrl)),
  ];
}

function issuesList(result) {
  if (!result.issues.length) return h('p', {}, 'No issues found.');
  return h('ul', { class: 'issues' }, result.issues.map((i) =>
    h('li', { class: `issue ${i.severity}` },
      h('span', { class: 'sev' }, SEVERITY[i.severity]),
      h('span', { class: 'issue-field' }, FIELD_NAMES[i.field] || i.field),
      h('span', { class: 'issue-msg' }, i.message))));
}

function rulesList(result) {
  const base = result.base;
  let baseText;
  if (base.source === 'base') baseText = `Relative URLs resolve against <base href> on line ${base.decl.line}: ${base.url}`;
  else if (base.source === 'page') baseText = `Relative URLs resolve against the page URL: ${base.url}`;
  else baseText = 'No page URL or absolute <base href>, so relative URLs are left unresolved.';
  return [
    h('p', {}, 'For each field the first non-empty value wins, in this order. Within one tag type the first tag in the document wins.'),
    h('dl', { class: 'rules' }, Object.entries(FALLBACKS).flatMap(([field, keys]) => [
      h('dt', {}, FIELD_LABELS[field]),
      h('dd', {}, h('ol', {}, keys.map((k) => h('li', {}, h('code', {}, keyLabel(k)))))),
    ])),
    h('p', { class: 'meta' }, baseText),
  ];
}

function summarize(result) {
  const counts = {};
  for (const i of result.issues) counts[i.severity] = (counts[i.severity] || 0) + 1;
  const parts = ['error', 'conflict', 'warning', 'info']
    .filter((s) => counts[s])
    .map((s) => `${counts[s]} ${SEVERITY[s].toLowerCase()}${counts[s] > 1 ? 's' : ''}`);
  const t = result.fields.title.chosen;
  const lead = t ? `Title from ${keyLabel(t.key)} on line ${t.line}.` : 'No title found.';
  return `${lead} Found ${result.declarationCount} relevant tag${result.declarationCount === 1 ? '' : 's'}. ${parts.length ? parts.join(', ') + '.' : 'No issues.'}`;
}

function render(result) {
  $('summary').textContent = summarize(result);
  $('card').replaceChildren(card(result));
  $('sources').replaceChildren(
    sourceRow(result.fields.title),
    sourceRow(result.fields.description),
    sourceRow(result.fields.image),
    sourceRow(result.fields.siteName),
    domainRow(result));
  $('urls').replaceChildren(...urlsSection(result));
  $('issues').replaceChildren(issuesList(result));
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

function run() {
  const html = $('html-input').value;
  const pageUrl = $('url-input').value;
  setError('html-input', 'html-error', '');
  setError('url-input', 'url-error', '');
  if (!html.trim()) {
    setError('html-input', 'html-error', 'Paste some HTML to inspect.');
    $('html-input').focus();
    return;
  }
  const page = parsePageUrl(pageUrl);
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
$('example-btn').addEventListener('click', () => load(EXAMPLE));
$('problem-btn').addEventListener('click', () => load(PROBLEM_EXAMPLE));
$('clear-btn').addEventListener('click', () => {
  $('html-input').value = '';
  $('url-input').value = '';
  setError('html-input', 'html-error', '');
  setError('url-input', 'url-error', '');
  $('results').hidden = true;
  $('html-input').focus();
});
