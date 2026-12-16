# UNIVERSAL READER — ADDITIONAL DEVELOPMENT REQUIREMENTS
## DJVU Support, Fast Import Engine & Native Mobile Back Navigation

Implement the following three enhancements in the existing Universal Reader project.

IMPORTANT:
These requirements extend the existing implementation. Do not redesign, rewrite, or remove already implemented functionality. Preserve the current UI, design system, theme settings, localization, document engines, and architecture.

Work autonomously. Inspect the current implementation, identify the appropriate modules, implement the changes, run tests, and update documentation.

---

# 1. DJVU DOCUMENT SUPPORT

Add полноценную поддержку DJVU and DJV electronic document formats.

DJVU is especially important for scanned books, academic literature, and documents.

## 1.1 DJVU Processing Engine

Research and integrate a suitable JavaScript/WebAssembly DJVU decoder.

Evaluate available libraries, including DjVu.js and other actively maintained alternatives.

Requirements:
- Browser-compatible processing.
- Web Worker support.
- No mandatory backend.
- Local document processing.
- Efficient memory management.
- Support for multi-page documents.
- Preserve original page rendering.

Do not use a fake PDF conversion or unsupported placeholder implementation.

## 1.2 DJVU Reader Features

Implement:

- Open DJVU/DJV files.
- Page rendering.
- Page navigation.
- Continuous scrolling.
- Single-page view.
- Zoom In / Zoom Out.
- Fit Width.
- Fit Page.
- Fullscreen.
- Page thumbnails.
- Page counter.
- Search, when text extraction is available.
- Text selection, when supported by the decoder.
- Reading progress.
- Bookmarks.
- Page rotation, if supported.
- Remember last reading position.

## 1.3 DJVU Text Extraction and OCR

Support two processing paths:

**Path A — Existing Text Layer**
- Extract embedded text where available.
- Preserve text order.
- Support text search.
- Allow text selection.
- Make extracted text available to Adaptive Reading where its structure is sufficiently reliable.

**Path B — OCR**
- Detect pages without usable text.
- Use Tesseract.js or another suitable OCR engine.
- Process pages incrementally.
- Run OCR in Web Workers.
- Avoid blocking the Reader UI.
- Cache OCR results locally.
- Allow OCR language selection.

Initial OCR languages:
- English.
- Russian.
- Turkish.
- Arabic, where compatible trained data is available.

OCR must be optional and demand-driven.

Do not run OCR on every page automatically when a usable text layer already exists.

## 1.4 DJVU Adaptive Reading

Integrate DJVU with the existing Reader Core.

Where text extraction or OCR provides sufficiently reliable content, allow the user to switch between:

- Original DJVU View.
- Adaptive Reading.

Adaptive Reading should reconstruct:
- Paragraphs.
- Headings where identifiable.
- Reading order.
- Text blocks.

Do not pretend that the original layout can always be reconstructed accurately.

Always preserve Original DJVU View as a fallback.

## 1.5 DJVU Library Integration

DJVU must behave like every other supported document format.

Display:
- File format.
- Title.
- Author, when available.
- Page count.
- Cover or generated thumbnail.
- File size.
- Reading progress.

Support importing, searching, sorting, collections, favorites, and recently opened documents.

Update Format Detection and the Unified Document Model.

---

# 2. FAST IMPORT ENGINE

Improve file import performance across all supported formats.

Current priority: importing a document into the library should be fast and should not make the application appear frozen.

The user should not have to wait for complete document parsing, OCR, thumbnail generation, or metadata processing before seeing the imported book in the library.

## 2.1 New Import Architecture

Implement a staged asynchronous import pipeline.

### Stage 1 — Immediate Registration

Immediately after selecting a file:

1. Validate basic file information.
2. Identify the probable format.
3. Create a library record.
4. Store the file locally.
5. Display the document in the library.
6. Show import status.

Do not wait for expensive processing.

### Stage 2 — Background Processing

After initial registration, process the document asynchronously:

- Metadata extraction.
- Page count detection.
- EPUB metadata.
- PDF metadata.
- DJVU metadata.
- Cover extraction.
- Thumbnail generation.
- Optional text indexing.
- Document structure analysis.

Run CPU-intensive operations in Web Workers whenever possible.

### Stage 3 — Finalization

- Update metadata.
- Update cover.
- Update document status.
- Save processing results.
- Notify the UI.

The user must be able to open a document as soon as the required minimum data and local file storage are ready.

## 2.2 Performance Optimization

Implement:

- Incremental processing.
- Lazy metadata extraction.
- Lazy thumbnail generation.
- Deferred OCR.
- Background indexing.
- Streaming or chunked copying where appropriate.
- Worker-based parsing.
- Efficient IndexedDB transactions.
- Batch database operations.
- Avoid unnecessary document duplication.
- Avoid loading complete documents into RAM when possible.

For large files, display progress during storage and processing.

Do not perform expensive SHA hashing synchronously on the main thread.

## 2.3 Import User Interface

Create a compact import progress interface.

Display:
- File name.
- File format.
- File size.
- Current stage.
- Progress percentage when measurable.
- Success or failure status.

Possible statuses:

- Waiting.
- Validating.
- Importing.
- Processing.
- Ready.
- Failed.
- Cancelled.

Allow cancellation where technically safe.

Do not show fake progress percentages when actual progress cannot be measured. Use an indeterminate progress indicator instead.

The user should be able to continue using the library and open other books during background processing.

## 2.4 Multiple File Import

Support importing multiple documents simultaneously.

Implement:
- Multi-file selection.
- Batch import.
- Import queue.
- Controlled concurrency.
- Per-file progress.
- Error isolation.
- Retry failed imports.
- Cancel individual tasks.
- Cancel all pending tasks.

One failed document must not interrupt the import of other documents.

Avoid excessive parallel processing on smartphones and tablets.

Use adaptive concurrency based on available resources and platform limitations.

## 2.5 Duplicate Detection

Implement duplicate detection.

Use a combination of:
- File size.
- File metadata.
- Optional content hashing.

Avoid expensive hashing during initial registration.

If a duplicate is detected, provide clear options:
- Skip.
- Replace existing file.
- Keep both.

Do not silently overwrite an existing book.

## 2.6 Import Reliability

Ensure:
- Interrupted imports do not corrupt existing library data.
- Temporary files are cleaned up.
- Database records remain consistent.
- Failed processing can be retried.
- App restarts recover valid imported documents.
- Processing state survives application restarts where appropriate.

Preserve existing library and user data.

---

# 3. NATIVE MOBILE BACK BUTTON BEHAVIOR

Implement standard Android smartphone and tablet back-button behavior.

This requirement is especially important when Universal Reader is packaged through Capacitor.

The application should behave like a normal Android application.

## 3.1 Navigation Priority

When the user presses Android Back, follow this priority order:

1. Close an open dialog, modal, popover, or context menu.
2. Close the current settings subpage and return to Settings.
3. Close the Reader settings panel.
4. If a book is open, return to the Library while preserving reading progress.
5. If inside a secondary application section, return to the previous section.
6. If on the main Home screen, initiate the double-back-to-exit behavior.

Never immediately close the application when the user is reading a book or navigating between sections.

## 3.2 Double Back to Exit

When the user is already on the main application screen:

First Back press:
- Do not exit.
- Display a short message: "Press back again to exit".
- Start a short confirmation interval.

Second Back press within 2 seconds:
- Exit the application normally.

If the interval expires:
- Reset the confirmation state.
- A subsequent Back press must display the message again.

The confirmation interval should be configurable internally, with a default of approximately 2000 milliseconds.

Use a compact native-style toast or snackbar.

Do not display intrusive dialogs.

## 3.3 Capacitor Integration

Implement native Android back handling using the appropriate Capacitor APIs.

Evaluate:
- Capacitor App plugin.
- appUrlOpen handling where applicable.
- Android system back integration.
- Navigation state synchronization.

Use a centralized Back Navigation Controller.

Avoid registering duplicate event listeners.

Ensure listeners are properly cleaned up when components or application services are destroyed.

The native Android Back action must not conflict with browser navigation or Reader navigation.

## 3.4 PWA and Browser Behavior

The PWA version must handle browser navigation appropriately.

Requirements:
- Use browser history for application navigation.
- Avoid unexpected page reloads.
- Close application-owned overlays first.
- Preserve navigation state.
- Do not attempt to force-close a browser tab using unsupported browser APIs.

On Android PWA, use the behavior supported by the installed browser.

The native double-back-to-exit requirement applies to the packaged Android application. Do not falsely promise that a normal browser PWA can close itself.

## 3.5 Tablet Support

Apply the same navigation rules to Android tablets.

Support:
- Touch navigation.
- Hardware keyboards.
- External keyboards with Escape where appropriate.
- System Back gestures.
- Different screen orientations.

Avoid conflicts with Android's edge-to-edge predictive Back navigation.

---

# 4. TESTING REQUIREMENTS

Create tests for all three enhancements.

## DJVU
- Valid DJVU import.
- Invalid DJVU files.
- Multi-page documents.
- Page rendering.
- Navigation.
- Zoom.
- Text extraction.
- OCR fallback.
- Reading progress.
- Offline reopening.

## Fast Import
- Small files.
- Large files.
- Multiple files.
- Duplicate files.
- Interrupted import.
- Failed import.
- Retry.
- Application restart during processing.
- UI responsiveness during import.

## Back Navigation
- Back from Reader.
- Back from Settings.
- Back from dialogs.
- Back from secondary sections.
- First Back on Home.
- Second Back within 2 seconds.
- Second Back after timeout.
- Android smartphone.
- Android tablet.
- PWA browser navigation.

Use automated tests where possible and perform real Android integration testing when the environment allows.

---

# 5. DOCUMENTATION

Update:

- README.md.
- ARCHITECTURE.md.
- MASTER_DEVELOPMENT_SPEC.md.
- DEVELOPMENT_ROADMAP.md.
- DEVELOPMENT_STATUS.md.
- CHANGELOG.md.

Document:
- DJVU decoder selection.
- OCR architecture.
- Import pipeline.
- Background processing.
- Capacitor back navigation.
- Platform-specific limitations.
- Testing results.

Do not mark features as completed until they are actually implemented and verified.

---

# 6. AUTONOMOUS IMPLEMENTATION INSTRUCTIONS

Begin by auditing the existing codebase.

Identify:
- Existing document processing architecture.
- Existing format adapters.
- Current import pipeline.
- Current IndexedDB implementation.
- Existing Capacitor configuration.
- Current routing and navigation architecture.
- Existing test coverage.

Then implement the enhancements incrementally.

Important constraints:

1. Preserve all existing functionality.
2. Preserve the current design and theme system.
3. Preserve all four localizations.
4. Preserve Arabic RTL.
5. Do not rewrite the entire application.
6. Do not introduce unnecessary dependencies.
7. Do not block the main UI thread.
8. Do not implement fake DJVU support.
9. Do not lose existing library data.
10. Run regression tests after changes.

When implementation is complete, provide a detailed report containing:

- Files changed.
- Architecture changes.
- DJVU implementation details.
- Import performance improvements.
- Back navigation behavior.
- Tests executed.
- Test results.
- Known limitations.
- Remaining tasks.

**Final objective:** Deliver a reliable Universal Reader with PDF, EPUB, TXT, FB2, DJVU, and other implemented formats, fast local imports, and natural smartphone/tablet navigation behavior without compromising the existing application.
