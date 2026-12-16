package app.universalreader.reader;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Random;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;
import static org.junit.Assert.*;

public class ImportStreamTest {
    @Rule public TemporaryFolder cache = new TemporaryFolder();

    private File copy(InputStream stream, long size) throws IOException {
        return ImportStream.stage(cache.getRoot(), stream, size, () -> false);
    }
    private void assertClean() {
        File dir = new File(cache.getRoot(), ImportStream.DIRECTORY);
        assertTrue(!dir.exists() || dir.list().length == 0);
    }

    @Test public void readsUnknownSizeWithoutSeekingOrUsingAvailable() throws Exception {
        byte[] payload = new byte[ImportStream.BUFFER * 7 + 33];
        new Random(42).nextBytes(payload);
        InputStream input = new ByteArrayInputStream(payload) {
            @Override public int available() { throw new AssertionError("Must not require a file descriptor size"); }
            @Override public synchronized int read(byte[] bytes, int start, int n) {
                assertTrue(n <= 65536);
                return super.read(bytes, start, Math.min(n, 1031));
            }
        };
        File target = copy(input, -1);
        assertEquals(new File(cache.getRoot(), ImportStream.DIRECTORY), target.getParentFile());
        assertArrayEquals(payload, Files.readAllBytes(target.toPath()));
        assertEquals(3L, copy(new ByteArrayInputStream(new byte[3]), 0).length());
    }

    @Test public void rejectsEmptyAndMismatchedSizesAndDeletesPartialFiles() {
        assertEquals("empty", assertThrows(ImportStream.Failure.class, () -> copy(new ByteArrayInputStream(new byte[0]), -1)).code);
        for (int expected : new int[]{2, 4}) {
            assertEquals("incomplete", assertThrows(ImportStream.Failure.class,
                () -> copy(new ByteArrayInputStream(new byte[3]), expected)).code);
        }
        assertClean();
    }

    @Test public void enforcesDocumentLimitBeforeReading() {
        InputStream input = new InputStream() {
            @Override public int read() { throw new AssertionError("Oversize stream was read"); }
        };
        assertEquals("tooLarge", assertThrows(ImportStream.Failure.class, () -> copy(input, ImportStream.MAX + 1)).code);
        assertClean();
    }

    @Test public void cancellationBetweenReadsUnlinksThePartialCopy() {
        AtomicBoolean cancelled = new AtomicBoolean();
        InputStream input = new ByteArrayInputStream(new byte[ImportStream.BUFFER * 2]) {
            @Override public synchronized int read(byte[] bytes, int offset, int len) {
                cancelled.set(true);
                return super.read(bytes, offset, len);
            }
        };
        ImportStream.Failure error = assertThrows(ImportStream.Failure.class,
            () -> ImportStream.stage(cache.getRoot(), input, -1, cancelled::get));
        assertEquals("incomplete", error.code);
        assertClean();
    }

    @Test public void providerCrashAndZeroReadDoNotCommitOrLoop() {
        InputStream input = new InputStream() {
            int calls;
            @Override public int read() { throw new AssertionError(); }
            @Override public int read(byte[] bytes) throws IOException {
                if (calls++ == 0) return 7;
                throw new IOException("provider failure");
            }
        };
        assertThrows(IOException.class, () -> copy(input, -1));
        assertThrows(ImportStream.Failure.class, () -> copy(new ByteArrayInputStream(new byte[0]) {
            @Override public int read(byte[] b) { return 0; }
        }, -1));
        assertClean();
    }

    @Test public void chunkFallbackOnlyReturnsExactBoundedParts() throws Exception {
        byte[] payload = new byte[ImportStream.CHUNK * 2 + 11];
        new Random(43).nextBytes(payload);
        File target = copy(new ByteArrayInputStream(payload), payload.length);
        for (int offset = 0; offset < payload.length; offset += ImportStream.CHUNK) {
            byte[] expected = Arrays.copyOfRange(payload, offset, Math.min(offset + ImportStream.CHUNK, payload.length));
            assertArrayEquals(expected, ImportStream.chunk(target, offset));
        }
        for (long offset : new long[]{-1, 1, ImportStream.CHUNK * 3L, Long.MAX_VALUE}) {
            assertThrows(ImportStream.Failure.class, () -> ImportStream.chunk(target, offset));
        }
    }

    @Test public void interruptedImportSweepLeavesAllOtherFilesAlone() throws Exception {
        File target = copy(new ByteArrayInputStream(new byte[]{1,2,3}), 3);
        File unrelated = new File(target.getParentFile(), "other.bin");
        assertTrue(unrelated.createNewFile());
        File elsewhere = cache.newFile(target.getName());
        ImportStream.clearInterrupted(cache.getRoot());
        assertFalse(target.exists());
        assertTrue(elsewhere.exists());
        assertTrue(unrelated.exists());
    }

    @Test public void displayNameAndMimeAreUntrustedHints() {
        assertEquals("document.pdf", ImportStream.name(null, "application/pdf"));
        assertEquals("a_b_c_d_e.pdf", ImportStream.name("  a/b\\c\nd\u202ee.pdf  ", ""));
        assertEquals("رسالة.pdf", ImportStream.name("رسالة.pdf", ""));
        String value = ImportStream.name("a".repeat(1030)+".pdf", "");
        assertEquals(1024, value.length());
        assertTrue(value.endsWith(".pdf"));
        assertEquals("application/pdf", ImportStream.mime(" APPLICATION/PDF; charset=UTF-8"));
        assertEquals("application/octet-stream", ImportStream.mime("invalid\nvalue/other"));
        assertEquals("application/octet-stream", ImportStream.mime(null));
    }
}
