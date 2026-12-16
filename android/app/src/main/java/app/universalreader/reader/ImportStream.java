package app.universalreader.reader;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.Locale;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;

/** Bounded, non-seeking provider input. Only the private copy is ever seekable. */
final class ImportStream {
    static final long MAX = 256L * 1024 * 1024; // Largest accepted format (PDF).
    static final int BUFFER = 64 * 1024;
    static final int CHUNK = 192 * 1024;
    static final String DIRECTORY = "reader-import";
    private static final Pattern GENERATED = Pattern.compile("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\\.bin");

    static final class Failure extends IOException {
        final String code;
        Failure(String code) { super(code); this.code = code; }
    }

    static String mime(String raw) {
        String value = raw == null ? "" : raw.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return value.matches("[a-z0-9][a-z0-9.+_-]{0,63}/[a-z0-9][a-z0-9.+_-]{0,127}")
            ? value : "application/octet-stream";
    }

    /** Display metadata only. Never used as part of a native path or URL. */
    static String name(String raw, String mime) {
        String value = raw == null ? "" : raw.replaceAll("[/\\\\\\p{Cntrl}\\u202a-\\u202e\\u2066-\\u2069]", "_").trim();
        if (value.isEmpty() || ".".equals(value) || "..".equals(value)) {
            return "application/pdf".equals(mime) ? "document.pdf" : "document";
        }
        if (value.length() <= 1024) return value;
        int start = value.length() - 1024;
        if (Character.isLowSurrogate(value.charAt(start))) start++;
        return value.substring(start); // Retain the extension.
    }

    static File stage(File cache, InputStream input, long expected, BooleanSupplier cancelled) throws IOException {
        if (expected > MAX) throw new Failure("tooLarge");
        if (input == null) throw new Failure("read");
        if (cancelled.getAsBoolean()) throw new Failure("incomplete");
        File dir = new File(cache, DIRECTORY);
        if (!dir.isDirectory() && !dir.mkdir()) throw new Failure("read");
        long available = dir.getUsableSpace();
        if (available > 0 && expected > available) throw new Failure("quota");
        File target = new File(dir, UUID.randomUUID() + ".bin");
        if (!target.createNewFile()) throw new Failure("read");
        boolean complete = false;
        try {
            byte[] buffer = new byte[BUFFER];
            long written = 0;
            try (FileOutputStream out = new FileOutputStream(target)) {
                while (true) {
                    if (cancelled.getAsBoolean()) throw new Failure("incomplete");
                    int count = input.read(buffer);
                    if (count < 0) break;
                    if (count == 0) throw new Failure("read"); // Never spin on a broken provider.
                    written += count;
                    if (written > MAX) throw new Failure("tooLarge");
                    if (expected > 0 && written > expected) throw new Failure("incomplete");
                    out.write(buffer, 0, count);
                }
            }
            // Some providers have no size column, or use 0 for an unknown size.
            if (cancelled.getAsBoolean()) throw new Failure("incomplete");
            if (written == 0) throw new Failure("empty");
            if ((expected > 0 && expected != written) || target.length() != written) throw new Failure("incomplete");
            complete = true;
            return target;
        } finally {
            if (!complete) target.delete();
        }
    }

    static byte[] chunk(File file, long offset) throws IOException {
        long remaining = file.length() - offset;
        if (offset < 0 || offset % CHUNK != 0 || remaining <= 0 || remaining > MAX) throw new Failure("transfer");
        byte[] bytes = new byte[(int)Math.min(CHUNK, remaining)];
        try (RandomAccessFile raf = new RandomAccessFile(file, "r")) {
            raf.seek(offset);
            raf.readFully(bytes);
        }
        return bytes;
    }

    /** Called once on process startup for interrupted copies. Never walk other cache content. */
    static void clearInterrupted(File cache) {
        File[] copies = new File(cache, DIRECTORY).listFiles();
        if (copies == null) return;
        for (File copy : copies) {
            if (GENERATED.matcher(copy.getName()).matches() && copy.isFile()) copy.delete();
        }
    }
}
