package app.universalreader.reader;

import static android.view.KeyEvent.*;

import java.util.HashMap;

/**
 * UI-thread policy with no Android object or clock dependency. Only DOWNs that
 * start on the live reading surface can repeat. A consumed press owns its UP
 * even if the reader closes first. Normal volume changes never start a hold.
 */
final class PageKeyRouter {
    enum Result {
        PASS(false), CONSUME(true), PREVIOUS(true), NEXT(true),
        DETECT(true), VOLUME_DETECTED(false), UNSUPPORTED(false);
        final boolean consume;
        Result(boolean consume) { this.consume = consume; }
    }

    private static final long LEARN_MS = 15_000, REPEAT_START_MS = 550, REPEAT_INTERVAL_MS = 300;
    private static final int MAX_BINDING = 65_535;
    // Android 16 (API 36) currently defines keys through F24 = 337.
    private static final int LAST_STANDARD_CODE = 337;

    private static final class Hold {
        final int session;
        final long started;
        long last;
        Hold(int session, long started, long last) {
            this.session = session;
            this.started = started;
            this.last = last;
        }
    }

    private final HashMap<Long, Hold> held = new HashMap<>();
    private int session, previous, next;
    private boolean sideButtons, volumeButtons, learning;
    private long deadline;

    int session() { return session; }

    void start(int id, boolean learn, boolean side, boolean volume, int prev, int next, long now) {
        session = id;
        learning = learn;
        deadline = now + LEARN_MS;
        sideButtons = side;
        volumeButtons = volume;
        this.previous = prev;
        this.next = next;
    }

    void stop(int id) {
        if (id == session) {
            session = 0;
            learning = false;
        }
    }

    void lostFocus() {
        held.clear();
        if (learning) stop(session);
    }

    private static int automatic(int code) {
        switch (code) {
            case KEYCODE_PAGE_UP:
            case KEYCODE_NAVIGATE_PREVIOUS:
                return -1;
            case KEYCODE_PAGE_DOWN:
            case KEYCODE_NAVIGATE_NEXT:
                return 1;
            default:
                return 0;
        }
    }

    // A scan is a local fallback only for KEYCODE_UNKNOWN, not a way to
    // rebind Back, power, text keys, volume or another reserved key by scan.
    static boolean validSideBinding(int value) {
        return automatic(value) != 0 ||
            (value >= KEYCODE_DPAD_UP && value <= KEYCODE_DPAD_RIGHT) ||
            (value >= KEYCODE_F1 && value <= KEYCODE_F12) ||
            (value > LAST_STANDARD_CODE && value <= MAX_BINDING) ||
            (value < 0 && value >= -MAX_BINDING);
    }

    private int direction(int binding, boolean volume) {
        if (volume) return volumeButtons ? (binding == KEYCODE_VOLUME_UP ? -1 : 1) : 0;
        if (!sideButtons || !validSideBinding(binding)) return 0;
        if (binding == previous) return -1;
        if (binding == next) return 1;
        int fallback = automatic(binding);
        if ((fallback < 0 && previous == 0) || (fallback > 0 && next == 0)) return fallback;
        return 0;
    }

    Result dispatch(int action, int code, int scan, int device, long downTime, long time,
                    int repeat, boolean ignore, boolean system) {
        if (action != ACTION_DOWN && action != ACTION_UP) return Result.PASS;
        if (code < 0 || (code == KEYCODE_UNKNOWN && (scan < 0 || scan > MAX_BINDING))) return Result.PASS;
        int binding = code == KEYCODE_UNKNOWN ? -scan : code;
        long id = ((long)device << 32) | (binding & 0xffffffffL);
        Hold previousPress = held.get(id);
        if (action == ACTION_UP) {
            if (previousPress == null || downTime < previousPress.started) return Result.PASS;
            held.remove(id);
            return Result.CONSUME;
        }
        if (previousPress != null) {
            if (repeat > 0) {
                if (ignore || session == 0 || previousPress.session != session || learning ||
                        downTime != previousPress.started || time - downTime < REPEAT_START_MS ||
                        time - previousPress.last < REPEAT_INTERVAL_MS) return Result.CONSUME;
            } else {
                // A few drivers omit UP. Accept a new distinct DOWN after the
                // bounce window; quick genuine DOWN-UP-DOWN pairs never wait.
                if (downTime <= previousPress.started || time - previousPress.last < 40) return Result.CONSUME;
                held.remove(id);
            }
        } else if (repeat > 0) {
            return Result.PASS;  // started elsewhere; never acquire a held key
        }
        if (session == 0 || ignore ||
                (system && (code > LAST_STANDARD_CODE || code == KEYCODE_UNKNOWN))) return Result.PASS;

        boolean volume = code == KEYCODE_VOLUME_UP || code == KEYCODE_VOLUME_DOWN;
        if (learning) {
            if (time >= deadline) {
                stop(session);
                return Result.PASS;
            }
            // No general-purpose keystroke logging. No printable character or
            // unrelated system/navigation key crosses the bridge, even here.
            if (volume) return Result.VOLUME_DETECTED; // report once, let Android adjust volume
            if (binding == 0) return Result.UNSUPPORTED;
            if (!validSideBinding(binding)) return Result.PASS;
            held.put(id, new Hold(session, downTime, time));
            return Result.DETECT;
        }
        int step = direction(binding, volume);
        if (step == 0) return Result.PASS;
        if (repeat == 0) held.put(id, new Hold(session, downTime, time));
        else previousPress.last = time;
        return step < 0 ? Result.PREVIOUS : Result.NEXT;
    }
}
