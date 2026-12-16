package app.universalreader.reader;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.SdkSuppress;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Collections;
import java.util.UUID;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

/** Controlled provider via API 29+ ContentResolver.wrap. Not a test of the OEM picker UI. */
@RunWith(AndroidJUnit4.class)
@SdkSuppress(minSdkVersion = 29)
public class NativeImportTest {
    private static final Uri ONE = Uri.parse("content://reader.fixture/document/opaque%3A123");
    private static final Uri TWO = Uri.parse("content://reader.fixture/document/other");
    private static final byte[] PAYLOAD = "%PDF-1.7\n".getBytes(StandardCharsets.UTF_8);
    private File cache;
    Fixture provider; // The opt-in API 30 simulation must register this same provider for metadata.
    private ReaderImportPlugin.Session session;

    @Before public void setup() throws Exception {
        cache = new File(InstrumentationRegistry.getInstrumentation().getTargetContext().getCacheDir(),
            "test-import-" + UUID.randomUUID());
        assertTrue(cache.mkdir());
        provider = new Fixture();
        provider.source = new File(cache, "provider.bin");
        try (FileOutputStream out = new FileOutputStream(provider.source)) {
            out.write(new byte[]{ 0, 1, 2 });
            out.write(PAYLOAD);
            out.write(3);
        }
        session = new ReaderImportPlugin.Session(Collections.singletonList(ONE));
    }

    @After public void cleanup() {
        if (session != null) session.discard();
        if (provider != null && provider.source != null) provider.source.delete();
        if (cache != null) {
            new File(cache, ImportStream.DIRECTORY).delete();
            cache.delete();
        }
    }

    @Test public void openableReadOnlyPickerAndOrderedClipData() throws Exception {
        Intent pick = ReaderImportPlugin.pickerIntent();
        assertEquals(Intent.ACTION_OPEN_DOCUMENT, pick.getAction());
        assertTrue(pick.hasCategory(Intent.CATEGORY_OPENABLE));
        assertEquals("*/*", pick.getType());
        assertTrue(pick.getBooleanExtra(Intent.EXTRA_ALLOW_MULTIPLE, false));
        assertEquals(Intent.FLAG_GRANT_READ_URI_PERMISSION, pick.getFlags());
        Intent selected = new Intent().setData(ONE);
        assertEquals(Collections.singletonList(ONE), ReaderImportPlugin.selection(selected));
        ClipData clip = ClipData.newRawUri("one", ONE);
        clip.addItem(new ClipData.Item(TWO));
        selected.setClipData(clip);
        assertEquals(Arrays.asList(ONE, TWO), ReaderImportPlugin.selection(selected));
        assertThrows(ImportStream.Failure.class, () -> ReaderImportPlugin.selection(new Intent()));
    }

    @Test public void readsOnlyProviderSliceOnceAndDeletesOnlyPrivateCopy() throws Exception {
        JSObject meta = session.stage(ContentResolver.wrap(provider), cache, 0);
        assertEquals("application/octet-stream", meta.getString("mime"));
        assertEquals("Материал.pdf", meta.getString("name"));
        assertEquals(PAYLOAD.length, meta.getInt("size"));
        assertEquals(1, provider.opens);
        assertArrayEquals(PAYLOAD, ImportStream.chunk(session.file, 0));
        File copy = session.file;
        assertEquals(new File(cache, ImportStream.DIRECTORY), copy.getParentFile());
        assertFalse(meta.toString().contains("content:"));
        assertTrue(session.discard());
        assertFalse(copy.exists());
        assertTrue(provider.source.exists());
    }

    @Test public void missingMetadataDoesNotBlockReadableProvider() throws Exception {
        provider.metadata = false;
        JSObject meta = session.stage(ContentResolver.wrap(provider), cache, 0);
        assertEquals("document", meta.getString("name"));
        assertEquals("application/octet-stream", meta.getString("mime"));
        assertArrayEquals(PAYLOAD, ImportStream.chunk(session.file, 0));
    }

    @Test public void invalidSchemeDeniedAndClosedSelectionsDoNotStage() {
        ContentResolver resolver = ContentResolver.wrap(provider);
        ReaderImportPlugin.Session invalid = new ReaderImportPlugin.Session(
            Collections.singletonList(Uri.fromFile(provider.source)));
        assertThrows(ImportStream.Failure.class, () -> invalid.stage(resolver, cache, 0));
        assertThrows(ImportStream.Failure.class, () -> session.stage(resolver, cache, 1));
        assertEquals(0, provider.opens);
        provider.deny = true;
        assertThrows(SecurityException.class, () -> session.stage(resolver, cache, 0));
        session.interrupt();
        assertThrows(ImportStream.Failure.class, () -> session.stage(resolver, cache, 0));
        assertNull(session.file);
    }

    static final class Fixture extends ContentProvider {
        File source;
        boolean metadata = true, deny;
        int opens;
        @Override public boolean onCreate() { return true; }
        @Override public String getType(Uri uri) { return metadata ? "application/octet-stream" : null; }
        @Override public Cursor query(Uri uri, String[] projection, String selection, String[] args, String order) {
            if (!metadata) return null;
            MatrixCursor result = new MatrixCursor(new String[]{OpenableColumns.SIZE, OpenableColumns.DISPLAY_NAME});
            result.addRow(new Object[]{PAYLOAD.length, "Материал.pdf"});
            return result;
        }
        @Override public AssetFileDescriptor openAssetFile(Uri uri, String mode) throws FileNotFoundException {
            if (deny) throw new SecurityException();
            assertEquals(ONE, uri);
            assertEquals("r", mode);
            opens++;
            return new AssetFileDescriptor(ParcelFileDescriptor.open(source, ParcelFileDescriptor.MODE_READ_ONLY),
                3, PAYLOAD.length);
        }
        @Override public Uri insert(Uri uri, ContentValues values) { throw new AssertionError(); }
        @Override public int update(Uri uri, ContentValues values, String w, String[] args) { throw new AssertionError(); }
        @Override public int delete(Uri uri, String w, String[] args) { throw new AssertionError(); }
    }
}
