# Module contracts

- `detect(File)` classifies the actual bytes and fails closed for unknown, malformed, over-limit or protected input.
- `openFlow(Blob, format)` returns typed metadata and reflow sections. Each section carries plain text for search and safe HTML for display.
- `openPdf(Blob)` supplies original PDF pages plus lazily generated sections and explicit local OCR for eligible pages.
- Library and progress storage are independent of reader rendering. A locator is a zero-based section/page and fractional offset, optionally with an anchor.
- The app and reading appearance sets select independent design tokens. The document direction follows document content or a reader override, not UI locale.
