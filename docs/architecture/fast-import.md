# Local imports · Universal Reader 1.1

## Registration, reading and completion

1. The file picker and drag and drop append jobs to one app-level queue. Library
   unmounts do not dispose it. Basic checks reject blank names, empty files
   and over-limit inputs. `probableFormat` examines at most the first 1 KiB
   plus the suffix. This supplies a provisional label, **not** a trust decision.
2. A serial lane registers at most eight small inputs (combined ≤2 MiB)
   or one larger input in a single IndexedDB write transaction. It reads
   book summaries, not document bodies or covers, and writes the book, original
   Blob and optional collection link together. No up-front digest, base64
   conversion or whole-file JS array buffer. The browser owns the copy.
   If the batch aborts, retry its members separately to isolate failures.
3. On commit, the shelf refresh is coalesced across each short burst. The
   file input handle is released, and the card is usable with a provisional
   title and artwork. Opening a pending or failed card independently detects
   the real format from the committed Blob. It does not wait for metadata.
4. A separate bounded pool reopens the Blob for inspection. Format detection,
   streamed TXT validation and flow document parsing use the format workers.
   The paged readers obtain metadata and page count and request only the
   small cover, not thumbnails of every page. A missing cover leaves generated
   artwork. OCR is never requested by import. Rendered covers are fetched
   near the viewport and object URLs are revoked on change/unmount.
5. The final transaction checks identity and file generation, merges the
   latest user edits and position, validates/bounds metadata and cover,
   stores the thumbnail, and clears pending status. Deleted or replaced
   books cannot be resurrected by late parser replies. The compact queue
   remains inline; it is not a blocking overlay.

On phones, tablets, touch-capable machines, systems reporting at most four
GiB of device memory or fewer than six logical CPUs, one inspection runs at
a time. Others can use two. A likely PDF, DjVu, or file of at least eight MiB
gets the pool exclusively. This limit concerns imports; the reader can open
an independent document during inspection. The shelf search index covers
file name, title, author and publisher and is warmed in chunks of 32 rows.
Locale changes rebuild it. It contains no document body; full-text searches
are still performed by the reader on demand.

## Counters, cancellations and duplicates

- The batch percentage is the count of **settled tasks** divided by the number
  submitted. This includes skipped, cancelled and failed jobs. The added count
  includes only successful jobs. Dismissing finished rows removes them from
  both counts. Waiting duplicate decisions never count as completed.
- Per-file storage is indeterminate: IndexedDB provides no copy byte counter.
  So are opaque parser and rendering stages. TXT files ≥1 MiB additionally show
  actual bytes consumed by the text stream, not estimated completion of the
  full import. The worker coalesces updates to avoid flooding the UI.
- A possible duplicate means the same size and NFC-normalized, trimmed,
  case-insensitive file name. This is **not** a byte-identity claim. Renamed
  content may go unmatched. Skip writes nothing. Keep both creates a new ID.
  Replace first inspects the incoming file and then atomically swaps its
  bytes, metadata and thumbnail under the original ID. Existing title,
  collection, favorites, annotations, reading position and visits remain.
  If the contents differ the original bookmark may refer to different text.
  A conflict with another replacement fails closed; reselect the file.
- Cancellation interrupts worker inspection where supported. While a write
  transaction is in flight, cleanup waits for it to commit or abort. Final
  atomic replacement/metadata writes are not interruptible. An unmodified
  provisional entry and its file are removed together; an opened or edited
  item keeps its source and data and offers manual retry.

## Restart and compatibility

The six original stores and database version are unchanged. Old books have no
import state and are already ready. `fileRevision` is a random per-generation
identifier, not a content hash. `importStatus` is either absent, `processing`
or `failed`; the latter also carries a bounded error code. A failed document
is retained as a **failed** library entry until retried or explicitly removed
from book details. On the first successful shelf load after restart or backup
restore, committed pending documents are inspected again; failed entries wait
for user action. Before the first commit, and for unresolved duplicate decisions
or uncommitted replacements, browser file picker handles are not persistent.
Reselect those inputs after a restart. Original books survive interrupted
replacements. Backups remain local .uread containers; validation now accepts
DjVu, positive integer page counts, bounded status fields and file generations.
Old backups can be restored. A pre-1.1 app cannot be assumed to read new fields.

## Tests

Run `npx vitest run tests/import.test.ts tests/storage.test.ts tests/formats.test.ts`.
These cover provisional reads and concurrent edits, pending/failed restart,
retry and error isolation, duplicate choices and stale writes, cancellation
and cleanup, a 9 MiB exclusive registration, streamed byte reporting,
locale-sensitive indexing, mixed legacy/DjVu backups and the format suites.
The IndexedDB unit adapter is fake-indexeddb. Use the Chromium suite for the
actual browser storage and worker path. Simulated worker interruption and
browser reload do not establish behavior under physical device power loss.
