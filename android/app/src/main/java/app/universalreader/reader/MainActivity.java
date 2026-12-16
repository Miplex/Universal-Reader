package app.universalreader.reader;

import android.os.Bundle;
import android.view.KeyEvent;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReaderBackupPlugin.class);
        registerPlugin(ReaderImportPlugin.class);
        registerPlugin(ReaderPageKeysPlugin.class);
        // Capacitor App owns AndroidX Back dispatch. Do not also pop WebView
        // history here: React must dismiss the topmost active layer first.
        super.onCreate(savedInstanceState);
    }

    private ReaderPageKeysPlugin pageKeys() {
        PluginHandle handle = getBridge() == null ? null : getBridge().getPlugin("ReaderPageKeys");
        return handle != null && handle.getInstance() instanceof ReaderPageKeysPlugin
            ? (ReaderPageKeysPlugin)handle.getInstance() : null;
    }

    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        ReaderPageKeysPlugin keys = hasWindowFocus() ? pageKeys() : null;
        // Consume before WebView can turn the very same press into keydown.
        if (keys != null && keys.dispatch(event)) return true;
        return super.dispatchKeyEvent(event);
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        ReaderPageKeysPlugin keys = !focused ? pageKeys() : null;
        if (keys != null) keys.lostFocus();
    }
}
