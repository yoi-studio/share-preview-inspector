// Share-preview metadata inspection.
//
// This module never turns the pasted markup into live DOM. It scans the text
// for the handful of tags that matter for link previews (<meta>, <link>,
// <title>, <base>), records the exact source text and line of each one, and
// resolves the displayed values with a fixed fallback order. It has no
// browser dependencies, so it runs the same way in Node tests and on the page.

/** Fallback order for every displayed field. The first non-empty value wins. */
export const FALLBACKS = {
  title: ['og:title', 'twitter:title', 'title'],
  description: ['og:description', 'twitter:description', 'description'],
  image: [
    'og:image',
    'og:image:url',
    'og:image:secure_url',
    'twitter:image',
    'twitter:image:src',
    'link:image_src',
  ],
  siteName: ['og:site_name', 'application-name'],
};

export const FIELD_LABELS = {
  title: 'Title',
  description: 'Description',
  image: 'Image',
  siteName: 'Site name',
};

const URL_KEYS = new Set([
  'og:image',
  'og:image:url',
  'og:image:secure_url',
  'twitter:image',
  'twitter:image:src',
  'link:image_src',
  'og:url',
  'link:canonical',
]);

// Open Graph allows several og:image tags (an array); the first is primary.
const ARRAY_KEYS = new Set(['og:image', 'og:image:url', 'og:image:secure_url']);

// Elements whose content is not markup: a <meta> inside a <script> string is
// not a tag. <title> and <textarea> are RCDATA; the rest are raw text.
const RAW_TEXT = new Set([
  'script', 'style', 'xmp', 'iframe', 'noembed', 'noframes', 'textarea', 'title',
]);

// ---------------------------------------------------------------------------
// Character references

const LATIN1 =
  'nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr ' +
  'deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 ' +
  'frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute ' +
  'Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml ' +
  'times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc ' +
  'atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml ' +
  'eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml ' +
  'yacute thorn yuml';

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚',
  ldquo: '“', rdquo: '”', bdquo: '„', hellip: '…', bull: '•',
  trade: '™', euro: '€', dagger: '†', Dagger: '‡', permil: '‰',
  lsaquo: '‹', rsaquo: '›', prime: '′', Prime: '″',
  larr: '←', uarr: '↑', rarr: '→', darr: '↓', harr: '↔',
  ensp: ' ', emsp: ' ', thinsp: ' ', zwnj: '‌', zwj: '‍',
  lrm: '‎', rlm: '‏', OElig: 'Œ', oelig: 'œ', Scaron: 'Š',
  scaron: 'š', Yuml: 'Ÿ', fnof: 'ƒ', circ: 'ˆ', tilde: '˜',
};
LATIN1.split(' ').forEach((name, i) => {
  ENTITIES[name] = String.fromCharCode(160 + i);
});

// Legacy references that browsers also accept without the trailing semicolon.
const LEGACY = new Set(['amp', 'lt', 'gt', 'quot', 'nbsp', 'copy', 'reg']);

const C1_REMAP = {
  0x80: 0x20ac, 0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020,
  0x87: 0x2021, 0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152,
  0x8e: 0x017d, 0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022,
  0x96: 0x2013, 0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a,
  0x9c: 0x0153, 0x9e: 0x017e, 0x9f: 0x0178,
};

/**
 * Decode numeric references and the named references in ENTITIES. Unknown
 * named references are left as written.
 */
export function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*)(;?)/g, (match, ref, semi, offset, all) => {
    if (ref[0] === '#') {
      let code = ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      if (C1_REMAP[code]) code = C1_REMAP[code];
      if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '�';
      return String.fromCodePoint(code);
    }
    if (semi && Object.prototype.hasOwnProperty.call(ENTITIES, ref)) return ENTITIES[ref];
    if (!semi && LEGACY.has(ref)) {
      const next = all[offset + match.length] || '';
      if (!/[=A-Za-z0-9]/.test(next)) return ENTITIES[ref];
    }
    return match;
  });
}

// ---------------------------------------------------------------------------
// Tokenizer

function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';

/** Parse attributes from `text` starting at `i`; returns { attrs, end } where end is past '>'. */
function readAttributes(text, i) {
  const attrs = {};
  const n = text.length;
  while (i < n) {
    while (i < n && (isSpace(text[i]) || text[i] === '/')) i++;
    if (i >= n) break;
    if (text[i] === '>') return { attrs, end: i + 1 };
    const nameStart = i;
    i++; // the first character may be '='
    while (i < n && !isSpace(text[i]) && text[i] !== '/' && text[i] !== '>' && text[i] !== '=') i++;
    const name = text.slice(nameStart, i).toLowerCase();
    while (i < n && isSpace(text[i])) i++;
    let value = '';
    if (text[i] === '=') {
      i++;
      while (i < n && isSpace(text[i])) i++;
      const q = text[i];
      if (q === '"' || q === "'") {
        const close = text.indexOf(q, i + 1);
        const stop = close === -1 ? n : close;
        value = text.slice(i + 1, stop);
        i = stop + 1;
      } else {
        const start = i;
        while (i < n && !isSpace(text[i]) && text[i] !== '>') i++;
        value = text.slice(start, i);
      }
    }
    // The first occurrence of an attribute wins, as in browsers.
    if (!Object.prototype.hasOwnProperty.call(attrs, name)) attrs[name] = decodeEntities(value);
  }
  return { attrs, end: n };
}

/**
 * Find the tags that matter for share previews. Returns tags in document
 * order: { name, attrs, start, end, line, text? } where `text` is set for
 * <title>. `start`/`end` cover the exact source of the tag (the whole element
 * for <title>).
 */
export function scanTags(html) {
  const tags = [];
  const lineOf = lineIndex(html);
  const n = html.length;
  let foreignDepth = 0; // inside <svg> or <math>, <title> is not the page title
  let i = 0;
  while (i < n) {
    const lt = html.indexOf('<', i);
    if (lt === -1) break;
    i = lt;
    if (html.startsWith('<!--', i)) {
      const close = html.indexOf('-->', i + 4);
      i = close === -1 ? n : close + 3;
      continue;
    }
    const next = html[i + 1] || '';
    if (next === '!' || next === '?') {
      const close = html.indexOf('>', i + 2);
      i = close === -1 ? n : close + 1;
      continue;
    }
    if (next === '/') {
      let j = i + 2;
      while (j < n && /[A-Za-z0-9:-]/.test(html[j])) j++;
      const name = html.slice(i + 2, j).toLowerCase();
      if ((name === 'svg' || name === 'math') && foreignDepth > 0) foreignDepth--;
      const close = html.indexOf('>', j);
      i = close === -1 ? n : close + 1;
      continue;
    }
    if (!/[A-Za-z]/.test(next)) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < n && !isSpace(html[j]) && html[j] !== '/' && html[j] !== '>') j++;
    const name = html.slice(i + 1, j).toLowerCase();
    const { attrs, end } = readAttributes(html, j);
    const selfClosing = html[end - 2] === '/';

    if (name === 'svg' || name === 'math') {
      if (!selfClosing) foreignDepth++;
      i = end;
      continue;
    }
    if (name === 'plaintext') break; // everything after is text

    if (RAW_TEXT.has(name) && foreignDepth === 0) {
      const closeRe = new RegExp(`</${name}[\\s/>]`, 'ig');
      closeRe.lastIndex = end;
      const m = closeRe.exec(html);
      const contentEnd = m ? m.index : n;
      let elementEnd = n;
      if (m) {
        const gt = html.indexOf('>', m.index);
        elementEnd = gt === -1 ? n : gt + 1;
      }
      if (name === 'title') {
        tags.push({
          name, attrs, start: i, end: elementEnd, line: lineOf(i),
          text: decodeEntities(html.slice(end, contentEnd)),
        });
      }
      i = elementEnd;
      continue;
    }

    if (foreignDepth === 0 && (name === 'meta' || name === 'link' || name === 'base')) {
      tags.push({ name, attrs, start: i, end, line: lineOf(i) });
    }
    i = end;
  }
  return tags;
}

// ---------------------------------------------------------------------------
// Declarations

const collapse = (s) => s.replace(/[\t\n\f\r ]+/g, ' ').trim();

/**
 * Turn tags into declarations: { key, value, attr, tag, line }.
 * - <meta property|name="k" content="v">: key k (lowercased). A tag with both
 *   property and name yields a declaration for each distinct key.
 * - <link rel="canonical|image_src" href>: key link:canonical / link:image_src.
 * - <title>: key "title". <base href>: key "base".
 * `value` is null when the attribute carrying the value is missing.
 */
export function collectDeclarations(html) {
  const decls = [];
  let sawTitle = false;
  let sawBase = false;
  for (const t of scanTags(html)) {
    const tag = html.slice(t.start, t.end);
    if (t.name === 'meta') {
      const keys = [];
      for (const a of ['property', 'name']) {
        if (t.attrs[a] === undefined) continue;
        const key = t.attrs[a].trim().toLowerCase();
        if (key && !keys.includes(key)) keys.push(key);
      }
      for (const key of keys) {
        const raw = t.attrs.content;
        decls.push({ key, value: raw === undefined ? null : raw, attr: 'content', tag, line: t.line });
      }
    } else if (t.name === 'link') {
      const rels = (t.attrs.rel || '').toLowerCase().split(/[\t\n\f\r ]+/).filter(Boolean);
      for (const rel of ['canonical', 'image_src']) {
        if (!rels.includes(rel)) continue;
        const raw = t.attrs.href;
        decls.push({ key: `link:${rel}`, value: raw === undefined ? null : raw, attr: 'href', tag, line: t.line });
      }
    } else if (t.name === 'title' && !sawTitle) {
      sawTitle = true;
      decls.push({ key: 'title', value: t.text, attr: 'text', tag, line: t.line });
    } else if (t.name === 'base' && !sawBase && t.attrs.href !== undefined) {
      // Only the first <base href> counts.
      sawBase = true;
      decls.push({ key: 'base', value: t.attrs.href, attr: 'href', tag, line: t.line });
    }
  }
  return decls;
}

// ---------------------------------------------------------------------------
// URL resolution

const SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

/**
 * Resolve a declared URL against `base` (a URL string or null).
 * Returns { raw, resolved, status } where status is one of:
 *   'absolute'        the value is already an absolute URL
 *   'resolved'        relative, resolved against the base
 *   'relative-no-base' relative and no base is available
 *   'invalid'         cannot be parsed as a URL
 */
export function resolveUrl(raw, base) {
  const value = raw.trim();
  if (SCHEME.test(value)) {
    try {
      return { raw, resolved: new URL(value).href, status: 'absolute' };
    } catch {
      return { raw, resolved: null, status: 'invalid' };
    }
  }
  if (!base) return { raw, resolved: null, status: 'relative-no-base' };
  try {
    return { raw, resolved: new URL(value, base).href, status: 'resolved' };
  } catch {
    return { raw, resolved: null, status: 'invalid' };
  }
}

export function isHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

/** Validate the optional page URL input. Returns { url } or { error }. */
export function parsePageUrl(input) {
  const value = (input || '').trim();
  if (!value) return { url: null };
  try {
    const u = new URL(value);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { error: 'Page URL must start with http:// or https://.' };
    }
    return { url: u.href };
  } catch {
    return { error: 'Page URL is not a valid absolute URL (include https://).' };
  }
}

// ---------------------------------------------------------------------------
// Inspection

/**
 * Inspect pasted HTML.
 * @param {string} html
 * @param {{ pageUrl?: string }} [options]
 */
export function inspect(html, options = {}) {
  const issues = [];
  const add = (severity, field, message) => issues.push({ severity, field, message });

  const page = parsePageUrl(options.pageUrl);
  if (page.error) add('error', 'page', page.error);
  const pageUrl = page.url || null;

  const decls = collectDeclarations(html);
  const byKey = new Map();
  for (const d of decls) {
    if (!byKey.has(d.key)) byKey.set(d.key, []);
    byKey.get(d.key).push(d);
  }

  // Base URL: <base href> resolved against the page URL, else the page URL.
  const baseDecl = (byKey.get('base') || [])[0] || null;
  let base = pageUrl;
  let baseSource = pageUrl ? 'page' : null;
  if (baseDecl) {
    const r = resolveUrl(baseDecl.value, pageUrl);
    if (r.resolved && isHttpUrl(r.resolved)) {
      base = r.resolved;
      baseSource = 'base';
    } else if (r.status === 'relative-no-base') {
      add('info', 'base', `<base href="${baseDecl.value}"> is relative, so it needs the page URL before it can resolve anything.`);
    } else {
      add('warning', 'base', `<base href="${baseDecl.value}"> is not a usable http(s) URL; it was ignored.`);
    }
  }

  const describeUrl = (decl) => {
    const r = resolveUrl(decl.value, base);
    return { ...r, scheme: r.resolved ? new URL(r.resolved).protocol.replace(':', '') : null };
  };

  const fields = {};
  for (const [field, keys] of Object.entries(FALLBACKS)) {
    const candidates = [];
    let chosen = null;
    keys.forEach((key, rank) => {
      const list = byKey.get(key) || [];
      list.forEach((decl, index) => {
        const value = decl.value === null ? null : collapse(decl.value);
        const c = { ...decl, value, rank, index, used: false };
        if (value && URL_KEYS.has(key)) c.url = describeUrl(decl);
        candidates.push(c);
        if (!chosen && value) {
          chosen = c;
          c.used = true;
        }
      });
    });
    fields[field] = { field, keys, chosen, candidates };
  }

  // Canonical and og:url are reported separately, never merged.
  const urlField = (key) => {
    const list = (byKey.get(key) || []).map((decl, index) => {
      const value = decl.value === null ? null : decl.value.trim();
      const c = { ...decl, value, index };
      if (value) c.url = describeUrl(decl);
      return c;
    });
    return { key, chosen: list.find((c) => c.value) || null, candidates: list };
  };
  const canonical = urlField('link:canonical');
  const ogUrl = urlField('og:url');

  // ---- Issues -------------------------------------------------------------
  const tagName = (key) => {
    if (key === 'title') return '<title>';
    if (key.startsWith('link:')) return `<link rel="${key.slice(5)}">`;
    if (!key.includes(':')) return `<meta name="${key}">`;
    return key;
  };

  for (const f of Object.values(fields)) {
    const label = FIELD_LABELS[f.field];
    for (const c of f.candidates) {
      if (c.value === null) {
        add('warning', f.field, `${tagName(c.key)} on line ${c.line} has no ${c.attr === 'href' ? 'href' : 'content'} attribute, so it was skipped.`);
      } else if (!c.value) {
        add('warning', f.field, `${tagName(c.key)} on line ${c.line} is empty, so it was skipped.`);
      }
    }
    if (!f.chosen) {
      if (f.field === 'siteName') continue;
      const severity = f.field === 'title' ? 'error' : 'warning';
      add(severity, f.field, `No ${label.toLowerCase()} found. Checked, in order: ${f.keys.map(tagName).join(', ')}.`);
      continue;
    }
    const primary = f.keys[0];
    if (f.chosen.key !== primary && f.field !== 'siteName') {
      add('info', f.field, `No usable ${primary}; the ${label.toLowerCase()} falls back to ${tagName(f.chosen.key)} (line ${f.chosen.line}).`);
    }

    // Same key declared more than once with different values.
    const seenKeys = new Set();
    for (const c of f.candidates) {
      if (seenKeys.has(c.key)) continue;
      seenKeys.add(c.key);
      const values = f.candidates.filter((x) => x.key === c.key && x.value);
      const distinct = [...new Set(values.map((x) => x.value))];
      if (distinct.length > 1) {
        const lines = values.map((x) => x.line).join(', ');
        if (ARRAY_KEYS.has(c.key)) {
          add('info', f.field, `${c.key} is declared ${values.length} times (lines ${lines}). Open Graph treats these as a list; most platforms use the first.`);
        } else {
          add('conflict', f.field, `${tagName(c.key)} is declared ${values.length} times with different values (lines ${lines}). The first one is used here; platforms may pick a different one.`);
        }
      }
    }

    // Lower-priority sources that disagree with the chosen value.
    const chosenValue = f.field === 'image' && f.chosen.url ? f.chosen.url.resolved || f.chosen.value : f.chosen.value;
    const others = new Map();
    for (const c of f.candidates) {
      if (c.key === f.chosen.key || !c.value || others.has(c.key)) continue;
      others.set(c.key, c);
    }
    for (const c of others.values()) {
      const v = f.field === 'image' && c.url ? c.url.resolved || c.value : c.value;
      if (v !== chosenValue) {
        add('info', f.field, `${tagName(c.key)} (line ${c.line}) differs: "${truncate(c.value)}". The ${label.toLowerCase()} shown comes from ${tagName(f.chosen.key)}; platforms that prefer ${tagName(c.key)} will show the other value.`);
      }
    }
  }

  // URL checks for the image, canonical and og:url.
  const urlChecks = [
    ['image', fields.image.chosen],
    ['canonical', canonical.chosen],
    ['ogUrl', ogUrl.chosen],
  ];
  for (const [field, c] of urlChecks) {
    if (!c || !c.url) continue;
    const name = tagName(c.key);
    const { status, resolved } = c.url;
    if (status === 'relative-no-base') {
      add('warning', field, `${name} (line ${c.line}) is the relative URL "${c.value}". Without a page URL it cannot be resolved; add the page URL above. Crawlers expect an absolute URL here.`);
    } else if (status === 'resolved') {
      add('warning', field, `${name} (line ${c.line}) is relative ("${c.value}"). It resolves to ${resolved} here, but Open Graph and most crawlers expect an absolute URL.`);
    } else if (status === 'invalid') {
      add('error', field, `${name} (line ${c.line}) is not a valid URL: "${c.value}".`);
    }
    if (resolved && !isHttpUrl(resolved)) {
      add('warning', field, `${name} uses the ${c.url.scheme}: scheme. Share crawlers only fetch http(s) URLs.`);
    } else if (field === 'image' && resolved && resolved.startsWith('http:')) {
      add('info', field, `The image is served over plain HTTP. Some platforms only display HTTPS images.`);
    }
  }

  for (const [label, u] of [['<link rel="canonical">', canonical], ['og:url', ogUrl]]) {
    const values = u.candidates.filter((c) => c.value);
    const distinct = [...new Set(values.map((c) => (c.url && c.url.resolved) || c.value))];
    if (distinct.length > 1) {
      add('conflict', u === canonical ? 'canonical' : 'ogUrl', `${label} is declared ${values.length} times with different values (lines ${values.map((c) => c.line).join(', ')}).`);
    }
  }

  let urlComparison = 'incomplete';
  if (canonical.chosen && ogUrl.chosen) {
    const a = canonical.chosen.url && canonical.chosen.url.resolved;
    const b = ogUrl.chosen.url && ogUrl.chosen.url.resolved;
    if (a && b) {
      if (a === b) {
        urlComparison = 'match';
      } else {
        urlComparison = 'mismatch';
        add('conflict', 'urls', `Canonical URL and og:url differ: ${a} vs ${b}${describeDifference(a, b)}. Shares and search may attribute the page to different URLs.`);
      }
    } else {
      urlComparison = 'unresolved';
    }
  } else if (!canonical.chosen && !ogUrl.chosen) {
    add('info', 'urls', 'Neither <link rel="canonical"> nor og:url is declared. Platforms will use the shared URL as-is.');
  } else if (!ogUrl.chosen) {
    add('info', 'ogUrl', 'No og:url. Platforms fall back to the shared URL (some use the canonical link).');
  } else {
    add('info', 'canonical', 'No <link rel="canonical">.');
  }

  // Card domain: og:url, then canonical, then the page URL.
  const domainFrom = [
    [ogUrl.chosen && ogUrl.chosen.url && ogUrl.chosen.url.resolved, 'og:url'],
    [canonical.chosen && canonical.chosen.url && canonical.chosen.url.resolved, 'canonical'],
    [pageUrl, 'page URL'],
  ].find(([u]) => isHttpUrl(u));
  const domain = domainFrom ? { host: new URL(domainFrom[0]).host, source: domainFrom[1] } : null;

  const order = { error: 0, conflict: 1, warning: 2, info: 3 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    pageUrl,
    base: { url: base, source: baseSource, decl: baseDecl },
    fields,
    canonical,
    ogUrl,
    urlComparison,
    domain,
    issues,
    declarationCount: decls.length,
  };
}

function truncate(s, n = 80) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function describeDifference(a, b) {
  const ua = new URL(a);
  const ub = new URL(b);
  const diffs = [];
  if (ua.protocol !== ub.protocol) diffs.push('scheme');
  if (ua.host !== ub.host) diffs.push('host');
  if (ua.pathname !== ub.pathname) {
    const strip = (p) => p.replace(/\/$/, '');
    diffs.push(strip(ua.pathname) === strip(ub.pathname) ? 'trailing slash' : 'path');
  }
  if (ua.search !== ub.search) diffs.push('query string');
  if (ua.hash !== ub.hash) diffs.push('fragment');
  return diffs.length ? ` (different ${diffs.join(', ')})` : '';
}
