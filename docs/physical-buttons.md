# Physical page buttons · Android

**Target:** ONYX BOOX Darwin X, Android 11. **Status:** the Android bridge and
key policy are implemented. Physical Darwin X button codes and OEM behavior
are **not verified**. Synthetic Android key events, JVM unit tests, and a
mocked Capacitor bridge in Chromium are not measurements on an e-reader.

## Setup

On the Android build, open **Settings → Reader → Physical Buttons**. The same
controls are available from the Reader's appearance drawer. Browser/PWA
keyboard shortcuts do not require this Android integration.

* Dedicated side buttons are enabled by default. The intended assignment is
  upper/left → previous, lower/right → next. Automatic mode recognizes Android
  Page Up / Page Down (92/93) and Navigate Previous / Next (260/261). These are
  candidate Android mappings, **not** a measured Darwin X device profile.
* If a key is different, choose **Configure previous page**, briefly press the
  upper/left side key, then do the same for **Configure next page** with the
  lower/right key. In this explicit, 15-second, one-event learning window the
  UI shows the Android name, key code and raw scan code. Back or Cancel stops
  detection. No book turns during detection. The app does not log keystrokes.
* A learned assignment replaces the automatic set for that direction. Assigning
  a key already in use exchanges the two assignments; learning the reverse of
  an automatic page-key pair reverses that pair. **Reset to default** restores
  both automatic assignments, enables side buttons and disables volume paging.
* **Use volume buttons to turn pages** is an independent, initially **off**
  option. When enabled in an active document, Volume Up (24) goes back and
  Volume Down (25) goes forward. In the library, settings, dialogs, text
  inputs and background, Android retains its ordinary volume behavior. A
  volume event during learning is reported, passed through to Android and
  never bound to a side slot or used to enable the option.
* Some BOOX firmware maps page buttons to volume controls. If detection says
  volume, opt in explicitly for that device. If both kinds of hardware emit
  only the same volume events, the app cannot reliably distinguish their
  physical source: both follow the volume switch. Where offered, try BOOX
  per-app button settings. If the OS converts buttons directly into scrolling
  gestures, reserves the action or never delivers a usable KeyEvent, this
  app cannot capture the raw key. Use the on-screen controls or gestures.

## Policy and data flow

1. MainActivity first consults the activity-scoped ReaderPageKeys plugin
   during dispatchKeyEvent. It delegates unhandled events to the superclass,
   including Back, Home, power and accessibility/system actions. No extra
   service, accessibility permission, root, global key listener or proprietary
   BOOX SDK is required.
2. A foreground, focused reader with a loaded document opens a session via
   usePageKeys. Opening an overlay, focusing a form control, selecting text,
   hiding the page or leaving the reader releases the session. Pause/window
   focus loss also stops native dispatch and clears held keys. Learning is a
   separate one-event session explicitly activated by the user.
3. PageKeyRouter consumes only matched key presses before the WebView can
   generate another keydown. One initial DOWN produces one step. Native
   repeats begin no earlier than 550 ms, then at most once per 300 ms.
   Separate complete DOWN/UP pairs do not wait. A second DOWN without an UP
   is treated as bounce for 40 ms; the same down time is never a new press.
   Hold state is isolated by input device, binding and session. A held key
   must start in the active session to repeat. Modifiers, software-keyboard
   flags and canceled presses never initiate navigation. Press-and-hold
   behavior reserved by firmware can take precedence.
4. Reading messages carry only a signed step, session and increasing
   sequence. The bridge ignores stale or duplicate deliveries; there is no
   replay queue. The common Reader controller checks the current document,
   bounds, overlay and selection again. It updates the existing progress
   and position paths for original PDF/DjVu (including continuous layouts),
   adaptive pages and flowing books. Flowing documents move by a viewport
   before crossing sections.
5. Local key preferences live in `ur.page-keys.v1` on this device. A positive
   binding is a validated Android key code. D-pad directions (19–22) and
   F1–F12 (131–142) require explicit assignment. Unassigned left/right arrows
   retain the Reader's ordinary RTL-aware keyboard shortcuts; up/down retain
   default scrolling. Non-system vendor codes 338–65535 can be learned, not
   guessed. For KEYCODE_UNKNOWN (0) only, a positive hardware scan 1–65535
   is stored as a negative token; diagnostics still show the actual scan.
   Scans are device-specific. Reset and relearn after changing device or
   firmware. A reserved key is never rebound using a coincident scan code.
   The app does not upload mappings or record ordinary text input.

## Evidence and limits

* The [Darwin X quick guide](https://object.pscloud.io/cms/cms/Uploads/file_0_67_79_0_0_VO7rn7.pdf)
  labels **left** for previous and **right** for next. It describes other
  long-press functions but does not establish the key codes exposed to a
  third-party Android activity. Upper/lower in the settings also covers a
  vertical rocker. No model-name check substitutes for an observed event.
* BOOX documents [volume-emulating buttons](https://help.boox.com/653d4/52ab3/4bb17)
  and, on supported models, [per-app side-button modes](https://help.boox.com/653d4/914cc/dd66a).
  Those examples do not prove Darwin X uses the same firmware or preferences.
  The [public ONYX Android examples](https://github.com/onyx-intl/OnyxAndroidDemo)
  reviewed here do not establish a Darwin X-specific page-key contract.
* [Android KeyEvent](https://developer.android.com/reference/android/view/KeyEvent)
  distinguishes OS key codes, unreliable device-specific scans, action and
  repeat count. The vendor-code boundary follows [Android 16 KeyEvent.java](https://android.googlesource.com/platform/frameworks/base/+/refs/heads/android16-release/core/java/android/view/KeyEvent.java).
  [Activity.dispatchKeyEvent](https://developer.android.com/reference/android/app/Activity#dispatchKeyEvent(android.view.KeyEvent))
  allows handling before the window. [Capacitor 8 Android plugins](https://capacitorjs.com/docs/v8/plugins/android)
  provide the narrow event bridge. These are platform contracts, not device test results.

## Verification

* Host: `npx vitest run tests/page-keys.test.ts` (mapping and asynchronous
  subscription races); `npx playwright test tests/physical-keys.e2e.ts` on
  the built application (simulated bridge, no OS key injection).
* Android host: from `android`, run `./gradlew :app:testDebugUnitTest` for
  PageKeyRouterTest. It tests the decision policy, not a real WebView.
* On a clean, unlocked Android test device run
  `./gradlew :app:connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=app.universalreader.reader.NativePageKeysTest`.
  This exercises the installed activity with synthetic KeyEvents, not the
  physical side switches. It is excluded from the optional Robolectric suite.
* **Required on-device follow-up:** record firmware, Android and WebView
  versions plus the detected name/code/scan for each short press. Test both
  orientations, rapid complete presses, holding and release. Check the page
  counter, content and saved progress in PDF single/continuous, DjVu and a
  long flowing book. Check first/last page, switch books, restart, background
  and resume. Test Back, focused inputs, search, notes, dialogs and library.
  Check volume both off and on in and outside the document, including while
  detecting a button. Repeat after remapping and resetting. Do not report
  hardware compatibility until these checks pass on the physical Darwin X.
