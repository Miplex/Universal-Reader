import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { relative, join, resolve, sep } from 'node:path'

function releaseFiles(root:string, folder = root): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
    const path = join(folder, entry.name)
    return entry.isDirectory() ? releaseFiles(root, path) : [relative(root,path).split(sep).join('/')]
  })
}

// Production only: Chromium reports eligibility; this does not simulate an OS install dialog.
test('installable manifest, complete offline cache integrity and cold reopen', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'Uses Chrome DevTools installability checks')
  test.setTimeout(90000)
  const cdp = await context.newCDPSession(page)
  await cdp.send('Page.enable')
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const manifest = await cdp.send('Page.getAppManifest')
  expect(manifest.errors.filter(error => error.critical)).toEqual([])
  expect(JSON.parse(manifest.data ?? '{}')).toMatchObject({ display: 'standalone', name: 'Universal Reader', scope: './', start_url: './' })
  const eligibility = await cdp.send('Page.getInstallabilityErrors')
  expect(eligibility.installabilityErrors).toEqual([])
  await cdp.detach()
  const root = resolve('dist')
  const sum = (data: Buffer) => createHash('sha256').update(data).digest('hex')
  const expected = releaseFiles(root).filter(file => file !== 'sw.js' && !file.endsWith('.map'))
  const actual = await page.evaluate(async () => {
    const files: Record<string,string> = {}
    const scope = new URL('./', document.baseURI).pathname
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const key = decodeURIComponent(new URL(request.url).pathname.slice(scope.length))
        const response = await cache.match(request)
        if (!response?.ok) throw Error('Missing cache response: ' + key)
        const hash = await crypto.subtle.digest('SHA-256', await response.arrayBuffer())
        files[key] = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('')
      }
    }
    return files
  })
  expect(Object.keys(actual).sort()).toEqual(expected.sort())
  for (const file of expected) {
    const contents = readFileSync(join(root,file))
    expect(actual[file], file).toBe(sum(contents))
  }
  const url = page.url()
  await page.close()
  await context.setOffline(true)
  const reopened = await context.newPage()
  const res = await reopened.goto(url + '#settings')
  expect(res?.fromServiceWorker()).toBe(true)
  await expect(reopened.getByTestId('app-language')).toBeVisible()
  // Hit the document and OCR resources via the normal fetch route without a network.
  const loads = await reopened.evaluate(async () => {
    const files = ['ur-pdf/worker.js','ur-pdf/renderer.js','ur-pdf/ocr/eng.traineddata','ur-pdf/ocr/tesseract-core-lstm.wasm.js']
    return Promise.all(files.map(async f => (await fetch(f)).ok))
  })
  expect(loads.every(Boolean)).toBe(true)
})

test('native containers do not keep a second stale asset cache', async ({ browser }) => {
  for (const kind of ['capacitor','tauri']) {
    const context = await browser.newContext()
    try {
      await context.addInitScript(type => {
        if (type === 'capacitor') Object.defineProperty(window,'Capacitor',{value: {isNativePlatform: () => true}})
        else Object.defineProperty(window,'__TAURI_INTERNALS__',{value:{}})
      }, kind)
      const page = await context.newPage()
      await page.goto('/#settings')
      await expect(page.getByTestId('app-language')).toBeVisible()
      expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
    } finally { await context.close() }
  }
})
