package app.universalreader.reader;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.junit.Test;
import static org.junit.Assert.*;

public class BackupStreamTest {
    @Test public void diagnosticExportHasFixedNameAndSizeBound() {
        String name = "reader-import-diagnostics.json";
        assertTrue(BackupStream.isDiagnostics(name, 10));
        assertTrue(BackupStream.isDiagnostics(name, BackupStream.CHUNK));
        assertFalse(BackupStream.isDiagnostics(name, 0));
        assertFalse(BackupStream.isDiagnostics(name, BackupStream.CHUNK + 1));
        assertFalse(BackupStream.isDiagnostics("../" + name, 10));
        assertFalse(BackupStream.isDiagnostics("other.json", 10));
    }

    @Test public void roundTripAndTerminalState() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        BackupStream sink = new BackupStream(bytes, 5);
        sink.write(0, new byte[]{ 1, 2 });
        sink.write(2, new byte[]{ 3, 4, 5 });
        sink.finish();
        assertArrayEquals(new byte[]{ 1, 2, 3, 4, 5 }, bytes.toByteArray());
        assertThrows(IOException.class, sink::finish);
        assertThrows(IOException.class, () -> sink.write(5, new byte[]{ 1 }));
    }
    @Test public void rejectsInvalidLengthsAndOffsets() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        assertThrows(IllegalArgumentException.class, () -> new BackupStream(bytes, 0));
        assertThrows(IllegalArgumentException.class, () -> new BackupStream(bytes, BackupStream.MAX+1));
        BackupStream sink = new BackupStream(bytes, 1);
        assertThrows(IOException.class, () -> sink.write(1, new byte[]{ 1 }));
        assertThrows(IOException.class, () -> sink.write(0, new byte[]{ 1, 2 }));
        assertThrows(IOException.class, () -> sink.write(0, new byte[0]));
        assertThrows(IOException.class, sink::finish);
        assertEquals(0, bytes.size());
    }
    @Test public void abortIsIdempotentAndClosedIsTerminal() throws Exception {
        BackupStream sink = new BackupStream(new ByteArrayOutputStream(), BackupStream.MAX);
        assertThrows(IOException.class, () -> sink.write(0, new byte[BackupStream.CHUNK+1]));
        sink.abort(); sink.abort();
        assertThrows(IOException.class, sink::finish);
    }
    @Test public void fileProviderFailuresAreNotReportedAsSuccess() throws Exception {
        BackupStream sink = new BackupStream(new ByteArrayOutputStream() {
            @Override public void close() throws IOException { throw new IOException(); }
        }, 1);
        sink.write(0, new byte[]{ 1 });
        assertThrows(IOException.class, sink::finish);
    }
}
