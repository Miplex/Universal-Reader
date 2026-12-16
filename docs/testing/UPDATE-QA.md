# 1.1.0 · independent integration checks

The update adds three Playwright suites, in addition to the existing reader,
appearance, storage and offline regressions. These tests exercise production
modules in Chromium, not a simulated reader. Actual Android testing is separate;
touch emulation does not validate Android's native gestures or hardware buttons.

## Run

```sh
npm ci
npx playwright install chromium
npm run build
npx playwright test tests/update-documents.e2e.ts tests/update-import.e2e.ts
```

Use `CHROMIUM_PATH` if Chromium is already installed. The ordinary run requires
neither external documents nor access to a book server. For the optional case,
download the publisher's [DjVu v3 reference hosted by DjVuLibre](https://raw.githubusercontent.com/DjVuLibre/djvulibre/master/doc/djvu3spec.djvu)
outside the checkout. This publication is **not redistributed**. The test pins
the exact bytes by SHA-256 and will reject a newer upstream revision.

```sh
curl -fL https://raw.githubusercontent.com/DjVuLibre/djvulibre/master/doc/djvu3spec.djvu -o ../djvu3spec.djvu
echo 'a061db04d2c315816820650be1eab383cc33d32a3793e52a3a59c4586c6196f2  ../djvu3spec.djvu' | sha256sum -c -
UR_DJVU_SPEC=../djvu3spec.djvu npx playwright test tests/update-documents.e2e.ts
```

### Included original fixtures

- `fixtures/update-atlas.djvu`: 91,548 bytes. A bundled, six-page document
  with a color IW44 illustration, embedded word rectangles and text (TXTz),
  compressed title and author annotation (ANTz), four independent binary JB2
  pages without hidden text and a final page containing a unique search target.
  The four scans have English, Russian, Turkish and Arabic sentences.
- `fixtures/update-standalone.djv`: a standalone JB2 scan with no text layer.
  This is a single-page FORM:DJVU file, not a renamed collection.
- `fixtures/update-atlas.py` generates both documents. The text and artwork
  were created for this test. No copied book or embedded font files. To
  regenerate, use Python 3 with Pillow + libraqm, DejaVu Sans Regular/Bold
  (or set `UR_FONT_DIR` to the directory containing those fonts) and DjVuLibre
  tools `c44`, `cjb2`, `djvused`, `djvm`, `djvutxt`. Run
  `python3 fixtures/update-atlas.py`. The distributed fixture is fixed:
  a different encoder, font version or rasterizer can change the bytes or OCR.

### Scope and evidence

- Compare two decoded canvas samples to known artwork colors. Check the cover,
  title, author, format, size and page count. Add to a collection, favorite the
  book and reload. Select an original-layer word with a DOM Range and save a
  highlight. Search for a word on the last page, bookmark it, reopen the book
  and navigate back using the saved highlight. Assert that no Tesseract worker
  starts during this path. Browser selection is not a test of Android handles.
- Wait for service-worker control, disable network **before importing**, reload
  and exercise local OCR. Each language is tested against an expected word in
  a different scan, with a dedicated Tesseract worker for each explicit scan.
  Close the tab, open a new tab in the same offline profile, require the app
  shell to have been served by the service worker, search cached OCR text and
  traverse the saved results without new OCR workers. Check RTL in Arabic.
  This checks a small set of clearly printed sentences, not OCR accuracy
  on arbitrary books. A separate .djv case cancels OCR and returns to original.
- External document: a 71-page volume with shared JB2 dictionaries. Check first
  and last rasters, text, navigation and a search across the document. This
  is not a reference diff of every page or of every DjVu encoding.
- Test the registration lifecycle while delaying only dispatch of metadata
  work to the real format worker. Exercise opening an older document, opening
  a pending document, favoriting it and saving a bookmark. Release the worker
  and check that finalization preserves edits. A second test reloads while
  dispatch is still held: recovery must work without reselecting the document.
- Check single cancellation and cancel-all without affecting an earlier book.
  In one batch, corrupt a DjVu by truncation and require both valid neighbors
  to finish. Separately abort one parser-script fetch, retry and require real
  parsed EPUB metadata. No generated worker result or mocked database.
- Equal size and case-folded name are a **possible** duplicate. Exercise skip,
  damaged replacement, successful replacement with different bytes, and
  keeping both. Reopen the document to check the actual text after each
  replacement and check the favorite survives. This is not a hash guarantee.

## Measuring registration versus total processing time

```sh
# Generate into a fresh directory. Requires Python and ReportLab.
python3 fixtures/generate-stress.py ../large-inputs
# Use a separately extracted, unchanged 1.0.0 production dist.
UR_BENCHMARK_DIST=../reader-1.0.0/dist UR_STRESS_DIR=../large-inputs \
  npx playwright test tests/update-benchmark.e2e.ts --workers=1
```

The harness serves assets from the two distribution directories using the
same local Playwright routing, with service workers blocked. It uses a new
390×844 browser context per file and build to start with an empty IndexedDB.
The first pair is discarded, then the order alternates across five measured
pairs. No delay, fault injection or performance override is enabled. It logs
raw per-run JSON and attaches it to the test report. The default current build
is `dist`; set `UR_CURRENT_DIST` to benchmark another production snapshot.

The timer starts at the browser's file-input change event. A MutationObserver
records a nonempty card with a layout rectangle, then the card's ready status.
Version 1.0 only displayed a card after parsing. Version 1.1 can display one
after durable storage but before processing. The first measurement is DOM
availability, not GPU presentation or time to decode a page. It excludes the
OS picker, Playwright file transfer and service-worker installation. A 16 ms
timer samples event-loop spacing; it is **not** an FPS measurement. Timings
vary by CPU, browser, disk and background load. No device-specific guarantee.

## Recorded results

Linux, Node 24.24.0, Playwright 1.66.0 and Chrome for Testing headless shell
160.0.8195.19. **10/10 passed in 28.0 s** with two workers: four document
cases including the opt-in 71-page reference, and six import cases. The
large-text case checks increasing progress values against the exact
5,925,000-byte payload, not its JavaScript character count. The integrated
release suite also runs these cases: do not add this total to its count.
A transient intermediate build during the WASM asset change mixed an older
worker with newer assets and failed to load the decoder. Regenerating the
complete distribution from consistent sources and rerunning these tests
confirmed the hashed WASM path works, including offline.

Tested distributions identified by SHA-256 of their service-worker script,
which includes the precache revision list:

- 1.0.0: `f15f85789dee18e7abc97edd3d4587b5f4e78f1a54154bdf154c81971eb1a3fc`.
- 1.1.0: `15dff2c3411d9ff8b7dcd4059673904faea7600ee7b085deb10b2a219666d464`.

Both timing passes ran on a shared host while other checks were running.
Treat timings as samples of this installation, not fixed latency targets.
All times are milliseconds. “Tick gap” is the median of the largest observed
16 ms timer gaps per run. Each column is a median, not a single paired run.

### 1.1.0 snapshot above, five pairs per input

| Input | Bytes | 1.0 card = ready | 1.1 card | 1.1 ready | Tick gap 1.0 → 1.1 |
|:--|--:|--:|--:|--:|--:|
| journal.txt | 9,311,111 | 273.5 | 55.6 | 290.2 | 19.9 → 31.5 |
| campaign.epub | 4,481,036 | 538.6 | 72.2 | 872.4 | 30.1 → 47.0 |
| pages.pdf | 748,993 | 825.0 | 93.3 | 795.3 | 88.0 → 58.1 |

All 15 imports showed a processing card before finalization. The improvement
is **earlier visibility and access**, not faster completion: final processing
can take longer because it includes additional storage and UI updates. A
separate early-open test checks that the card is functional during processing.

Raw samples in run order, rounded to 0.1 ms (1.0 card; 1.1 card; 1.1 ready):

- **journal.txt**: 175.7 / 410.7 / 418.9 / 273.5 / 260.1; 55.5 / 41.6 / 56.0 / 55.6 / 56.2; 241.9 / 202.3 / 290.2 / 349.4 / 327.4.
- **campaign.epub**: 526.3 / 424.9 / 538.6 / 831.8 / 1190.0; 72.2 / 120.3 / 58.3 / 151.0 / 69.3; 576.4 / 872.4 / 421.3 / 920.0 / 1310.9.
- **pages.pdf**: 1073.3 / 825.0 / 779.3 / 1030.1 / 679.7; 118.4 / 67.8 / 105.4 / 60.4 / 93.3; 780.7 / 795.3 / 1054.7 / 685.5 / 795.8.

### Earlier integration snapshot, same method

The earlier run also showed 15/15 processing cards. Absolute times changed
with concurrent work. These are not additional independent release samples.

| Input | 1.0 card = ready | 1.1 card | 1.1 ready |
|:--|--:|--:|--:|
| journal.txt | 450.8 | 92.9 | 481.1 |
| campaign.epub | 489.5 | 51.2 | 591.3 |
| pages.pdf | 472.6 | 125.9 | 564.2 |
