import {expect, test, type Locator, type Page} from '@playwright/test'
import {card, fixture, nav, noSpill, observe, ui} from './qa-helpers'

const slider = (page: Page) => ui(page, 'ui-font-slider')
const font = (el: Locator) => el.evaluate(node => parseFloat(getComputedStyle(node).fontSize))
const rootScale = (page: Page) => page.evaluate(() =>
  Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-font-scale')))
async function settings(page: Page, lang = 'en') {
  await page.goto('/#settings')
  await ui(page, 'app-language').selectOption(lang)
  await expect(slider(page)).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr')
}

const labels = {en:'Interface font size', ru:'Размер шрифта интерфейса', tr:'Arayüz yazı boyutu', ar:'حجم خط الواجهة'}
// Exercise both sides of the width breakpoints as well as short landscape, tablet and desktop.
const sizes = [[320,568],[356,780],[357,780],[390,844],[450,785],[451,785],[476,795],[477,795],
  [520,770],[521,770],[620,870],[621,870],[768,1024],[844,390],[880,960],[881,960],
  [980,750],[981,750],[1366,768]]

// Measure rendered boxes, not CSS declarations. A fixed rail and a scrolling
// settings form belong to different layers, so compare each layer independently.
async function settingsLayout(page: Page) {
  return page.evaluate(() => {
    const issues: string[] = []
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('viewport overflow')
    for (const selector of ['nav .nav-item',
      '.settings-page :is(button, select, input:not([type=hidden]), .ap-font-value output, .ap-font-preview)']) {
      const occupied: {r:DOMRect, name:string}[] = []
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        const r = el.getBoundingClientRect()
        if (!r.width && !r.height) continue
        const name = el.dataset.testid || el.getAttribute('aria-label') || el.innerText.slice(0,40)
        if (r.left < -1 || r.right > innerWidth + 1 || r.width < 1 || r.height < 1) issues.push('outside: '+name)
        if (el.matches('a, button, .ap-font-preview') &&
          (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) issues.push('clipped: '+name)
        for (const other of occupied) {
          if (Math.min(r.right,other.r.right) - Math.max(r.left,other.r.left) > 1 &&
              Math.min(r.bottom,other.r.bottom) - Math.max(r.top,other.r.top) > 1)
            issues.push('overlap: '+name+' / '+other.name)
        }
        occupied.push({r,name})
      }
    }
    return issues
  })
}

for (const [lang,label] of Object.entries(labels)) test('interface: '+lang+' scale, light/dark and breakpoints', async ({page}) => {
  const errors = observe(page)
  await settings(page,lang)
  await expect(slider(page)).toHaveAccessibleName(label)
  await expect(slider(page)).toHaveValue('100')
  await expect(page.locator('nav .nav-item')).toHaveCount(6)
  const previewText = ui(page,'ui-font-preview').locator('strong')
  const initial = await font(previewText)
  await ui(page,'ui-font-increase').click()
  await expect(slider(page)).toHaveValue('105')
  expect(await font(previewText)).toBeGreaterThan(initial)
  await ui(page,'ui-font-decrease').click()
  await expect(slider(page)).toHaveValue('100')
  await expect(ui(page,'ui-font-reset')).toBeDisabled()
  for (const mode of ['light','dark']) {
    await page.locator('[data-mode-choice='+mode+']').click()
    await expect(page.locator('html')).toHaveAttribute('data-mode',mode)
    for (const percent of [85,100,140]) {
      if (percent === 100) await ui(page,'ui-font-reset').click()
      else await slider(page).press(percent === 85 ? 'Home' : 'End')
      await expect(slider(page)).toHaveValue(String(percent))
      const localized = await page.evaluate(({lang,percent}) => (percent/100).toLocaleString(lang,{style:'percent'}),{lang,percent})
      await expect(slider(page)).toHaveAttribute('aria-valuetext',localized)
      await expect(ui(page,'ui-font-value')).toHaveText(localized)
      expect(await rootScale(page)).toBeCloseTo(percent/100)
      expect(await font(previewText)).toBeCloseTo(initial * percent/100,1)
      if (percent === 85) await expect(ui(page,'ui-font-decrease')).toBeDisabled()
      if (percent === 140) await expect(ui(page,'ui-font-increase')).toBeDisabled()
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height})
        expect(await settingsLayout(page),lang+' '+mode+' '+percent+'% '+width+'×'+height).toEqual([])
      }
    }
  }
  await page.reload()
  await expect(slider(page)).toHaveValue('140')
  await expect(ui(page,'app-language')).toHaveValue(lang)
  await expect(page.locator('html')).toHaveAttribute('data-mode','dark')
  await page.setViewportSize({width:320,height:568})
  await page.locator('[data-appearance=reading]').click()
  await expect(ui(page,'reader-gestures')).toBeVisible()
  expect(await settingsLayout(page)).toEqual([])
  await nav(page,'library').click()
  await expect(ui(page,'import-files')).toBeAttached()
  await noSpill(page)
  expect(errors).toEqual([])
})

test('live cross-tab scale changes library, dialog and reader UI, not icons, covers or book text',async ({page,context})=>{
  const errors=observe(page)
  await page.setViewportSize({width:1280,height:800})
  await page.goto('/#library')
  await ui(page,'import-files').setInputFiles(fixture('lake-utf16le.txt'))
  await expect(card(page)).toHaveAttribute('data-book-status','ready')
  const prefs = await context.newPage()
  await settings(prefs)
  async function scale(key:'End'|'Home') {
    await slider(prefs).press(key)
    await expect.poll(()=>rootScale(page)).toBeCloseTo(key==='End'?1.4:.85)
  }
  const metrics = () => page.evaluate(() => {
    const read = (q:string) => parseFloat(getComputedStyle(document.querySelector(q)!).fontSize)
    const box = (q:string) => {
      const r = document.querySelector(q)!.getBoundingClientRect()
      return [r.width,r.height]
    }
    return {
      texts: ['.nav-item span','.ur-library h1','.ur-lib-open strong','.ur-lib-open>span:last-child small',
        '.ur-lib-tabs button','.ur-lib-dialog h2','[data-testid=book-save]'].map(read),
      art:['.nav-item svg','.ur-lib-open .ur-cover','[data-testid=book-favorite] svg'].map(box)
    }
  })
  await ui(page,'book-details').click()
  await expect(ui(page,'book-title')).toBeVisible()
  const baseline=await metrics()
  for (const key of ['End','Home'] as const) {
    await scale(key)
    const result=await metrics()
    expect(result.art).toEqual(baseline.art)
    result.texts.forEach((value,i)=>{
      if (key==='End') expect(value,'enlarge item '+i).toBeGreaterThan(baseline.texts[i])
      else expect(value,'reduce item '+i).toBeLessThan(baseline.texts[i])
    })
  }
  await page.keyboard.press('Escape')
  await ui(page,'book-open').click()
  const text = page.locator('[data-section-content] p').first()
  await expect(text).toBeVisible()
  const original = await font(text)
  const title = await font(page.locator('.reader-title strong'))
  await scale('End')
  expect(await font(text)).toBe(original)
  expect(await font(page.locator('.reader-title strong'))).toBeGreaterThan(title)
  await ui(page,'reader-appearance').click()
  await page.locator('[data-pref=size]').press('ArrowRight')
  await expect.poll(()=>font(text)).toBeGreaterThan(original)
  await expect(slider(prefs)).toHaveValue('140')
  await page.reload()
  await expect.poll(()=>font(text)).toBeGreaterThan(original)
  expect(await rootScale(page)).toBeCloseTo(1.4)
  expect(errors).toEqual([])
})

test('production PWA: reopen offline in Arabic with saved UI scale and gesture policy',async ({page,context})=>{
  await settings(page)
  await slider(page).press('End')
  await page.locator('[data-appearance=reading]').click()
  const panel = ui(page,'reader-gestures')
  await panel.getByLabel('Swipe sensitivity').selectOption('low')
  await panel.getByLabel('Vibrate on supported devices').check()
  await panel.getByLabel('Swipe to turn pages').uncheck()
  await expect(panel.locator('select')).toBeDisabled()
  await ui(page,'app-language').selectOption('ar')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  const url = page.url()
  await page.close()
  await context.setOffline(true)
  const reopened = await context.newPage()
  await reopened.setViewportSize({width:390,height:844})
  const response = await reopened.goto(url)
  expect(response?.fromServiceWorker()).toBe(true)
  await expect(slider(reopened)).toHaveValue('140')
  await expect(reopened.locator('html')).toHaveAttribute('dir','rtl')
  await reopened.locator('[data-appearance=reading]').click()
  const restored = ui(reopened,'reader-gestures')
  await expect(restored.locator('select')).toHaveValue('low')
  await expect(restored.locator('select')).toBeDisabled()
  await expect(restored.getByRole('checkbox').first()).not.toBeChecked()
  await expect(restored.getByRole('checkbox').last()).toBeChecked()
  await restored.getByRole('button').click()
  await expect(restored.locator('select')).toBeEnabled()
  await expect(restored.locator('select')).toHaveValue('normal')
  await expect(restored.getByRole('checkbox').last()).not.toBeChecked()
  await noSpill(reopened)
})
