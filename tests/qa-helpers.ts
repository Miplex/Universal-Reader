import { expect, type Page, type Locator } from '@playwright/test'
import path from 'node:path'

export const fixture = (name: string) => path.resolve('fixtures', name)
export const ui = (page: Page, id: string) => page.getByTestId(id)
export const content = (page: Page) => ui(page, 'reader-content')
export const inReader = (page: Page) => content(page).locator('.reader-article')
export const nav = (page: Page, name: string) => page.locator('nav a[href="#' + name + '"]')
export const card = (page: Page) => ui(page, 'book-card')
export const openCard = async (item: Locator) => {
  await item.getByTestId('book-open').click()
  await expect(item.page().getByTestId('reader')).toBeVisible()
}

export async function openFile(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.goto('/#library')
  await ui(page, 'import-files').setInputFiles(file)
  await expect(card(page)).toHaveCount(1, { timeout: 20_000 })
  await openCard(card(page))
}
export async function noSpill(page: Page) {
  // Measure document and reader viewport; tables, page spreads and intentional
  // zoom can manage their own scroll areas.
  const extra = await page.evaluate(() => {
    const list = [document.documentElement, document.querySelector('.flow-scroll')]
    return list.map(el => el ? el.scrollWidth - el.clientWidth : 0)
  })
  expect(Math.max(...extra), 'No unintended document or flow overflow').toBeLessThanOrEqual(1)
}
export async function searchAndJump(page: Page, query: string) {
  await ui(page, 'reader-search').click()
  await ui(page, 'reader-query').fill(query)
  const result = page.locator('.search-result').first()
  await expect(result).toContainText(new RegExp(query, 'i'), { timeout: 20_000 })
  await result.click()
  await expect(inReader(page)).toContainText(new RegExp(query, 'i'), { timeout: 15_000 })
}
export async function chooseText(target: Locator, text: string) {
  // Select via the standards-based Range API; no application state is injected.
  await target.evaluate((el, pattern) => {
    const n = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    while (n.nextNode()) {
      const start = n.currentNode.textContent?.indexOf(pattern) ?? -1
      if (start >= 0) {
        const range = document.createRange()
        range.setStart(n.currentNode, start)
        range.setEnd(n.currentNode, start + pattern.length)
        const selection = document.getSelection()!
        selection.removeAllRanges()
        selection.addRange(range)
        return
      }
    }
    throw new Error('Could not select: ' + pattern)
  }, text)
}
export function observe(page: Page) {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', req => {
    const url = new URL(req.url())
    if (['http:', 'https:'].includes(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname)) {
      errors.push('Unexpected request: ' + url.origin)
    }
  })
  return errors
}
