# Independent browser QA

These results refer to the **production web build**, not a mock reader. The
scope here is limited to `tests/qa-*`; the app's unit, storage, PWA, appearance
and other reader suites are separate. Linux, Node 24.24.0, Playwright 1.66.0,
headless Chrome for Testing 160.0.8195.19, new browser contexts with no user data.

**Result on a fixed production snapshot: 21/21 passed in 38.9 s** with two
workers: 14 included checks, four published editions and three optional large
inputs. All 12 small sample files matched byte-for-byte when regenerated in a
fresh directory with the documented tools.

## Reproduce

From the root of the checkout:

```sh
npm ci
npx playwright install chromium
npm run build
npx playwright test tests/qa- --workers=2
```

Alternatively set `CHROMIUM_PATH` to a compatible local executable. The default
QA run needs only the 12 small, original [fixtures](../../fixtures/README.md).
No third-party book is included in the app. To add four published editions and
three larger synthetic documents:

```sh
# Optional: downloads named publications or verifies copies already present.
python3 fixtures/fetch-real.py ../reader-real
# Use a fresh output directory. Tested with Python 3.12 and ReportLab 4.4.10.
python3 fixtures/generate-stress.py ../reader-large
UR_REAL_DIR=../reader-real UR_STRESS_DIR=../reader-large npx playwright test tests/qa- --workers=2
```

The optional tests are registered **only** if the respective variable is set.
Check upstream revisions against the SHA-256 values in `fixtures/fetch-real.py`.
A new version of a publication is not a byte-identical rerun.

## What was checked

- **Library**: multi-file import, author search, favorite, collection,
  rename, reading progress, bookmark, export to a downloaded `.uread` file,
  deletion, interrupted backup rejection without altering the remaining shelf,
  successful restore, reload and reopen with metadata, position and bookmark.
- **Reading**: UTF-8 with Arabic vowel marks and mixed scripts, UTF-16LE with
  BOM, CP1251, Markdown, HTML, RTF, DOCX table text, FB2 and zipped FB2 with
  images and metadata, a small MOBI 6, EPUB 3 with a local image, linked note
  and backlink, contents, search, keyboard navigation, focus mode, highlight,
  note, bookmark and persistence. The text-selection fixture uses a DOM Range,
  not native Android selection handles.
- **PDF**: selectable original text layer, zoom, fit width, switch to adaptive
  mode, two-column reading order despite interleaved text stream, image, local
  English OCR after going offline (checked for a specific phrase), table content,
  rotate and reopen page 3 in original mode. This does not imply arbitrary PDF
  reflow or OCR accuracy.
- **Offline and layout**: wait for the service worker to control the page;
  disconnect the browser, reload, reopen an existing Arabic document and import
  an EPUB without network access. Verify separate app and content directions,
  language, scheme and typography persistence. Viewports include 320×568 with
  touch and DPR 2, landscape 568×320, 360×740, 390×844, 768×1024,
  820×1180 and its rotation, and 1366×768.
- **Published editions**: imported the SHA-256-checked Gutenberg *Alice's
  Adventures in Wonderland* in EPUB and MOBI, *Frankenstein* in TXT, and NIST
  SP 800-145 in PDF. Verified readable output, query and result navigation
  (`rabbit`, `Walton`, `elasticity`), then returned to the library. This samples
  specific editions; it is not a page-by-page comparison with a reference reader.
- **Privacy and failure handling**: the tests report unexpected non-loopback
  HTTP(S) requests visible to the page and uncaught page errors. Source review
  also checked the import sanitization path, bounded archive processing,
  production CSP and backup integrity checks. These checks are not an independent
  network capture, penetration test or proof of security. Treat backups like
  the original files: integrity checks do not provide confidentiality.

## Optional large-document observations

One run with `UR_STRESS_DIR` enabled and `--workers=1` at 390×844. Times in
milliseconds include file transfer, Playwright action and assertion latency,
search debounce, rendering and host scheduling. These are single observations,
not parser CPU time, guaranteed performance, or limits.

| Input | Size (bytes) | Import to card | Open to first text | Navigate to final target |
| --- | ---: | ---: | ---: | ---: |
| TXT, 400 chapter headings | 9,311,111 | 354 | 874 | 1,405 |
| EPUB, 300 spine items | 4,481,036 | 812 | 837 | 914 |
| PDF, 1,000 pages | 748,993 | 904 | 1,194 | 564 |

TXT and EPUB used a search for a unique marker at the end. The displayed
article contained fewer than 110 paragraphs after the jump. PDF used direct
page navigation and required the last text layer to match page 1,000 and at
most 16 canvases to be mounted. This bounds the observed DOM, not process RAM.
See [reading performance](READING-PERFORMANCE.md) for additional runs.

## Accessibility and regression checks

The optional diagnostic runs on a local preview in a separate shell. The
third-party analyzer is not required by the app or installed at runtime.

```sh
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
# From the same checkout in another terminal:
npm install --prefix ../reader-audit --ignore-scripts --save-exact axe-core@4.14.1
AXE_SOURCE=../reader-audit/node_modules/axe-core/axe.min.js node tests/qa-audit.cjs
```

The initial axe run found a mismatch between the visible label and accessible
name of the custom reading color control. After the correction, the WCAG
2.0/2.1 A and AA plus 2.2 AA tagged checks reported **no automated violations**
across nine states: empty library, populated shelf, EPUB, reading settings,
original and adaptive PDF, Arabic dark settings and Arabic mobile/desktop
library. Some states still had **incomplete** checks for color contrast or
prohibited ARIA attributes. They require manual inspection. No WCAG
certification, screen-reader test, physical device, OS installation, Safari or
Firefox compatibility claim is implied.

An additional layout check found that the PDF mode switch could overflow its
container on narrow screens, notably with Russian and Turkish labels. A
document-level overflow check alone missed this. The regression checks both
button rectangles and inner scroll widths at **320, 360, 390, 520, 521 and
568 CSS pixels** in English, Russian, Turkish and Arabic. All 24 combinations
passed after moving the switch to a second row on narrow screens.

Keep the served build stable during browser tests. In one run coinciding with
a rebuild of the served directory, the app error boundary appeared when
opening the large EPUB. The message did not identify the exact cause. For
deployments, publish built assets before the corresponding HTML and retain
previous hashed chunks while clients transition.
