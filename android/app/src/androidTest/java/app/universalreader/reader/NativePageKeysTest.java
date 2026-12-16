package app.universalreader.reader;

import android.os.SystemClock;
import android.view.KeyEvent;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

import static org.junit.Assert.*;

/**
 * Disposable unlocked test profile only. Exercise the installed APK, actual
 * plugin and actual WebView. Programmatically dispatched Android keys cannot
 * establish the mapping of a particular device's physical switches.
 */
@RunWith(AndroidJUnit4.class)
public class NativePageKeysTest {
    private static String evaluate(ActivityScenario<MainActivity> app, String js) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        app.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, value -> {
            result.set(value);
            done.countDown();
        }));
        assertTrue("WebView timeout", done.await(5, TimeUnit.SECONDS));
        return result.get();
    }

    private static void until(ActivityScenario<MainActivity> app, String js) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 15_000;
        do {
            if ("true".equals(evaluate(app, "Boolean(" + js + ")"))) return;
            SystemClock.sleep(40);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("DOM state not reached: " + js);
    }

    private static void click(ActivityScenario<MainActivity> app, String selector) throws Exception {
        String el = "document.querySelector(\"" + selector + "\")";
        until(app, el);
        evaluate(app, el + ".click()");
    }

    private static void awaitListening(ActivityScenario<MainActivity> app, boolean expected) {
        long deadline = SystemClock.elapsedRealtime() + 8_000;
        AtomicBoolean ready = new AtomicBoolean();
        do {
            app.onActivity(activity -> {
                ReaderPageKeysPlugin keys = (ReaderPageKeysPlugin)activity.getBridge()
                        .getPlugin("ReaderPageKeys").getInstance();
                ready.set(activity.hasWindowFocus() && keys.listening() == expected);
            });
            if (ready.get()) return;
            SystemClock.sleep(30);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Expected native key listener = " + expected);
    }

    private static void press(ActivityScenario<MainActivity> app, int code, int scan) {
        app.onActivity(activity -> {
            long now = SystemClock.uptimeMillis();
            assertTrue(activity.dispatchKeyEvent(new KeyEvent(now, now,
                KeyEvent.ACTION_DOWN, code, 0, 0, 1, scan)));
            assertTrue(activity.dispatchKeyEvent(new KeyEvent(now, now,
                KeyEvent.ACTION_UP, code, 0, 0, 1, scan)));
        });
    }

    @Test public void cancelLearningWithBackThenCaptureActualDeliveredCodeAndScan() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            click(app, "nav a[href='#settings']");
            click(app, "[data-appearance=reading]");
            String panel = "[data-testid=reader-physical-buttons]";
            String configure = panel + " .ap-actions button:first-child";
            until(app, "document.querySelector('" + panel + "')");
            assertEquals("Use a clean test profile", "null", evaluate(app, "localStorage.getItem('ur.page-keys.v1')"));
            click(app, configure);
            awaitListening(app, true);
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            awaitListening(app, false);
            until(app, "document.querySelector('" + panel + "')");
            click(app, configure);
            awaitListening(app, true);
            press(app, KeyEvent.KEYCODE_F6, 209);
            until(app, "document.querySelector('" + panel + " [role=status]')?.textContent.includes('209')");
            assertEquals("136", evaluate(app, "JSON.parse(localStorage.getItem('ur.page-keys.v1')).previousKey"));
            awaitListening(app, false);
            click(app, panel + " .ap-actions:last-child button");
        }
    }

    @Test public void realReaderTurnsOnceAndStopsListeningOverSearchAndInLibrary() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            click(app, "nav a[href='#library']");
            awaitListening(app, false);
            until(app, "document.querySelector('[data-testid=import-files]')");
            assertEquals("Use a clean test profile", "0",
                evaluate(app, "document.querySelectorAll('[data-testid=book-card]').length"));
            // Exercise the existing import pipeline without touching personal storage or SAF.
            evaluate(app, "(() => {const d=new DataTransfer();d.items.add(new File([" +
                "'Universal Reader key fixture. Long flowing paragraph. '.repeat(800)]," +
                "'reader-keys-test.txt',{type:'text/plain'}));" +
                "const p=document.querySelector('[data-testid=import-files]');p.files=d.files;" +
                "p.dispatchEvent(new Event('change',{bubbles:true}))})()");
            click(app, "[data-book-status=ready] [data-testid=book-open]");
            until(app, "document.querySelector('.flow-scroll')?.scrollHeight > 0 && " +
                "document.querySelector('.reader-article')?.textContent.includes('key fixture')");
            awaitListening(app, true);
            evaluate(app, "window.pageKeyDomCount=0;window.addEventListener('keydown'," +
                    "e=>{if(e.key==='PageDown')window.pageKeyDomCount++})");
            press(app, KeyEvent.KEYCODE_PAGE_DOWN, 109);
            until(app, "document.querySelector('.flow-scroll').scrollTop > 0");
            assertEquals("0", evaluate(app, "window.pageKeyDomCount"));
            assertEquals("true", evaluate(app, "document.querySelector('.flow-scroll').scrollTop <= " +
                "document.querySelector('.flow-scroll').clientHeight + 2"));
            click(app, "[data-testid=reader-search]");
            awaitListening(app, false);
            click(app, "[data-testid=reader-panel-close]");
            awaitListening(app, true);
            press(app, KeyEvent.KEYCODE_PAGE_UP, 104);
            until(app, "document.querySelector('.flow-scroll').scrollTop < 2");
            click(app, "[data-testid=reader-close]");
            until(app, "document.querySelector('[data-testid=book-open]')");
            awaitListening(app, false);
        }
    }
}
