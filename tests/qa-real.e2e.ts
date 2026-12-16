import { expect, test } from '@playwright/test'
import path from 'node:path'
import { content, inReader, noSpill, observe, openFile, searchAndJump, ui } from './qa-helpers'

// These editions are never redistributed or automatically fetched by the app.
const where = process.env.UR_REAL_DIR
if (where) {
  for (const [filename, query] of [
    ['alice.epub', 'rabbit'],
    ['alice.mobi', 'rabbit'],
    ['frankenstein.txt', 'Walton'],
    ['nist.pdf', 'elasticity']
  ]) {
    test('published edition: import, read and find in ' + filename, async ({ page }) => {
      const errors = observe(page)
      await page.setViewportSize({ width: 390, height: 844 })
      await openFile(page, path.resolve(where, filename))
      if (filename.endsWith('.pdf')) {
        await expect(content(page).locator('canvas').first()).toBeVisible({ timeout: 12_000 })
        await expect(page.locator('.reader-counter')).toContainText('/ 7')
      } else {
        await expect(inReader(page)).toBeVisible()
      }
      await searchAndJump(page, query)
      await noSpill(page)
      await ui(page, 'reader-close').click()
      await expect(ui(page, 'book-open').first()).toBeVisible()
      expect(errors).toEqual([])
    })
  }
}
