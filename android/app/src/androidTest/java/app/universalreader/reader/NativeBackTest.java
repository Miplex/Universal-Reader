package app.universalreader.reader;

import android.os.SystemClock;
import android.view.KeyEvent;
import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

/**
 * Run on unlocked phone and tablet AVDs with a recent System WebView.
 * No mock bridge or history mutation: click real app controls, send native
 * Back keys, and read the resulting DOM and Android activity lifecycle.
 */
@RunWith(AndroidJUnit4.class)
public class NativeBackTest {
    private static final String HOME = "nav a[href='#home'][aria-current='page']";
    private static final String LIBRARY = "nav a[href='#library'][aria-current='page']";
    private static final String NOTICE = ".back-notice[role='status']";

    private static String evaluate(ActivityScenario<MainActivity> app, String js)
            throws InterruptedException {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> answer = new AtomicReference<>();
        app.onActivity(a -> a.getBridge().getWebView().evaluateJavascript(js, result -> {
            answer.set(result);
            done.countDown();
        }));
        assertTrue("WebView did not respond: " + js, done.await(3, TimeUnit.SECONDS));
        return answer.get();
    }

    private static void awaitSelector(ActivityScenario<MainActivity> app, String selector,
                                      boolean present) throws InterruptedException {
        final long deadline = SystemClock.elapsedRealtime() + 15_000;
        do {
            String result = evaluate(app, "Boolean(document.querySelector(\"" + selector + "\"))");
            if (Boolean.toString(present).equals(result)) return;
            SystemClock.sleep(40);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Expected " + selector + " present=" + present);
    }

    private static void click(ActivityScenario<MainActivity> app, String selector)
            throws InterruptedException {
        awaitSelector(app, selector, true);
        assertEquals("true", evaluate(app, "(() => { const el = document.querySelector(\"" +
                selector + "\"); if (!el || el.disabled) return false; el.click(); return true })()"));
    }

    private static void back() {
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
    }

    @Test
    public void eachBackDismissesOneLayerThenReturnsToPreviousSection() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitSelector(app, HOME, true);
            click(app, "nav a[href='#library']");
            click(app, "[data-testid='backup-menu']:enabled");
            awaitSelector(app, "dialog.ur-lib-dialog[open]", true);
            back();
            awaitSelector(app, "dialog.ur-lib-dialog[open]", false);
            awaitSelector(app, LIBRARY, true);
            click(app, "nav a[href='#settings']");
            awaitSelector(app, "[data-testid='app-language']", true);
            back();
            awaitSelector(app, LIBRARY, true);
            back();
            awaitSelector(app, HOME, true);
            awaitSelector(app, NOTICE, false);
            assertEquals(Lifecycle.State.RESUMED, app.getState());
        }
    }

    @Test
    public void homeRequiresTwoBackPressesInsideConfirmationWindow() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            awaitSelector(app, HOME, true);
            back();
            awaitSelector(app, NOTICE, true);
            SystemClock.sleep(2_150);
            awaitSelector(app, NOTICE, false);
            assertEquals(Lifecycle.State.RESUMED, app.getState());
            back();
            awaitSelector(app, NOTICE, true);
            back();
            final long deadline = SystemClock.elapsedRealtime() + 5_000;
            while (app.getState() != Lifecycle.State.DESTROYED &&
                    SystemClock.elapsedRealtime() < deadline) SystemClock.sleep(40);
            assertEquals("Second Back should finish the activity",
                    Lifecycle.State.DESTROYED, app.getState());
        }
    }
}
