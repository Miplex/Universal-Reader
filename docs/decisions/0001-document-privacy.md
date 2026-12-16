# ADR 0001: Keep source documents on-device

There is no account, upload API, analytics, remote PDF viewer, or remote OCR endpoint. Use local workers, IndexedDB with separate file storage, a finite in-memory reader window, and an explicit backup file. An imported cover, chapter or backup is input data, not trusted app HTML. PDF mode is not a single conversion: render original geometry separately and offer an approximate reflow for small screens. Full fidelity, imported scripts, DRM circumvention, and cloud sync are intentionally not promised.
