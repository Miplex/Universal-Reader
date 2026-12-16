package app.universalreader.reader;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.provider.OpenableColumns;
import android.system.ErrnoException;
import android.system.OsConstants;
import android.util.Base64;
import android.webkit.WebView;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Read-only SAF import. JS may select an index from this picker only, never a URI or path. */
@CapacitorPlugin(name = "ReaderImport")
public class ReaderImportPlugin extends Plugin {
    private static final int MAX_FILES = 128;
    private static final AtomicBoolean initialSweep = new AtomicBoolean();
    private final AtomicBoolean picking = new AtomicBoolean();
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private volatile Session current;

    @Override public void load() {
        if (initialSweep.compareAndSet(false, true)) {
            disk.execute(() -> ImportStream.clearInterrupted(getContext().getCacheDir()));
        }
    }

    static Intent pickerIntent() {
        // Restricting EXTRA_MIME_TYPES hides PDFs from providers that report
        // octet-stream, and books in other supported formats share this button.
        return new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
    }

    static List<Uri> selection(Intent result) throws ImportStream.Failure {
        if (result == null) throw new ImportStream.Failure("read");
        LinkedHashSet<Uri> items = new LinkedHashSet<>();
        ClipData clip = result.getClipData();
        if (clip != null) {
            if (clip.getItemCount() > MAX_FILES) throw new ImportStream.Failure("tooLarge");
            for (int i = 0; i < clip.getItemCount(); i++) items.add(clip.getItemAt(i).getUri());
        }
        if (result.getData() != null) items.add(result.getData());
        if (items.isEmpty()) throw new ImportStream.Failure("read");
        if (items.size() > MAX_FILES) throw new ImportStream.Failure("tooLarge");
        return new ArrayList<>(items);
    }

    @PluginMethod public void pick(PluginCall call) {
        if (current != null || !picking.compareAndSet(false, true)) {
            call.reject("busy", "busy");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try { startActivityForResult(call, pickerIntent(), "selected"); }
            catch (RuntimeException error) {
                picking.set(false);
                reject(call, error, "picker");
            }
        });
    }

    @ActivityCallback
    private void selected(PluginCall call, ActivityResult result) {
        if (disk.isShutdown() || call == null || !picking.get()) return;
        try {
            JSObject answer = new JSObject();
            if (result.getResultCode() == Activity.RESULT_CANCELED) {
                answer.put("cancelled", true);
            } else {
                if (result.getResultCode() != Activity.RESULT_OK) throw new ImportStream.Failure("picker");
                Session session = new Session(selection(result.getData()));
                current = session;
                answer.put("cancelled", false);
                answer.put("session", session.id);
                answer.put("count", session.items.size());
                JSArray schemes = new JSArray();
                for (Uri item : session.items) {
                    String scheme = item == null ? null : item.getScheme();
                    schemes.put("content".equals(scheme) || "file".equals(scheme) ? scheme : "none");
                }
                answer.put("schemes", schemes);
            }
            call.resolve(answer);
        } catch (Exception error) { reject(call, error, "picker"); }
        finally { picking.set(false); }
    }

    /** URI grants are transient. There is no use for them after registration;
     * never persist the URI, request a write grant or take a persistable grant. */
    static final class Session {
        final String id = UUID.randomUUID().toString();
        final List<Uri> items;
        final CancellationSignal cancellation = new CancellationSignal();
        volatile InputStream active;
        volatile boolean closed;
        String reportedType;
        long reportedSize;
        File file; // Serialized on disk, including deletion.
        Session(List<Uri> items) { this.items = items; }

        JSObject stage(ContentResolver resolver, File cache, int index) throws IOException {
            if (closed || index < 0 || index >= items.size()) throw new ImportStream.Failure("incomplete");
            if (file != null) throw new ImportStream.Failure("busy");
            reportedType = null;
            reportedSize = -1;
            Uri uri = items.get(index);
            if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())
                || uri.getAuthority() == null || uri.getAuthority().isEmpty()) {
                throw new ImportStream.Failure("access");
            }

            String displayName = null, mime = null;
            long size = -1;
            try { mime = resolver.getType(uri); } catch (RuntimeException ignored) { /* Optional hint. */ }
            String[] columns = {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            try (Cursor cursor = resolver.query(uri, columns, null, null, null, cancellation)) {
                if (cursor != null && cursor.moveToFirst()) {
                    int nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    int sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE);
                    if (nameIndex >= 0 && !cursor.isNull(nameIndex)) displayName = cursor.getString(nameIndex);
                    if (sizeIndex >= 0 && !cursor.isNull(sizeIndex)) size = cursor.getLong(sizeIndex);
                }
            } catch (RuntimeException ignored) { /* Read may work without query metadata. */ }
            reportedType = ImportStream.mime(mime);
            reportedSize = size;
            if (closed) throw new ImportStream.Failure("incomplete");
            // Handles pipes, non-seekable and offset-backed files. No DATA-column
            // lookup, file:// conversion, path probing or reopening the provider.
            try (AssetFileDescriptor descriptor = resolver.openAssetFileDescriptor(uri, "r", cancellation)) {
                if (descriptor == null) throw new ImportStream.Failure("read");
                if (size <= 0) reportedSize = size = descriptor.getLength();
                try (InputStream input = descriptor.createInputStream()) {
                    active = input;
                    file = ImportStream.stage(cache, input, size, () -> closed);
                } finally { active = null; }
            }
            if (closed) throw new ImportStream.Failure("incomplete");
            JSObject answer = new JSObject();
            answer.put("name", ImportStream.name(displayName, reportedType));
            answer.put("mime", reportedType);
            answer.put("size", file.length());
            answer.put("path", file.getAbsolutePath());
            return answer;
        }

        void interrupt() {
            closed = true;
            // Provider cancellation may itself involve a Binder call. Never
            // wait for it on the activity thread or behind the blocked read.
            new Thread(() -> {
                try { cancellation.cancel(); } catch (RuntimeException ignored) {}
                InputStream input = active;
                if (input != null) try { input.close(); } catch (Exception ignored) {}
            }, "reader-cancel").start();
        }

        boolean discard() {
            if (file != null && !file.delete() && file.exists()) return false;
            file = null;
            return true;
        }
    }

    private Session session(PluginCall call) {
        Session s = current;
        return s != null && !s.closed && s.id.equals(call.getString("session")) ? s : null;
    }

    @PluginMethod public void stage(PluginCall call) {
        disk.execute(() -> {
            Session s = session(call);
            if (s == null) { call.reject("incomplete", "incomplete"); return; }
            try {
                call.resolve(s.stage(getContext().getContentResolver(), getContext().getCacheDir(), call.getInt("index", -1)));
            } catch (Exception error) {
                if (!(error instanceof ImportStream.Failure && "busy".equals(((ImportStream.Failure)error).code))) s.discard();
                reject(call, error, "read", s);
            }
        });
    }

    /** Fallback for a WebView that cannot consume the app's private proxy. */
    @PluginMethod public void chunk(PluginCall call) {
        disk.execute(() -> {
            Session s = session(call);
            if (s == null || s.file == null) { call.reject("incomplete", "incomplete"); return; }
            try {
                byte[] part = ImportStream.chunk(s.file, call.getInt("offset", -1));
                JSObject answer = new JSObject();
                answer.put("data", Base64.encodeToString(part, Base64.NO_WRAP));
                call.resolve(answer);
            } catch (Exception error) { reject(call, error, "transfer"); }
        });
    }

    @PluginMethod public void discard(PluginCall call) {
        disk.execute(() -> {
            Session s = session(call);
            if (s != null && !s.discard()) call.reject("read", "read");
            else call.resolve();
        });
    }

    @PluginMethod public void close(PluginCall call) {
        Session s = session(call);
        if (s == null) { call.resolve(); return; }
        s.interrupt();
        disk.execute(() -> {
            boolean deleted = s.discard();
            if (current == s) current = null;
            if (deleted) call.resolve(); else call.reject("read", "read");
        });
    }

    @Override protected void handleOnDestroy() {
        Session s = current;
        if (s != null) {
            s.interrupt();
            disk.execute(s::discard);
        }
        disk.shutdown();
    }

    @PluginMethod public void getEnvironment(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("manufacturer", Build.MANUFACTURER);
        answer.put("model", Build.MODEL);
        answer.put("sdk", Build.VERSION.SDK_INT);
        answer.put("release", Build.VERSION.RELEASE);
        PackageInfo info = null;
        if (Build.VERSION.SDK_INT >= 26) {
            try { info = WebView.getCurrentWebViewPackage(); } catch (RuntimeException ignored) {}
        }
        answer.put("webViewPackage", info != null && info.packageName != null ? info.packageName : "");
        answer.put("webViewVersion", info != null && info.versionName != null ? info.versionName : "");
        call.resolve(answer);
    }

    private static void reject(PluginCall call, Exception e, String fallback) {
        reject(call, e, fallback, null);
    }

    private static void reject(PluginCall call, Exception e, String fallback, Session s) {
        String code = fallback;
        if (e instanceof ImportStream.Failure) code = ((ImportStream.Failure)e).code;
        else if (e instanceof SecurityException) code = "access";
        for (Throwable cause = e; cause != null; cause = cause.getCause()) {
            if (cause instanceof ErrnoException && ((ErrnoException)cause).errno == OsConstants.ENOSPC) {
                code = "quota"; break;
            }
        }
        // Do not pass raw exception, message, display name or URI to Capacitor logs.
        JSObject details = new JSObject();
        if (s != null) {
            if (s.reportedType != null) details.put("mime", s.reportedType);
            if (s.reportedSize >= 0) details.put("size", s.reportedSize);
        }
        details.put("exception", e.getClass().getSimpleName());
        StringBuilder frames = new StringBuilder();
        for (StackTraceElement frame : e.getStackTrace()) {
            String cls = frame.getClassName();
            if (cls.equals(ImportStream.class.getName()) || cls.equals(ReaderImportPlugin.class.getName())
                || cls.equals(Session.class.getName())) {
                frames.append("    at ").append(frame).append('\n');
                if (frames.length() >= 1024) break;
            }
        }
        details.put("frames", frames.toString());
        call.reject(code, code, details);
    }
}
