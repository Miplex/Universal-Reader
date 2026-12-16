package app.universalreader.reader;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.Random;

/**
 * Optional Java 21 host check of bounded native staging, not a phone, PDF
 * parser, Android provider, WebView or process RSS benchmark. From repo root:
 *
 * out=$(mktemp -d)
 * javac -d "$out" android/app/src/main/java/app/universalreader/reader/ImportStream.java tests/android/ImportHeapCheck.java
 * java -Xmx16m -cp "$out" app.universalreader.reader.ImportHeapCheck
 *
 * Uses up to 256 MiB of temporary storage at a time. Requires 768 MiB free.
 */
public final class ImportHeapCheck {
    private static final class Source extends InputStream {
        private long left;
        int max;
        final MessageDigest digest;
        final Random bytes = new Random(113);

        Source(long n) throws NoSuchAlgorithmException {
            left = n;
            digest = MessageDigest.getInstance("SHA-256");
        }

        @Override public int read() { throw new AssertionError("Expected buffered InputStream.read"); }

        @Override public int read(byte[] target) {
            if (left <= 0) return -1;
            max = Math.max(max, target.length);
            int n = (int)Math.min(left, target.length);
            bytes.nextBytes(target);
            digest.update(target, 0, n);
            left -= n;
            return n;
        }
    }

    private static void verify(File cache) throws Exception {
        long max = ImportStream.MAX;
        if (cache.getUsableSpace() < 3 * max) throw new IOException("Not enough headroom");
        System.out.println("VM max heap: " + Runtime.getRuntime().maxMemory());
        Source source = new Source(max);
        File copy = ImportStream.stage(cache, source, -1, () -> false);
        try (DigestInputStream in = new DigestInputStream(new FileInputStream(copy), MessageDigest.getInstance("SHA-256"))) {
            long bytesRead = in.transferTo(OutputStream.nullOutputStream());
            byte[] expected = source.digest.digest(), actual = in.getMessageDigest().digest();
            if (!Arrays.equals(expected, actual) || bytesRead != max || source.max > 65536) throw new AssertionError();
            System.out.println("Unknown size " + bytesRead + " bytes matched SHA256 " +
                HexFormat.of().formatHex(actual) + ", max input request " + source.max);
        } finally { Files.deleteIfExists(copy.toPath()); }

        Source tooLarge = new Source(max + 1);
        try {
            ImportStream.stage(cache, tooLarge, -1, () -> false);
            throw new AssertionError("Accepted oversized unknown stream");
        } catch (ImportStream.Failure e) {
            if (!"tooLarge".equals(e.code)) throw e;
            if (new File(cache, ImportStream.DIRECTORY).list().length != 0) throw new AssertionError("Partial copy left");
            System.out.println("Unknown size " + (max + 1) + " rejected " + e.code + ", no stage files left");
        }
    }

    public static void main(String[] args) throws Exception {
        File cache = Files.createTempDirectory("reader-heap-").toFile();
        try { verify(cache); }
        finally {
            ImportStream.clearInterrupted(cache);
            Files.deleteIfExists(cache.toPath().resolve(ImportStream.DIRECTORY));
            Files.deleteIfExists(cache.toPath());
        }
    }
}
