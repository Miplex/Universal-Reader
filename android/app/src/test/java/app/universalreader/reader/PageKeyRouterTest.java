package app.universalreader.reader;

import static android.view.KeyEvent.*;
import static app.universalreader.reader.PageKeyRouter.Result.*;
import static org.junit.Assert.*;

import org.junit.Test;

/** Android key constants are compiled in; this suite has no WebView or device dependency. */
public class PageKeyRouterTest {
    private final PageKeyRouter router = new PageKeyRouter();
    private long now = 10_000;

    private PageKeyRouter.Result press(int code) { return press(code, 0); }

    private PageKeyRouter.Result press(int code, int scan) {
        long start = now++;
        boolean system = code == KEYCODE_VOLUME_UP || code == KEYCODE_VOLUME_DOWN;
        PageKeyRouter.Result result = router.dispatch(ACTION_DOWN, code, scan, 0, start, start, 0, false, system);
        assertEquals(result.consume ? CONSUME : PASS,
            router.dispatch(ACTION_UP, code, scan, 0, start, ++now, 0, false, system));
        return result;
    }

    private PageKeyRouter.Result down(long start, long elapsed, int repeat) {
        return router.dispatch(ACTION_DOWN, KEYCODE_PAGE_DOWN, 109, 1, start, start + elapsed, repeat, false, false);
    }

    @Test public void noReaderOrDisabledIsTransparent() {
        for (int key : new int[]{KEYCODE_PAGE_DOWN, KEYCODE_PAGE_UP, KEYCODE_VOLUME_UP, KEYCODE_VOLUME_DOWN})
            assertEquals(PASS, press(key));
        router.start(1, false, false, false, 0, 0, now);
        assertEquals(PASS, press(KEYCODE_PAGE_DOWN));
        assertEquals(PASS, press(KEYCODE_VOLUME_UP));
    }

    @Test public void pageKeysDefaultOnVolumeRemainsAndroids() {
        router.start(1, false, true, false, 0, 0, now);
        assertEquals(PREVIOUS, press(KEYCODE_PAGE_UP));
        assertEquals(NEXT, press(KEYCODE_PAGE_DOWN));
        assertEquals(PREVIOUS, press(KEYCODE_NAVIGATE_PREVIOUS));
        assertEquals(NEXT, press(KEYCODE_NAVIGATE_NEXT));
        for (int key : new int[]{KEYCODE_DPAD_UP, KEYCODE_DPAD_DOWN, KEYCODE_DPAD_LEFT, KEYCODE_DPAD_RIGHT,
                KEYCODE_VOLUME_UP, KEYCODE_VOLUME_DOWN, KEYCODE_F1, 4197, KEYCODE_UNKNOWN})
            assertEquals(PASS, press(key, 18));
    }

    @Test public void independentVolumeOptInAndScopedDeactivation() {
        router.start(1, false, true, false, 0, 0, now);
        router.start(2, false, false, true, 0, 0, now);
        router.stop(1);
        assertEquals(PASS, press(KEYCODE_PAGE_DOWN));
        assertEquals(PREVIOUS, press(KEYCODE_VOLUME_UP));
        assertEquals(NEXT, press(KEYCODE_VOLUME_DOWN));
        router.stop(2);
        assertEquals(PASS, press(KEYCODE_VOLUME_UP));
        assertEquals(PASS, press(KEYCODE_VOLUME_DOWN));
    }

    @Test public void learningReportsOnlyOptInCandidatesNeverStealsVolume() {
        router.start(1, true, false, false, 0, 0, now);
        assertEquals(DETECT, press(KEYCODE_PAGE_UP));
        assertEquals(DETECT, press(KEYCODE_DPAD_RIGHT));
        assertEquals(DETECT, press(KEYCODE_F6));
        assertEquals(DETECT, press(4921));
        assertEquals(DETECT, press(KEYCODE_UNKNOWN, 209));
        assertEquals(UNSUPPORTED, press(KEYCODE_UNKNOWN));
        assertEquals(VOLUME_DETECTED, press(KEYCODE_VOLUME_UP));
        assertEquals(VOLUME_DETECTED, press(KEYCODE_VOLUME_DOWN));
        now += 15_000;
        assertEquals(PASS, press(KEYCODE_PAGE_DOWN));
        assertEquals(0, router.session());
    }

    @Test public void systemAndTypingKeysNeverLearnOrNavigate() {
        int[] unrelated = {KEYCODE_BACK, KEYCODE_HOME, KEYCODE_POWER, KEYCODE_MENU, KEYCODE_SEARCH, KEYCODE_ENTER,
            KEYCODE_A, KEYCODE_SPACE, KEYCODE_TAB, KEYCODE_MEDIA_NEXT, KEYCODE_CAMERA, KEYCODE_CALL,
            KEYCODE_VOLUME_MUTE, KEYCODE_ESCAPE, KEYCODE_DEL, KEYCODE_APP_SWITCH, KEYCODE_DPAD_CENTER};
        for (boolean learn : new boolean[]{false,true}) {
            router.start(1, learn, true, true, -209, 4999, now);
            for (int code : unrelated) {
                assertFalse(PageKeyRouter.validSideBinding(code));
                assertEquals(PASS, press(code, 209)); // same scan as UNKNOWN, not the same key
            }
            assertEquals(PASS, router.dispatch(ACTION_DOWN, 4999, 0, 1, now, now, 0, false, true));
            assertEquals(PASS, router.dispatch(ACTION_DOWN, KEYCODE_PAGE_DOWN, 0, 1, now, now, 0, true, false));
            assertEquals(PASS, router.dispatch(ACTION_MULTIPLE, KEYCODE_PAGE_DOWN, 0, 1, now, now, 0, false, false));
        }
    }

    @Test public void learnedScansAndVendorCodesMustMatchExactly() {
        router.start(1, false, true, false, -177, 4217, now);
        assertEquals(PASS, press(KEYCODE_PAGE_UP));
        assertEquals(PASS, press(KEYCODE_UNKNOWN, 176));
        assertEquals(PREVIOUS, press(KEYCODE_UNKNOWN, 177));
        assertEquals(PASS, press(KEYCODE_BACK, 177));
        assertEquals(PASS, press(4216));
        assertEquals(NEXT, press(4217));
        assertFalse(PageKeyRouter.validSideBinding(0));
        assertFalse(PageKeyRouter.validSideBinding(-65536));
        assertFalse(PageKeyRouter.validSideBinding(65536));
        assertFalse(PageKeyRouter.validSideBinding(KEYCODE_VOLUME_DOWN));
    }

    @Test public void dpadOnlyWhenLearnedAndReversedPair() {
        router.start(1, false, true, true, KEYCODE_DPAD_RIGHT, KEYCODE_DPAD_LEFT, now);
        assertEquals(PREVIOUS, press(KEYCODE_DPAD_RIGHT));
        assertEquals(NEXT, press(KEYCODE_DPAD_LEFT));
        assertEquals(PASS, press(KEYCODE_DPAD_UP));
        assertEquals(PASS, press(KEYCODE_PAGE_UP));
        assertEquals(NEXT, press(KEYCODE_VOLUME_DOWN));
        router.start(2, false, true, false, KEYCODE_PAGE_DOWN, KEYCODE_PAGE_UP, now);
        assertEquals(PREVIOUS, press(KEYCODE_PAGE_DOWN));
        assertEquals(NEXT, press(KEYCODE_PAGE_UP));
    }

    @Test public void duplicateDownAndHeldRepeatsHaveOneBoundedStream() {
        assertEquals(PASS, down(now, 0, 0));
        router.start(1, false, true, false, 0, 0, now);
        assertEquals(PASS, down(now, 600, 3)); // began before the reader opened
        long start = now + 1000;
        assertEquals(NEXT, down(start, 0, 0));
        assertEquals(CONSUME, down(start, 5, 0));
        assertEquals(CONSUME, down(start + 12, 0, 0));
        assertEquals(CONSUME, down(start, 549, 1));
        assertEquals(NEXT, down(start, 550, 2));
        assertEquals(CONSUME, down(start, 849, 3));
        assertEquals(NEXT, down(start, 850, 4));
        assertEquals(CONSUME, router.dispatch(ACTION_UP, KEYCODE_PAGE_DOWN, 109, 1,
            start, start + 900, 0, true, false)); // canceled UP still owns the press
        assertEquals(PASS, down(start, 1000, 5));
    }

    @Test public void freshRapidPairsAreNotThrottledAndChangingBooksInvalidatesRepeats() {
        router.start(1, false, true, false, 0, 0, now);
        for (int i=0; i<20; i++) assertEquals(NEXT, press(KEYCODE_PAGE_DOWN));
        assertEquals(NEXT, down(now, 0, 0));
        router.start(2, false, true, false, 0, 0, now);
        assertEquals(CONSUME, down(now, 700, 2));
        router.stop(2);
        assertEquals(CONSUME, router.dispatch(ACTION_UP, KEYCODE_PAGE_DOWN, 109, 1, now, now+750, 0, false, false));
        assertEquals(PASS, press(KEYCODE_PAGE_DOWN));
    }

    @Test public void focusLossCancelsLearningAndHeldKeys() {
        router.start(1, false, true, false, 0, 0, now);
        assertEquals(NEXT, down(now, 0, 0));
        router.lostFocus();
        assertEquals(PASS, down(now, 750, 1));
        router.start(2, true, true, false, 0, 0, now);
        router.lostFocus();
        assertEquals(PASS, press(KEYCODE_PAGE_UP));
    }
}
