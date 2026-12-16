// Native shells ship the web assets themselves; caching them again can pin stale app versions.
(() => {
  const native = window.Capacitor?.isNativePlatform?.() || window.__TAURI_INTERNALS__
  if (native || !window.isSecureContext || !('serviceWorker' in navigator)) return
  const url = new URL('sw.js', document.currentScript.src)
  navigator.serviceWorker.register(url, { scope: './', updateViaCache: 'none' })
    .catch(() => { window.dispatchEvent(new Event('reader:offline-unavailable')) })
})()
