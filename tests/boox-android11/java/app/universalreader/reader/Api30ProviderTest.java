package app.universalreader.reader;

import android.os.Build;
import org.junit.Before;
import org.robolectric.shadows.ShadowContentResolver;

import static org.junit.Assert.assertEquals;

/**
 * Robolectric intercepts getType/query and looks up the authority in its own
 * registry even for ContentResolver.wrap. Bind the same Android instrumented
 * test fixture there; the four inherited scenarios and assertions stay intact.
 */
public final class Api30ProviderTest extends NativeImportTest {
    @Before public void bindMetadata() {
        assertEquals(30, Build.VERSION.SDK_INT);
        ShadowContentResolver.registerProviderInternal("reader.fixture", provider);
    }
}
