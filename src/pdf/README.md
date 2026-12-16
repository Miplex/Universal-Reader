# PDF adapter

## Integration

* `openPdf(blob)` checks the header, starts local PDF.js loading and exposes
  `meta`, `pageCount`, `first` and `page(i)`. All public indices are zero-based.
  `await doc.cover()` populates a scaled JPEG in `meta.cover` for the library.
  Do not await full-text extraction during import. Always destroy the document
  on close, import completion or failed navigation.
* `doc.section(i, false)` returns a section for search without raster work.
  `doc.section(i)` is the adaptive view; it also attempts to place illustrations.
  Search/reflow use the same order and text. Numbered titles are page numbers,
  not PDF page labels. The adapter does not manufacture chapter titles.
* `PdfView` renders a viewport-sized window plus a small buffer and reports
  `(pageIndex, fraction)` to the common progress manager. It uses the first
  page's dimensions as an estimate for unseen pages and corrects them as they
  enter view. Position is relative to the current page, not a global pixel count.
  Page layout and zoom reset when the view is re-created. Changing to reflow
  can change line order and line breaks; within-page ratios are approximate.
* The selectable text layer is derived from PDF.js; library annotations do
  not alter or write back to the original blob. Search jumps use reflow.
  Page identity persists if a quote cannot be re-anchored across modes.

## Local resources and policy

`npm run dev` and `npm run build` regenerate `public/ur-pdf` from pinned npm
packages via `assets.mjs`. This includes the PDF.js parser and renderer workers,
CMaps, standard fonts, image codecs, the English model from
`@tesseract.js-data/eng` (4.0.0_best_int), Tesseract's worker and portable LSTM
core. The model is decompressed **before** packaging because Android can
silently remove a .gz suffix at build time. Use the exact built asset paths
on the web and on packaged platforms. Never fetch another user's PDF or a
language pack from a third-party URL. PDF scripts, external actions, attachments,
XFA, passwords and interactive form filling are not enabled.

The display input size limit is 256 MiB or the lower importer limit. The adapter
uses local 256 KiB byte ranges and rejects documents above 12,000 pages. It
caps embedded image decoding at 32 million pixels and canvas targets at about
4.5 million pixels and 4,096 pixels per side. On extreme page counts or high
zoom, the browser's scroll extent and canvas limits can reduce actual scale.
PDF.js uses a rendering worker when supported and can fall back to drawing on
the main canvas. The text-geometry worker uses at most 35,000 runs / 500,000
characters per page. Rasterized reflow figures are cropped from the page,
bounded to eight, filtered for likely backgrounds, and can omit vector graphics.

## Adaptive reading and OCR

The layout worker groups baselines, joins fragments using font-relative gaps,
infers recurring column gutters, reconstructs simple aligned tables, and uses
relative point sizes, line spacing and indentation for headings and paragraphs.
It escapes all source text before building fixed HTML elements and restricts
image URLs to internally generated JPEG data. The method is heuristic: use
Original for mathematical notation, scans, irregular margins, complex multi-
column pages, mixed-direction typography, rotated text or exact reproduction.

After `section(i)`, `doc.canScan(i)` is true only for likely deficient text
layers. `doc.scan(i, signal)` performs a user-requested local English scan,
returns a replacement section for this reading session and does not modify
the source. Navigating away or cancelling aborts the operation. Unreliable
recognition can still yield incorrect words; inspect the original. The
session caches the last 100 recognized pages, five full sections and 24
search-only sections. Closing frees the cache and workers. No automatic
background scanning occurs.

## Verification

Run `npx vitest run tests/pdf-layout.test.ts` and, after building, run
`npx playwright test tests/pdf-reader.e2e.ts tests/qa-reader.e2e.ts -g PDF`
with a configured Chromium executable. The three-page local fixture interleaves
left/right streams, contains a raster image and an English scan, and ends in
a tide table. The independent real-document route is in `qa-real.e2e.ts`.

## WebView compatibility investigation (1.1.1)

This is a reproducible failure in the **old browser path**, not a diagnosis
of any particular BOOX firmware. No ONYX hardware or Android WebView was
available for this test. OS version does not determine the installed WebView.

* On the archived 1.1.0 build, Linux headless Chromium 86.0.4240.0,
  88.0.4298.0 and 92.0.4512.0 accepted the local `lab-notes.pdf` file and
  registered the shelf card. The first import exception, caught in a local
  debugger, was `TypeError: r.throwIfAborted is not a function` in
  `Es.process (assets/Library-C2t9rG_4.js:2:22193)`, i.e.
  `src/storage/ImportQueue.ts:249` in 1.1.0. This happened **after**
  registration, **before** dispatch to the format worker. Reopening a
  provisional record repeated the missing-method failure in format detection.
* Supplying missing AbortSignal and own-property methods exposed additional
  failures: static class blocks in the lazy PDF path, an absent
  `Promise.withResolvers` and independently loaded worker files not covered
  by Vite's syntax target. In an intermediate fix, a selected text layer
  could coexist with an entirely white page: the PDF.js worker reported
  `transferToFixedLength is not a function` while compiling font data.
* The application now initializes small, feature-tested shims in each relevant
  realm. `assets.mjs` also lowers the parser and renderer syntax and preserves
  the upstream version/license notices. The parser-only buffer fallback
  trims the temporary font buffer and detaches its old backing store using
  a local message channel. This does not copy or Base64-encode a whole PDF.
  No remote fallback, relaxed CSP, updated runtime dependency or UA allowlist
  is needed. Older test engines warn that the `wasm-unsafe-eval` token is
  unknown; that is not permission for general script evaluation.
* `openPdf(file, {signal, metadataOnly})` accepts cancellation while opening.
  Metadata-only imports skip the renderer worker, not the parser. A missing
  structured-clone API also selects PDF.js's local canvas rendering path.
  A timeout, cancelled open or failed Blob range interrupts the initial wait;
  worker teardown is requested without awaiting a stalled handshake. Original
  mode uses physical page coordinates inside its existing LTR viewport because
  Chromium 86 stacked pages when the logical inset declarations were ignored.

### Reproduce with a local build

Build with `npm run build`, then run
`CHROMIUM_PATH=/path/to/headless-shell npm run e2e -- boox-webview.e2e.ts --workers=1`.
Only run obsolete browsers in isolation against localhost and the bundled
synthetic fixtures. Do not install them on the user's device. These two
checks disable service workers; the separate PWA suite covers offline use.

On a 1.1.1 production-mode candidate both tests passed on each of the three
Linux engines above and Chromium 160.0.8195.19 (8 test executions, 2 distinct
cases). One uses the actual browser capabilities, and one removes selected
APIs in the UI and PDF parser to exercise the shims. Both verify shelf Ready,
the PDF parser worker, first page text and nonblank canvas, correct front
page, reachable controls, adaptive text and reload. At 768×1024, the top
365 rows of the 743×962 canvas contained 9,497 dark pixels on each older
engine and 9,257 on Chromium 160 (alpha > 200, red < 100). Counts vary by
renderer; the tests assert a lower bound, not a golden screenshot.
These results do not establish a supported minimum for all formats, model
native picker behavior, or show that the user's device has any of these
versions. Test on the actual device and use an exported, redacted import
trace to distinguish provider access, local storage and parser failures.
