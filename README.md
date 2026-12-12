# share-preview-inspector

Answers one question before you publish a page: **what title, description and image does this page declare when someone shares it?**

Paste the page's HTML, optionally add its URL, and you get:

- an illustrative link card built from the declared values,
- the exact source tag (with line number) behind each displayed value, and every other candidate tag,
- the declared `<link rel="canonical">` and `og:url` side by side, with a match/mismatch verdict,
- a list of missing fields, conflicting declarations, empty tags and relative URLs.

**Live demo:** https://yoi-studio.github.io/share-preview-inspector/

The card is an illustration. Facebook, LinkedIn, Slack, X, iMessage and others each pick tags, crop images and truncate text in their own way. The tool shows what the page *declares*.

## Privacy and network behaviour

Inspection is local and makes **zero network requests**.

- The pasted HTML is never turned into DOM. `src/inspect.js` scans the text for `<meta>`, `<link>`, `<title>` and `<base>` tags, so scripts, images, frames, stylesheets and `srcset`s in the paste are never loaded or run.
- Extracted values are inserted with `textContent`. The UI code contains no `innerHTML`, `DOMParser`, `fetch` or `XMLHttpRequest`, and a test enforces this.
- A Content Security Policy only allows the site's own scripts, styles and fonts, and blocks `connect-src` and frames. The fonts are self-hosted; no font or CDN request leaves the site.
- The image URL is displayed as text. A remote image is fetched only when you press **Load image**. That loads exactly the resolved http(s) URL, sent with `referrerpolicy="no-referrer"`.
- The page URL field is used only to resolve relative paths. It is never fetched.
- If you enter only a link, or paste a link into the HTML box, it shows how to copy the page source with `view-source:` instead of fetching it.

## Fallback rules

For each field, the first **non-empty** value in this order wins. If the same tag appears more than once, the first one in the document is used and the duplicates are flagged.

| Field | Order |
| --- | --- |
| Title | `og:title` → `twitter:title` → `<title>` |
| Description | `og:description` → `twitter:description` → `<meta name="description">` |
| Image | `og:image` → `og:image:url` → `og:image:secure_url` → `twitter:image` → `twitter:image:src` → `<link rel="image_src">` |
| Site name | `og:site_name` → `<meta name="application-name">` |
| Card domain | host of `og:url` → host of `<link rel="canonical">` → host of the page URL |

Details:

- `<meta>` keys come from `property` or `name`, matched case-insensitively, so `<meta name="og:title">` counts. A tag with both attributes counts for both keys.
- Values are trimmed and runs of whitespace collapse to one space. Character references are decoded: numeric references, plus a fixed table of common named ones (`&amp;`, `&mdash;`, `&eacute;`, Latin-1, typographic quotes and so on). Unknown named references are left as written, so results are the same in every browser.
- A tag that is empty, or that has no `content`/`href`, is skipped with a warning and the next source is tried.
- Tags inside comments, `<script>`, `<style>`, `<textarea>` and other raw-text elements are ignored, and so is a `<title>` inside `<svg>`. Only the first `<title>` and the first `<base href>` count.
- **URL resolution:** relative URLs resolve against the first `<base href>` (itself resolved against the page URL), else the page URL. With no base they stay unresolved and are flagged. Even when a relative `og:image` or `og:url` can be resolved, it is still flagged, because Open Graph and most crawlers expect absolute URLs.
- **Canonical and `og:url` are never merged.** Both are shown with the declared value and the resolved URL. A mismatch says what differs: scheme, host, path, trailing slash, query string or fragment.

Issue severities: **Error** (no title, invalid URL), **Conflict** (the same tag declared with different values, or canonical ≠ `og:url`), **Warning** (missing description or image, empty tags, relative URLs, non-http schemes), **Note** (a fallback was used, or a lower-priority source says something different).

## Example: diagnosing a wrong share title

A pricing page shows up in Slack as "Ledgerline | Home" even though the browser tab reads "Pricing — Ledgerline". Under *Or try an example*, click **Page with problems** to reproduce it:

1. The card title is **Ledgerline | Home**. Under *Where each value came from*, the title comes from `og:title` on **line 9**, and the exact tag is shown: `<meta property="og:title" content="Ledgerline | Home">`.
2. *What to fix* lists a **Conflict** under Title: `og:title` is declared twice (lines 9 and 15). The CMS theme adds a site-wide default and the page template adds the real title afterwards. The first one wins.
3. Under *Also worth knowing*, two **Notes** point out that `<title>` (line 5) and `twitter:title` (line 17) both say something different, which explains why X shows another title.

Fix: stop the theme emitting its default `og:title` on pages that set their own. Paste the new HTML to confirm the conflict is gone. The same example also shows a relative `og:image` with no base, an empty `og:description`, and a canonical URL that differs from `og:url` by a trailing slash and a `utm_source` query.

## Run it locally

Static files only: no build step and no dependencies.

```sh
git clone https://github.com/yoi-studio/share-preview-inspector.git
cd share-preview-inspector
python3 -m http.server 8000
# open http://localhost:8000/
```

The page loads ES modules, so open it through a local server, not `file://`. Any static server works, for example `npx serve`.

## Tests

```sh
npm test               # Node (≥ 20): parser, fallbacks, conflicts, URL resolution, a no-innerHTML/no-fetch guard
npm run test:browser   # headless Chrome/Chromium (auto-detected on macOS and Linux; or set CHROME=/path/to/chrome)
```

Both run in GitHub Actions on every pull request and push to `main` (`.github/workflows/ci.yml`).

`test:browser` serves the repository under `/share-preview-inspector/`, the same subpath GitHub Pages uses, and drives `index.html` in an iframe. It pastes HTML that references external stylesheets, scripts, images, `srcset`, iframes, video posters and SVG images. It checks the browser's resource timing log to confirm that inspecting makes no requests, that pasted markup renders as text, and that **Load image** requests exactly the declared image.

## Deploy

GitHub Pages: *Settings → Pages → Deploy from a branch → `main` / `(root)`*. All paths are relative, so the site works under the `/share-preview-inspector/` project subpath. `.nojekyll` makes Pages serve the files as they are.

## Files

```
index.html            page shell and CSP
src/inspect.js        tokenizer, fallback rules, URL resolution, issues (no DOM)
src/app.js            UI rendering (text nodes only) and the Load image action
src/examples.js       the two one-click examples
src/styles.css        responsive layout, light/dark, design tokens
assets/               favicon, paper grain, the example share image, fonts/ (self-hosted typefaces)
DESIGN.md             design direction, tokens and rules (from the Yoi Studio site)
tests/                Node tests and the headless browser check
scripts/browser-test.sh
```

## Credits

Typefaces, self-hosted in `assets/fonts/` under the SIL Open Font License 1.1 (license texts alongside):
[Instrument Serif](https://github.com/Instrument/instrument-serif),
[Familjen Grotesk](https://github.com/Familjen-Sthlm/Familjen-Grotesk) and
[JetBrains Mono](https://github.com/JetBrains/JetBrainsMono).
