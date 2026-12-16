// Run with: CHROMIUM_PATH=/path/to/chromium node tests/pwa-cold.mjs
// Full Chromium's optional CDP install path: add UR_INSTALL=1. Headless shell
// supports eligibility and process-restart checks but not PWA.install.
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'node:http'
import os from 'node:os'
import assert from 'node:assert/strict'

const install = process.env.UR_INSTALL === '1'
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ur-install-'))
const assets = path.resolve('dist')
const types = {
  '.js': 'text/javascript', '.html': 'text/html; charset=utf-8', '.css': 'text/css',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
}
const server = createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname
  const file = path.resolve(assets, pathname.slice('/reader/'.length) || 'index.html')
  if (!pathname.startsWith('/reader/') || !file.startsWith(assets + path.sep) ||
      !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type', types[path.extname(file)] ?? 'application/octet-stream')
  fs.createReadStream(file).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const manifestId = 'http://127.0.0.1:' + server.address().port + '/reader/'
const launch = () => chromium.launchPersistentContext(path.join(temp, 'profile'), {
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  env: { ...process.env, HOME: temp,
    XDG_CONFIG_HOME: path.join(temp, 'config'), XDG_CACHE_HOME: path.join(temp, 'cache'),
    XDG_DATA_HOME: path.join(temp, 'data'),
  },
  args: ['--disable-sync', '--no-default-browser-check'],
})
const marker = 'Universal Reader cold launch verification'
const read = async p => {
  await p.getByTestId('book-open').first().click()
  await p.getByTestId('reader-content').getByText(marker, { exact: false }).first().waitFor()
}
let context
try {
  context = await launch()
  const page = context.pages()[0]
  await page.goto(manifestId)
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  assert.equal(scope, manifestId)
  const doc = await context.newCDPSession(page)
  await doc.send('Page.enable')
  const check = await doc.send('Page.getInstallabilityErrors')
  assert.deepEqual(check.installabilityErrors, [])
  console.log('Subdirectory service worker scope and installability OK')
  // Exercise the actual controls and disk-backed browser profile, not storage
  // injection or a new tab in the same process.
  await page.locator('nav a[href="#settings"]').click()
  await page.getByTestId('ui-font-slider').press('End')
  await page.locator('[data-appearance=reading]').click()
  await page.locator('[data-pref=size]').press('ArrowRight')
  const gestures = page.getByTestId('reader-gestures')
  await gestures.getByLabel('Swipe sensitivity').selectOption('high')
  await gestures.getByLabel('Swipe to turn pages').uncheck()
  await page.locator('nav a[href="#home"]').click()
  await page.getByTestId('import-files').setInputFiles({
    name: 'reopen.txt', mimeType: 'text/plain',
    buffer: Buffer.from(marker + '\n\nOffline sample.\n'),
  })
  await read(page)
  if (install) {
    const client = await context.browser().newBrowserCDPSession()
    await client.send('PWA.install', { manifestId, installUrlOrBundleUrl: manifestId })
    await client.send('PWA.getOsAppState', { manifestId })
    console.log('PWA installed in the disposable Chromium profile')
  }
  await context.close()
  await new Promise(r => server.close(r))
  console.log('Closed browser process and stopped static server')
  context = await launch()
  let reopened
  if (install) {
    const client = await context.browser().newBrowserCDPSession()
    const newPage = context.waitForEvent('page')
    await client.send('PWA.launch', { manifestId })
    reopened = await newPage
  } else {
    reopened = context.pages()[0]
    const response = await reopened.goto(manifestId)
    assert.equal(response.fromServiceWorker(), true)
  }
  await read(reopened)
  assert.equal(await reopened.evaluate(() => !!navigator.serviceWorker.controller), true)
  console.log('IndexedDB book opened offline in a new browser process')
  await reopened.getByTestId('reader-content').locator('[data-section-content]').waitFor()
  const sizes = await reopened.evaluate(() => [
    Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-font-scale')),
    getComputedStyle(document.querySelector('[data-section-content]')).fontSize,
  ])
  assert.deepEqual(sizes, [1.4, '21px'])
  await reopened.getByTestId('reader-appearance').click()
  const restored = reopened.getByTestId('reader-gestures')
  assert.equal(await restored.getByLabel('Swipe sensitivity').inputValue(), 'high')
  assert.equal(await restored.getByLabel('Swipe to turn pages').isChecked(), false)
  console.log('Independent UI scale, reading size and gesture settings survived the offline restart')
  if (install) {
    assert.ok(await reopened.evaluate(() => matchMedia('(display-mode: standalone)').matches))
    const client = await context.browser().newBrowserCDPSession()
    await client.send('PWA.uninstall', { manifestId })
    console.log('Standalone launch and uninstall OK')
  }
} finally {
  await context?.close()
  server.close()
  fs.rmSync(temp, { recursive: true, force: true })
}
