import { expect, test, type Page } from '@playwright/test'
import { card, fixture, inReader, nav, observe, openCard, ui } from './qa-helpers'

const selected = (page: Page, name: string) => expect(nav(page, name)).toHaveAttribute('aria-current', 'page')
const editPaper = (page: Page) => page.getByRole('button', {name: 'Custom · Edit reading colors', exact: true})
const colorEditor = (page: Page) => page.getByRole('textbox', {name: 'HEX'})

test('browser Back: nested settings, previous sections, Forward and Escape without reload', async ({page}) => {
  const errors = observe(page)
  await page.goto('/')
  const documentStart = await page.evaluate(() => performance.timeOrigin)
  await nav(page, 'stats').click()
  await nav(page, 'settings').click()
  await page.locator('[data-appearance=reading]').click()
  await editPaper(page).click()
  await expect(colorEditor(page)).toBeVisible()
  await page.goBack()
  await expect(colorEditor(page)).toHaveCount(0)
  await expect(page.locator('[data-appearance=reading]')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await expect(page.locator('[data-appearance=app]')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await selected(page, 'stats')
  await page.goForward()
  await selected(page, 'settings')
  await page.getByRole('button', {name: 'Create theme', exact: true}).click()
  await page.keyboard.press('Escape')
  await expect(colorEditor(page)).toHaveCount(0)
  await selected(page, 'settings')
  await page.keyboard.press('Escape')
  await selected(page, 'stats')
  await page.goBack()
  await selected(page, 'home')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.locator('.back-notice')).toHaveCount(0)
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
  expect(errors).toEqual([])
})

test('browser history dismisses confirmation before dialog; manual and Escape closes leave no dead Back entries', async ({page}) => {
  const errors = observe(page)
  await page.goto('/')
  await nav(page, 'library').click()
  await ui(page, 'import-files').first().setInputFiles(fixture('island.epub'))
  await ui(page, 'book-details').first().click()
  await ui(page, 'book-remove').click()
  await expect(ui(page, 'remove-confirm')).toBeVisible()
  await page.goBack()
  await expect(ui(page, 'book-title')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await selected(page, 'library')
  await expect(card(page)).toHaveCount(1)
  await ui(page, 'backup-menu').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await ui(page, 'backup-menu').click()
  await page.locator('dialog .ur-lib-bar button').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goBack()
  await selected(page, 'home')
  expect(errors).toEqual([])
})

test('open from Home, web Back closes Reader settings first, returns to Library and preserves the EPUB section', async ({page}) => {
  const errors = observe(page)
  await page.setViewportSize({width: 390, height: 844})
  await page.goto('/')
  await ui(page, 'import-files').first().setInputFiles(fixture('island.epub'))
  await openCard(card(page).first())
  await expect(inReader(page)).toContainText('East shore')
  await ui(page, 'reader-next').click()
  await expect(inReader(page)).toContainText('cormorant')
  await ui(page, 'reader-appearance').click()
  await editPaper(page).click()
  await expect(colorEditor(page)).toBeVisible()
  await page.goBack()
  await expect(colorEditor(page)).toHaveCount(0)
  await expect(page.locator('.reader-drawer')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.reader-drawer')).toHaveCount(0)
  await expect(inReader(page)).toContainText('cormorant')
  await page.goBack()
  await selected(page, 'library')
  await openCard(card(page).first())
  await expect(inReader(page)).toContainText('cormorant')
  await ui(page, 'reader-search').click()
  await ui(page, 'reader-close').click()
  await selected(page, 'library')
  await page.goBack()
  await selected(page, 'home')
  expect(errors).toEqual([])
})

// Exercise the real JS plugin proxy with an explicitly simulated Android receiver.
// Neither the device Back gesture nor Activity.finish() can be verified here.
type BridgeMock = {back(): void; listeners: number; exits: number}
declare global { interface Window { readerBackMock: BridgeMock } }

async function installBridgeMock(page: Page) {
  await page.addInitScript(() => {
    const bridge = window.readerBackMock = {back() {}, listeners: 0, exits: 0}
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        getPlatform: () => 'android',
        isNativePlatform: () => true,
        PluginHeaders: [{name: 'App', methods: [
          {name: 'addListener', rtype: 'callback'}, {name: 'removeListener', rtype: 'promise'},
          {name: 'exitApp', rtype: 'promise'},
        ]}],
        nativeCallback(plugin: string, method: string, options: {eventName: string}, cb: (value: unknown) => void) {
          if (plugin !== 'App' || method !== 'addListener' || options.eventName !== 'backButton') throw Error('unexpected listener')
          bridge.listeners++
          bridge.back = () => cb({canGoBack: history.length > 1})
          return 'native-back'
        },
        async nativePromise(plugin: string, method: string) {
          if (plugin === 'App' && method === 'exitApp') bridge.exits++
          else if (plugin === 'App' && method === 'removeListener') bridge.listeners--
          else throw Error('unexpected plugin call')
        },
      },
    })
  })
}

for (const [device, width, height] of [['phone', 390, 844], ['tablet', 1024, 768]] as const) {
  test.describe(device, () => {
    test.use({hasTouch: true, viewport: {width, height}})
    test('simulated Capacitor Back: one listener, overlays, Reader, secondary section, Home and timeout', async ({page}) => {
      const errors = observe(page)
      await installBridgeMock(page)
      await page.goto('/')
      const back = () => page.evaluate(() => window.readerBackMock.back())
      const exits = () => page.evaluate(() => window.readerBackMock.exits)
      const prompt = page.locator('.back-notice')
      await selected(page, 'home')
      await expect.poll(() => page.evaluate(() => window.readerBackMock.listeners)).toBe(1)
      await back()
      await expect(prompt).toHaveText('Press back again to exit')
      expect(await exits()).toBe(0)
      await nav(page, 'library').tap()
      await expect(prompt).toHaveCount(0)
      await nav(page, 'settings').tap()
      await page.locator('[data-appearance=reading]').tap()
      await back()
      await expect(page.locator('[data-appearance=app]')).toHaveAttribute('aria-pressed', 'true')
      await back()
      await selected(page, 'library')
      await ui(page, 'backup-menu').tap()
      await expect(page.getByRole('dialog')).toBeVisible()
      await back()
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await selected(page, 'library')
      await ui(page, 'import-files').first().setInputFiles(fixture('island.epub'))
      await openCard(card(page).first())
      await expect(inReader(page)).toContainText('East shore')
      await ui(page, 'reader-next').tap()
      await expect(inReader(page)).toContainText('cormorant')
      await ui(page, 'reader-appearance').tap()
      await expect(ui(page, 'appearance')).toBeVisible()
      await page.setViewportSize({width: height, height: width})
      await back()
      await expect(page.locator('.reader-drawer')).toHaveCount(0)
      await expect(inReader(page)).toContainText('cormorant')
      await back()
      await selected(page, 'library')
      await openCard(card(page).first())
      await expect(inReader(page)).toContainText('cormorant')
      await back()
      await selected(page, 'library')
      await back()
      await selected(page, 'home')
      await expect(prompt).toHaveCount(0)
      expect(await exits()).toBe(0)
      await back()
      await expect(prompt).toBeVisible()
      await expect(prompt).toHaveCount(0, {timeout: 5000})
      await back()
      await expect(prompt).toBeVisible()
      expect(await exits()).toBe(0)
      await back()
      await expect.poll(exits).toBe(1)
      await expect(prompt).toHaveCount(0)
      expect(await page.evaluate(() => window.readerBackMock.listeners)).toBe(1)
      expect(errors).toEqual([])
    })
  })
}

test('PWA cold offline: Back from a sheet and settings stays in the cached application', async ({page, context}) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  const response = await page.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  const start = await page.evaluate(() => performance.timeOrigin)
  await nav(page, 'library').click()
  await ui(page, 'backup-menu').click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await selected(page, 'library')
  await nav(page, 'settings').click()
  await page.locator('[data-appearance=reading]').click()
  await page.goBack()
  await expect(page.locator('[data-appearance=app]')).toHaveAttribute('aria-pressed', 'true')
  await page.goBack()
  await selected(page, 'library')
  await page.goBack()
  await selected(page, 'home')
  await expect(page.locator('.back-notice')).toHaveCount(0)
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(start)
})
