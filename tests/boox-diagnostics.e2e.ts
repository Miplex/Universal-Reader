import {test,expect} from '@playwright/test'
import {card,fixture,nav,noSpill,observe,ui} from './qa-helpers'

test.use({viewport:{width:320,height:568},serviceWorkers:'block'})

test('diagnostics: narrow multilingual panel, keyboard/back, local clear persists without removing books',async({page})=>{
  const errors=observe(page)
  await page.goto('/#library')
  await ui(page,'import-files').setInputFiles(fixture('harbor.txt'))
  await expect(card(page)).toHaveAttribute('data-book-status','ready',{timeout:15_000})
  await page.reload()
  const panel=ui(page,'import-diagnostics')
  const summary=panel.locator('summary')
  const clear=ui(page,'clear-import-log')
  const save=ui(page,'export-import-log')
  for (const [lang,header] of [['en','Import diagnostics'],['ru','Диагностика импорта'],
      ['tr','İçe aktarma tanılaması'],['ar','تشخيص الاستيراد']]) {
    await nav(page,'settings').click()
    await ui(page,'app-language').selectOption(lang)
    await nav(page,'library').click()
    await expect(page.locator('html')).toHaveAttribute('dir',lang==='ar'?'rtl':'ltr')
    await expect(summary).toHaveText(header)
    await summary.press('Enter')
    await expect(clear).toBeEnabled()
    await expect(save).toBeEnabled()
    await noSpill(page)
    await page.keyboard.press('Escape')
    await expect(save).toBeHidden()
    await expect(card(page)).toHaveCount(1)
  }
  await summary.click()
  await clear.click()
  await expect(clear).toBeDisabled()
  await page.reload()
  await summary.click()
  await expect(clear).toBeDisabled()
  await expect(card(page)).toHaveAttribute('data-book-status','ready')
  expect(errors).toEqual([])
})
