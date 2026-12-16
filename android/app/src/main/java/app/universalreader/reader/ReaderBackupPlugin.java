package app.universalreader.reader;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(name = "ReaderBackup")
public class ReaderBackupPlugin extends Plugin {
    private final AtomicBoolean busy = new AtomicBoolean();
    private final ExecutorService disk = Executors.newSingleThreadExecutor();
    private BackupStream stream; // owned by disk

    @PluginMethod
    public void begin(PluginCall call) {
        String name = call.getString("name", "");
        long size = call.getData().optLong("size", -1);
        // Diagnostics are one exact JSON destination, not a general file writer.
        boolean diagnostics = BackupStream.isDiagnostics(name, size);
        if ((!diagnostics && !name.matches("(?i)[^/\\\\\\p{Cntrl}]{1,150}\\.uread")) || size < 1 || size > BackupStream.MAX) {
            call.reject("invalidBackup"); return;
        }
        if (!busy.compareAndSet(false, true)) { call.reject("busy"); return; }
        Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(diagnostics ? "application/json" : "application/octet-stream")
            .putExtra(Intent.EXTRA_TITLE, name);
        try { startActivityForResult(call, pick, "destination"); }
        catch (RuntimeException error) { busy.set(false); call.reject("picker"); }
    }

    @ActivityCallback
    private void destination(PluginCall call, ActivityResult result) {
        if (call == null || disk.isShutdown() || !busy.get()) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            busy.set(false);
            JSObject status = new JSObject();
            status.put("cancelled", true);
            call.resolve(status);
            return;
        }
        Intent intent = result.getData();
        Uri target = intent == null ? null : intent.getData();
        if (target == null || !"content".equals(target.getScheme())) {
            busy.set(false); call.reject("destination"); return;
        }
        disk.execute(() -> {
            try {
                OutputStream output = getContext().getContentResolver().openOutputStream(target, "wt");
                stream = new BackupStream(output, call.getData().optLong("size", -1));
                JSObject status = new JSObject();
                status.put("cancelled", false);
                call.resolve(status);
            } catch (Exception error) { reset(); call.reject("open"); }
        });
    }

    @PluginMethod
    public void write(PluginCall call) {
        disk.execute(() -> {
            if (stream == null) { call.reject("closed"); return; }
            String data = call.getString("data", "");
            try {
                if (data.length() > BackupStream.CHUNK / 3 * 4) throw new IllegalArgumentException();
                stream.write(call.getData().optLong("offset", -1), Base64.decode(data, Base64.NO_WRAP));
                call.resolve();
            } catch (Exception error) { reset(); call.reject("write"); }
        });
    }

    @PluginMethod
    public void finish(PluginCall call) {
        disk.execute(() -> {
            if (stream == null) { call.reject("closed"); return; }
            try { stream.finish(); reset(); call.resolve(); }
            catch (Exception error) { reset(); call.reject("incomplete"); }
        });
    }

    @PluginMethod
    public void abort(PluginCall call) {
        disk.execute(() -> { if (stream != null) reset(); call.resolve(); });
    }

    private void reset() {
        if (stream != null) stream.abort();
        stream = null;
        busy.set(false);
    }

    @Override
    protected void handleOnDestroy() {
        disk.execute(this::reset);
        disk.shutdown();
    }
}
