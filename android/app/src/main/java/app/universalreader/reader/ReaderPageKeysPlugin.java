package app.universalreader.reader;

import android.os.SystemClock;
import android.view.KeyEvent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Activity-scoped only. No persistent listener, accessibility service or
 * privileged APIs. Bridge calls and physical dispatch meet on the UI thread.
 */
@CapacitorPlugin(name = "ReaderPageKeys")
public class ReaderPageKeysPlugin extends Plugin {
    private final PageKeyRouter router = new PageKeyRouter();
    private boolean resumed;
    private long sequence;

    @Override protected void handleOnResume() { resumed = true; }
    @Override protected void handleOnPause() { resumed = false; lostFocus(); }
    @Override protected void handleOnDestroy() {
        resumed = false;
        lostFocus();
        router.stop(router.session());
    }
    void lostFocus() { router.lostFocus(); }

    @PluginMethod public void activate(PluginCall call) {
        int id = call.getInt("session", 0);
        boolean learn = call.getBoolean("learn", false);
        boolean side = call.getBoolean("sideButtons", false);
        boolean volume = call.getBoolean("volumeButtons", false);
        int prev = call.getInt("previousKey", 0);
        int next = call.getInt("nextKey", 0);
        if (id <= 0 || (prev != 0 && (!PageKeyRouter.validSideBinding(prev) || prev == next)) ||
                (next != 0 && !PageKeyRouter.validSideBinding(next))) {
            call.reject("Invalid page-key mapping");
            return;
        }
        getActivity().runOnUiThread(() -> {
            router.start(id, learn, side, volume, prev, next, SystemClock.uptimeMillis());
            call.resolve();
        });
    }

    @PluginMethod public void deactivate(PluginCall call) {
        int id = call.getInt("session", 0);
        getActivity().runOnUiThread(() -> {
            router.stop(id);
            call.resolve();
        });
    }

    boolean listening() { return resumed && router.session() != 0 && hasListeners("pageKey"); }

    boolean dispatch(KeyEvent key) {
        if (!resumed) return false;
        int session = router.session();
        if (session != 0 && !listening()) router.stop(session);
        boolean ignore = !key.hasNoModifiers() || key.isCanceled() ||
            (key.getFlags() & (KeyEvent.FLAG_SOFT_KEYBOARD | KeyEvent.FLAG_EDITOR_ACTION)) != 0;
        PageKeyRouter.Result result = router.dispatch(key.getAction(), key.getKeyCode(),
            key.getScanCode(), key.getDeviceId(), key.getDownTime(), key.getEventTime(),
            key.getRepeatCount(), ignore, key.isSystem());
        if (result == PageKeyRouter.Result.PASS || result == PageKeyRouter.Result.CONSUME) {
            return result.consume;
        }
        JSObject data = new JSObject();
        data.put("session", session);
        data.put("sequence", ++sequence);
        if (result == PageKeyRouter.Result.PREVIOUS || result == PageKeyRouter.Result.NEXT) {
            data.put("step", result == PageKeyRouter.Result.PREVIOUS ? -1 : 1);
        } else {
            router.stop(session);  // one event only, even if JS is delayed
            data.put("keyCode", key.getKeyCode());
            data.put("scanCode", key.getScanCode());
            data.put("name", KeyEvent.keyCodeToString(key.getKeyCode()));
        }
        notifyListeners("pageKey", data, false);
        return result.consume;
    }
}
