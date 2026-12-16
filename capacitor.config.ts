import type { CapacitorConfig } from '@capacitor/cli'

/** The native reader only loads the locally bundled, same-origin application. */
const config: CapacitorConfig = {
  appId: 'app.universalreader.reader',
  appName: 'Universal Reader',
  webDir: 'dist',
  loggingBehavior: 'none',
  server: { androidScheme: 'https', cleartext: false },
  android: { allowMixedContent: false, webContentsDebuggingEnabled: false },
}
export default config
