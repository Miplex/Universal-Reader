import {test,expect,type BrowserContext} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {card,fixture,inReader,nav,openCard,ui} from './qa-helpers'

const baseline=process.env.UR_BASELINE_DIST
const assets=/^http:\/\/127\.0\.0\.1:\d+\//
async function serveBaseline(context:BrowserContext,dir:string){
 await context.route(assets,async route=>{
  const url=new URL(route.request().url())
  const path=decodeURIComponent(url.pathname.slice(1))||'index.html'
  if(path.includes('..'))return route.abort()
  try{
   const body=await readFile(join(dir,path))
   const mime=path.endsWith('.html')?'text/html':path.endsWith('.js')?'text/javascript':path.endsWith('.css')?'text/css':undefined
   await route.fulfill({body,contentType:mime})
  }catch{await route.fulfill({status:404})}
 })
}
test('V1.0.0 library persists in-place and its backup restores in V1.1.0',async({browser,baseURL},info)=>{
 test.skip(!baseline,'Provide the verified V1.0.0 dist path through UR_BASELINE_DIST')
 test.setTimeout(70_000)
 const old=await browser.newContext({baseURL,serviceWorkers:'block'})
 try {
  await serveBaseline(old,baseline!)
  const oldPage=await old.newPage()
  await oldPage.goto('/#library')
  await ui(oldPage,'import-files').setInputFiles(fixture('island.epub'))
  const island=card(oldPage).filter({hasText:'Island mornings'})
  await expect(island).toHaveCount(1)
  await island.getByTestId('book-favorite').click()
  await openCard(island)
  await expect(inReader(oldPage)).toContainText('East shore')
  await ui(oldPage,'reader-next').click()
  await expect(inReader(oldPage)).toContainText('West shore')
  await ui(oldPage,'reader-bookmark').click()
  await expect(oldPage.locator('.reader-toast')).toHaveText('Saved')
  await ui(oldPage,'reader-close').click()
  await ui(oldPage,'backup-menu').click()
  const [file]=await Promise.all([oldPage.waitForEvent('download'),ui(oldPage,'export-backup').click()])
  const backup=info.outputPath('v1.0.0.uread')
  await file.saveAs(backup)
  await nav(oldPage,'settings').click()
  await ui(oldPage,'app-language').selectOption('ar')
  await old.unroute(assets)
  await oldPage.reload()
  await expect(oldPage.locator('html')).toHaveAttribute('dir','rtl')
  await nav(oldPage,'library').click()
  await expect(island).toHaveCount(1)
  await expect(island.getByTestId('book-favorite')).toHaveAttribute('aria-pressed','true')
  await openCard(island)
  await expect(inReader(oldPage)).toContainText('West shore')
  await ui(oldPage,'reader-notes').click()
  await expect(oldPage.locator('.annotation-item')).toHaveCount(1)

  const fresh=await browser.newContext({baseURL})
  try{
   const page=await fresh.newPage()
   await page.goto('/#library')
   await ui(page,'backup-menu').click()
   await ui(page,'backup-files').setInputFiles(backup)
   await ui(page,'restore-confirm').click()
   await expect(page.getByRole('dialog')).toContainText('Library restored')
   await page.reload()
   const restored=card(page).filter({hasText:'Island mornings'})
   await expect(restored.getByTestId('book-favorite')).toHaveAccessibleName(/Remove from favorites/)
   await openCard(restored)
   await expect(inReader(page)).toContainText('West shore')
   await ui(page,'reader-notes').click()
   await expect(page.locator('.annotation-item')).toHaveCount(1)
  }finally{await fresh.close()}
 }finally{await old.close()}
})
