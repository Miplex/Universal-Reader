import {expect, test} from '@playwright/test'
import {resolve} from 'node:path'
import {card, content, inReader, noSpill, observe, openCard, searchAndJump, ui} from './qa-helpers'

const where=process.env.UR_STRESS_DIR
if (where) {
  for (const [name,query] of [['journal.txt','Harborseal'],['campaign.epub','Stoneharbor'],['pages.pdf','']]) {
    test('large document: ' + name, async ({page}) => {
      test.setTimeout(90_000)
      const errors=observe(page)
      await page.setViewportSize({width:390,height:844})
      await page.goto('/#library')
      await expect(ui(page,'import-files')).toBeAttached()
      const start=performance.now()
      await ui(page,'import-files').setInputFiles(resolve(where,name))
      await expect(card(page)).toHaveCount(1,{timeout:45_000})
      const added=performance.now()
      await openCard(card(page))
      if (query) {
        await expect(inReader(page)).toContainText('Field measurement', {timeout:30_000})
      } else {
        await expect(content(page).locator('[data-pdf-index="0"] .textLayer')).toContainText('1 of 1000',{timeout:15_000})
      }
      const opened=performance.now()
      if (query) {
        await searchAndJump(page,query)
        expect(await inReader(page).locator('p').count()).toBeLessThan(110)
      } else {
        await ui(page,'reader-contents').click()
        await page.getByRole('spinbutton').fill('1000')
        await page.getByRole('button',{name:'Go',exact:true}).click()
        if(await ui(page,'reader-panel-close').isVisible()) await ui(page,'reader-panel-close').click()
        await expect(content(page).locator('[data-pdf-index="999"] .textLayer')).toContainText('1000 of 1000',{timeout:15_000})
        expect(await content(page).locator('canvas').count()).toBeLessThanOrEqual(16)
      }
      const jumped=performance.now()
      console.log(name,{importMs:Math.round(added-start),openMs:Math.round(opened-added),lastResultMs:Math.round(jumped-opened)})
      await noSpill(page)
      expect(errors).toEqual([])
    })
  }
}
