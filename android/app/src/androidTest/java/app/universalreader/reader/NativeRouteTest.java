package app.universalreader.reader;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.AndroidProtocolHandler;
import com.getcapacitor.Bridge;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.IOException;
import java.util.Random;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

/** Exercise the installed Capacitor file proxy, separate from the JS fetch simulation. */
@RunWith(AndroidJUnit4.class)
public class NativeRouteTest {
    @Test public void capacitorReadsOnlyTheTemporaryCopyWhileItExists() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        byte[] document = new byte[ImportStream.CHUNK * 2 + 7];
        new Random(111).nextBytes(document);
        File staged = ImportStream.stage(context.getCacheDir(), new ByteArrayInputStream(document),
            document.length, () -> false);
        AndroidProtocolHandler handler = new AndroidProtocolHandler(context);
        String requestPath = Bridge.CAPACITOR_FILE_START + staged.getAbsolutePath();
        try (DataInputStream body = new DataInputStream(handler.openProxiedFile(requestPath))) {
            assertTrue(requestPath.startsWith("/_capacitor_file_/"));
            byte[] received = new byte[document.length];
            body.readFully(received);
            assertEquals(-1, body.read());
            assertArrayEquals(document, received);
        } finally {
            assertTrue(staged.delete());
        }
        assertThrows(IOException.class, () -> handler.openProxiedFile(requestPath));
    }
}
