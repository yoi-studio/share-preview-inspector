# Design: Share Preview Inspector

Read before any design work in this repo. Values live in code (`src/styles.css`, the `:root` block and its
`prefers-color-scheme: dark` override); this file holds the direction and the reasons.

**Source system:** the Yoi Studio website (`yoi-studio/src/index.css`, `src/components/Layout`, `Wordmark`, `Seal`,
`src/pages/doc.css`). This tool is an open-source Yoi Studio project and should read as part of that site. Its tokens,
type and controls are taken from there; every departure is listed under Decisions with its reason.

## Product

- **What and for whom:** paste a page's HTML and see the title, description and image it declares for link previews,
  the exact tag behind each value, and what to fix. For developers checking a page before they publish it.
- **Where it's used:** at a desk, in a browser tab next to an editor, often late. Both light and dark, following
  `prefers-color-scheme`.
- **Product type:** developer utility, a single page with two states (input, results).

## Direction

- **Character:** exact, quiet, a little warm.
- **World:** the studio's paper and ink, and a proof on the desk before it goes to print: the editor's red pen marks
  what has to change.
- **Concept:** a proof of the share card, with the corrections marked in seal red beside what they affect.
- **Moment:** the results verdict ("4 things to fix", the number in seal-red italic) above the card and the fix list.
  Everything else stays quiet.
- **Signature:** the seal red (`--shu`) as the proofreader's mark. It appears on the wordmark dot, the focus ring,
  missing values (a dashed red box, like a circled gap), the margin marks beside a field that has something to fix,
  and the verdict number. It is never decoration.

## References

| Reference | What to take | What not to take |
| --- | --- | --- |
| yoi.studio (home, Layout) | Paper/ink palette, wordmark with the red dot, pill buttons in ink with a red hover, mono eyebrows, red focus ring | The fixed blurred nav, the dark footer block with legal text, the hero motion, the Risu/StreamSage `--ss-*` tokens |
| yoi.studio doc pages (`doc.css`) | Serif section headings, hairline rules instead of boxes, a 72ch measure for prose, ink links with a red underline | The 160px header padding and 128px titles: this is a tool and the input must be in the first screen |

## Tokens

- **Where:** `src/styles.css`, `:root`. No build step and no Tailwind (see Decisions).
- **Neutrals:** the studio's warm paper/ink family (hue about 75–85 in OKLCH, low chroma). `--paper`, `--paper-2`
  (tag blocks, image placeholder), `--surface` (fields and the link card, the one raised object), `--ink`, `--ink-2`,
  `--ink-3`. Borders are ink at 14% (`--line`); field and control edges are ink at 50% (`--line-strong`) so they reach
  3:1.
- **Accent:** `--shu` seal red, used only as the proof mark described above. Text in red uses `--shu-ink` (the studio's
  `--shu-deep`) because `--shu` is 3.9:1 on paper, fine for marks and the focus ring, not for text.
- **Severity:** colour follows meaning, and the word is always shown, so colour is never the only signal.
  - Error and Conflict: shu (left rule `--shu`, label `--shu-ink`). Both are "this is wrong".
  - Warning: acorn (`--acorn` rule, `--acorn-ink` label). "This may go wrong."
  - Note: ink (`--line` rule, `--ink-3` label), listed separately under "Also worth knowing".
  - OK / match: moss (`--moss`, text `--moss-ink`).
  - Washes (`--wash-*`) are the hue mixed into paper (`color-mix in oklch`), used behind pills and marks.
- **Type:** Instrument Serif for the title, the verdict and section headings; Familjen Grotesk for interface text;
  JetBrains Mono for code, tags, URLs, eyebrows and the summary line. Sizes: 12 (eyebrow, kbd), 13 (code), 14 (hints,
  meta), 16 (body), 28 (section headings), display (title 40–64, verdict 44–72).
- **Radius family:** pills (999px) for buttons, marks and pills, as on the studio site; 12px for surfaces (fields, card);
  6px for tag blocks and inline code.
- **Motion:** colour on hover, 150ms ease; buttons press to `scale(0.97)`. Nothing enters or animates on load.
  Reduced motion drops the press scale and keeps the colour change. Personality: still, because people read here.

### Dark

The studio site has no dark mode. This tool keeps one because it is used late, next to dark editors. Dark is the same
world turned over, not a new palette: paper becomes warm ink (`#17140f`), ink becomes paper (`#f3ede2`), the three
text roles keep their order, and shu, moss and acorn are lifted in lightness until they pass AA on the dark paper. The
grain is dropped in dark (multiply grain on a dark ground only muddies it).

### Contrast (WCAG 2.1, measured on the real surface)

| Pair | Light | Dark |
| --- | --- | --- |
| Body `--ink` on `--paper` | 15.9 | 15.8 |
| `--ink-2` on `--paper-2` (tag blocks) | 7.6 | 9.1 |
| `--ink-3` on `--paper-2` (worst case for hints) | 4.7 | 5.2 |
| `--shu-ink` on `--wash-shu` (Conflict mark) | 5.2 | 6.3 |
| `--acorn-ink` on `--wash-acorn` (Warning mark) | 5.3 | 6.8 |
| `--moss-ink` on `--wash-moss` (first choice) | 5.2 | 7.0 |
| `--shu` focus ring on `--paper` (non-text, 3:1) | 3.9 | 6.0 |
| `--line-strong` field edge on `--paper` (non-text, 3:1) | 3.4 | 3.7 |
| Button label on hover (`--paper` on `--shu-ink`) | 5.9 | 7.5 |

## Fonts

Self-hosted in `assets/fonts/` (the CSP allows `font-src 'self'` and nothing else). If a file fails to load, the
system fallbacks in the `--serif`, `--sans` and `--mono` stacks are used, and the layout does not depend on the
studio faces. All three families are SIL Open Font License 1.1; the license texts sit next to the files
(`OFL-*.txt`). The files are the Latin subsets Google Fonts serves (fetched 2026-12-12, about 71 KB together);
characters outside Latin fall back to the system font per glyph.

| File | Family | Weight | Style |
| --- | --- | --- | --- |
| `instrument-serif-regular.woff2` | Instrument Serif | 400 | normal |
| `instrument-serif-italic.woff2` | Instrument Serif | 400 | italic (preloaded: first used by the verdict) |
| `familjen-grotesk-variable.woff2` | Familjen Grotesk | 400–700 variable | normal |
| `jetbrains-mono-regular.woff2` | JetBrains Mono | 400 | normal |

Every face is used on the first screen or preloaded, so all font requests happen at page load and inspecting stays
request-free (the browser test checks this).

## Rules

1. Lead with the answer. Results open with the verdict, then the card beside "What to fix". Provenance, the
   canonical/og:url comparison and the fallback rules follow, in that order. Why: the visitor's question is "what will
   it show and what do I fix", and the detail is for confirming it.
2. The source tag of every displayed value is always visible, never behind a click. Other candidates, and the fallback
   rules, are collapsed. Why: product requirement; the rest is reference.
3. Say a thing once. A missing value is marked in the card; the source row says "Not declared" and shows the skipped
   tags; the full message lives in "What to fix". Source rows carry only a short margin mark (Conflict, Warning,
   "2 to fix"). Why: repetition was the main source of load.
4. Seal red only for what is wrong and for focus. Never on decoration, never on the primary button at rest (ink, as on
   the studio site). Why: the red means "fix this"; spent elsewhere it stops meaning it.
5. No boxed panels. Sections are separated by space and hairline rules, as on the studio doc pages; the link card is
   the only raised object. Why: one depth cue, and the card should read as the thing being proofed.
6. Every pasted string is rendered as text. Styling never depends on markup from the paste. Why: safety, enforced by
   tests.
7. Touch targets at least 44px; inputs 16px on phones; visible focus ring in shu.

## Decisions

- 2026-12-12: Plain CSS, no Tailwind. House rules call for Tailwind, but this project ships static files with no build
  step and no dependencies, and that is a product promise. Project-level exception.
- 2026-12-12: `--ink-3` is `#6b6256`, darker than the studio's `#8a8072` (3.3:1 on paper), so hints and eyebrows pass
  4.5:1. `--acorn-ink` and `--moss-ink` darken those hues for text for the same reason.
- 2026-12-12: Button hover uses `--shu-ink`, not the studio's `--shu`; paper on `--shu` is 3.9:1.
- 2026-12-12: Dark mode kept and derived from paper/ink (see Tokens, Dark).
- 2026-12-12: Grain shipped as `assets/grain.svg` on the page background (the CSP does not allow `data:` images), light
  mode only, under content rather than over it, so code stays crisp.
- 2026-12-12: Studio header is a small bar with the wordmark linking to yoi.studio and a link to the source. Footer is
  one line ("A Yoi Studio tool"), with no company or legal text.
- 2026-12-12: Example buttons renamed "Clean page" and "Page with problems" under "Or try an example".
- 2026-12-12: CSP gained `font-src 'self'` for the self-hosted fonts; everything else is unchanged.
- 2026-12-12: The verdict counts fields that need a fix, not issues, so one field with an empty tag and a missing
  value counts once. The "What to fix" list is grouped the same way, so the number matches its headings.

## Open questions

- Should the card also show the site name, as Slack and Facebook do? It would add a platform-specific guess to an
  illustrative card.
