package app.universalreader.reader;

import java.io.IOException;
import java.io.OutputStream;

/** A single ordered file. Never claim success on a partial write or close failure. */
final class BackupStream {
    static final long MAX = 1L << 31;
    static final int CHUNK = 384 * 1024;
    static boolean isDiagnostics(String name, long size) {
        return "reader-import-diagnostics.json".equals(name) && size > 0 && size <= CHUNK;
    }

    private final OutputStream stream;
    private final long expected;
    private long cursor;
    private boolean closed;

    BackupStream(OutputStream output, long size) {
        if (size < 1 || size > MAX || output == null) throw new IllegalArgumentException();
        expected = size;
        stream = output;
    }

    void write(long offset, byte[] bytes) throws IOException {
        if (closed || cursor != offset || bytes.length < 1 || bytes.length > CHUNK || cursor + bytes.length > expected) {
            throw new IOException("Unexpected chunk");
        }
        stream.write(bytes);
        cursor += bytes.length;
    }

    void finish() throws IOException {
        if (closed) throw new IOException("Closed");
        closed = true;
        stream.close();
        if (cursor != expected) throw new IOException("Incomplete backup");
    }

    void abort() {
        if (!closed) {
            closed = true;
            try { stream.close(); } catch (IOException ignored) { /* No success was reported. */ }
        }
    }
}
