# UNIVERSAL READER — ONYX BOOX DARWIN X COMPATIBILITY FIX
## Target Device: ONYX BOOX Darwin X / Android 11

**Priority: Critical**

Act as a Senior Android Engineer, Capacitor Engineer, WebView Compatibility Engineer, and Document Processing Architect.

Your task is to investigate and permanently fix PDF import failures on ONYX BOOX Darwin X running Android 11.

This is a device-specific compatibility issue that must be resolved without degrading the existing application on other Android devices.

Work autonomously. Do not ask for permission to inspect, modify, create files, install compatible dependencies, or execute tests.

Do not rewrite the application. Preserve the existing architecture and working functionality.

---

# 1. CURRENT PROBLEM

Observed behavior:

| Environment | Result |
|---|---|
| Regular Android smartphone | PDF imports successfully |
| ONYX BOOX Darwin X | PDF import fails |
| Operating system | Android 11 |
| Import method | Universal Reader internal Import button |

The failure occurs when selecting a PDF through the application's own Import interface.

The exact failure stage is unknown.

Do not assume that PDF.js is the cause.

Investigate the complete import pipeline before implementing a fix.

# 2. DEVICE COMPATIBILITY AUDIT

First inspect the existing Android integration.

Determine:

- Capacitor version.
- Android Gradle configuration.
- Target SDK.
- Minimum SDK.
- Android WebView version.
- Chromium version.
- File picker implementation.
- Filesystem plugin.
- IndexedDB implementation.
- OPFS usage.
- PDF.js version.
- PDF.js worker configuration.

Determine whether the application uses:

- HTML input type=file.
- Capacitor Filesystem.
- Native Android ACTION_OPEN_DOCUMENT.
- ACTION_GET_CONTENT.
- A custom Capacitor file picker.
- Another file selection mechanism.

Do not replace existing working components without demonstrating why replacement is necessary.

# 3. ANDROID 11 FILE ACCESS COMPATIBILITY

Investigate Android 11 Scoped Storage.

Pay particular attention to:

- ContentResolver.
- content:// URI.
- ACTION_OPEN_DOCUMENT.
- Android Storage Access Framework.
- URI permissions.
- OpenableColumns.
- Content type detection.
- InputStream.
- FileDescriptor.

A content:// URI must never be treated as a regular filesystem path.

If the existing picker returns a content URI, ensure the application reads the actual document through ContentResolver.

Support:
- Internal storage.
- Downloads.
- External storage providers.
- ONYX BOOX file providers.
- Third-party document providers.

Use the least invasive solution compatible with the current architecture.

If necessary, implement a dedicated Capacitor Android plugin for robust document selection and file access.

The native plugin must:
1. Launch the Android document picker.
2. Accept PDF files.
3. Obtain the selected URI.
4. Read file metadata.
5. Obtain the MIME type.
6. Handle URI permissions.
7. Read the document without assuming a filesystem path.
8. Handle cancellation and errors correctly.

Do not request broad storage permissions unnecessarily.

For ACTION_OPEN_DOCUMENT, use the appropriate persistable URI permission when long-term access is actually needed.

# 4. SAFE FILE TRANSFER BETWEEN ANDROID AND WEBVIEW

Investigate the current method used to transfer selected files into JavaScript.

Avoid:
- Unnecessary Base64 conversions.
- Multiple complete copies of large PDF files.
- Large synchronous bridge payloads.
- Unnecessary ArrayBuffer duplication.
- Reading entire files repeatedly.
- Blocking the UI thread.

Prefer an efficient transfer strategy.

Evaluate the following options against the existing architecture:

A. Native ContentResolver access with a controlled stream.

B. Copying the selected file into application-private storage using buffered native I/O.

C. Capacitor-compatible local file access using the appropriate WebView file URL conversion mechanism.

D. A chunked native-to-JavaScript transfer when direct local file access is not suitable.

Select the simplest reliable approach.

If using Capacitor Filesystem or convertFileSrc, verify the actual API behavior and security implications for the installed Capacitor version.

Do not assume that convertFileSrc makes arbitrary content:// URIs accessible.

Do not force the entire PDF through a Base64 bridge.

# 5. INDEXEDDB AND OPFS COMPATIBILITY

Investigate whether the failure happens during local persistence.

Test:

- IndexedDB availability.
- Blob storage.
- ArrayBuffer storage.
- Transaction completion.
- Transaction abort.
- QuotaExceededError.
- DataCloneError.
- InvalidStateError.
- OPFS availability.
- Storage persistence.
- WebView database behavior.

Important architectural requirement:

OPFS must not be mandatory for successful PDF import.

Provide a reliable fallback to IndexedDB or the application's existing supported storage mechanism.

Do not silently switch storage backends without maintaining document references and library consistency.

Implement:
- Storage capability detection.
- Storage backend selection.
- Clear error reporting.
- Recovery from failed transactions.
- Cleanup of incomplete imports.

Verify that the imported PDF remains accessible after restarting the application.

# 6. DARWIN X MEMORY OPTIMIZATION

The Darwin X is an e-reader, not a high-performance smartphone.

Optimize the import pipeline for limited memory and slower hardware.

Implement:

- Incremental file processing.
- Buffered file copying.
- Worker-based document processing.
- Lazy metadata extraction.
- Deferred thumbnail generation.
- Deferred text indexing.
- Deferred OCR.
- Controlled processing concurrency.
- Memory-conscious PDF.js initialization.

Do not render all PDF pages during import.

Do not generate every page thumbnail immediately.

The import operation must remain independent of expensive document analysis.

Prioritize successful file storage and library registration.

# 7. REVISED IMPORT PIPELINE

Implement a staged import workflow.

## Stage 1 — File Selection

User presses Import.

Android document picker opens.

User selects a PDF.

Application receives a valid file reference.

## Stage 2 — File Validation

Validate:
- File name.
- MIME type.
- File extension.
- File size.
- File readability.
- PDF signature where practical.

Do not trust MIME type or extension alone.

## Stage 3 — Local Storage

Copy or persist the selected document safely.

Use an efficient strategy compatible with the current storage architecture.

Do not mark the document as imported before successful storage.

## Stage 4 — Library Registration

Immediately register the successfully stored document.

Display:
- File name.
- Format.
- File size.
- Import status.

## Stage 5 — Deferred Processing

Perform asynchronously:
- PDF metadata extraction.
- Page count detection.
- Cover or thumbnail generation.
- Text indexing.
- Layout analysis.

The user must be able to continue using the application.

## Stage 6 — Finalization

Update the library record.

Mark the document as Ready.

Persist all references and metadata.

If optional background processing fails, do not lose an otherwise successfully imported PDF.

# 8. DIAGNOSTIC LOGGING

Add structured import diagnostics.

Every import attempt should have a unique operation ID.

Log the following:

- Device manufacturer.
- Device model.
- Android version.
- Android WebView version.
- Capacitor version.
- File picker type.
- URI scheme.
- MIME type.
- File size.
- Import stage.
- Storage backend.
- Processing duration.
- Exception name.
- Exception message.
- Stack trace.

Use logs to identify the exact stage where Darwin X fails.

Never log document contents or sensitive information.

Add a diagnostic report that can be exported by the user for troubleshooting.

# 9. USER-FACING ERROR HANDLING

Replace generic import failures with meaningful localized messages.

Examples:

- File access denied.
- Unsupported file format.
- File could not be read.
- Local storage unavailable.
- Insufficient storage space.
- Import interrupted.
- PDF processing failed.

Localize all messages into:

- English.
- Russian.
- Turkish.
- Arabic.

Do not show raw JavaScript exceptions to ordinary users.

Keep technical details available in diagnostic logs.

# 10. DEVICE TESTING

Create a dedicated compatibility test suite.

Test on ONYX BOOX Darwin X / Android 11 whenever physical device access is available.

Test cases:

1. Small text-based PDF.
2. Large text-based PDF.
3. Scanned PDF.
4. PDF containing images.
5. Multi-page PDF.
6. PDF from Downloads.
7. PDF from internal storage.
8. PDF selected through the ONYX file manager.
9. PDF selected through another document provider.
10. Reopening imported PDF after application restart.
11. Importing multiple PDFs.
12. Cancelling file selection.
13. Insufficient storage.
14. Interrupted import.

Also run regression tests on a regular Android smartphone.

Do not claim physical Darwin X verification if the device was not available for testing.

# 11. PRESERVATION REQUIREMENTS

Do not break or remove:

- Existing PDF.js integration.
- Original PDF Reading Mode.
- Adaptive PDF Reflow.
- EPUB Reader.
- TXT Reader.
- DJVU Reader.
- FB2 support.
- Existing library.
- IndexedDB data.
- Bookmarks.
- Reading progress.
- Highlights and notes.
- Custom themes.
- Theme Editor.
- English localization.
- Russian localization.
- Turkish localization.
- Arabic RTL.
- PWA functionality.
- Android Back navigation.
- Desktop compatibility.

Avoid unnecessary dependency upgrades.

Do not change the visual design unless required to communicate import status or errors.

# 12. IMPLEMENTATION WORKFLOW

Proceed in this order:

Phase A — Diagnose:
Inspect the complete import pipeline and reproduce the problem if possible.

Phase B — Identify:
Determine the exact failure stage and root cause.

Phase C — Fix:
Implement the smallest reliable architectural change.

Phase D — Optimize:
Improve file access, storage, and memory usage.

Phase E — Verify:
Run unit, integration, and regression tests.

Phase F — Document:
Update:
- README.md
- ARCHITECTURE.md
- MASTER_DEVELOPMENT_SPEC.md
- DEVELOPMENT_STATUS.md
- DEVELOPMENT_ROADMAP.md
- CHANGELOG.md

# 13. FINAL REPORT

Provide a detailed implementation report containing:

1. Root cause of the Darwin X import failure.
2. Exact failing operation.
3. Android compatibility changes.
4. Capacitor changes.
5. File storage changes.
6. Memory optimizations.
7. Files modified.
8. Tests executed.
9. Results on regular Android.
10. Results on Darwin X, if physically tested.
11. Remaining limitations.

If physical testing is unavailable, provide a clear step-by-step manual test procedure for the user.

FINAL OBJECTIVE:

Make PDF import reliable on ONYX BOOX Darwin X running Android 11 while maintaining compatibility with existing Android smartphones, tablets, PWA, and Desktop platforms.

Do not implement a device-specific workaround that merely hides the error. Fix the underlying file access or storage problem.
