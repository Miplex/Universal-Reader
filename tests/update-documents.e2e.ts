import {expect,test,type Page} from '@playwright/test'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {card,chooseText,content,fixture,inReader,nav,noSpill,observe,openCard,searchAndJump,ui} from './qa-helpers'

const atlas=fixture('update-atlas.djvu')
const standalone=fixture('update-standalone.djv')
const side=(page:Page,n:number)=>content(page).locator('[data-djvu-index="'+(n-1)+'"]')
const counter=(page:Page)=>page.locator('.reader-counter')
const reflow=(page:Page)=>inReader(page).locator('[data-section-content]')
async function prepare(page:Page,path:string) {
  await ui(page,'import-files').setInputFiles(path)
  await expect(card(page)).toHaveAttribute('data-book-status','ready',{timeout:25_000})
}
function trackOcr(page:Page){
  const workers:string[]=[]
  page.on('worker',worker=>{
    if(worker.url().includes('/ocr/worker.min.js'))workers.push(worker.url())
  })
  return workers
}

// Assert actual decoded artwork rather than canvas allocation: a colored sun
// above a blue inlet. The samples are inside solid areas, away from IW44 edges.
async function assertArtwork(page:Page){
  const canvas=side(page,1).locator('canvas')
  await expect(canvas).toBeVisible({timeout:15_000})
  const [sun,water]=await canvas.evaluate((raw:HTMLCanvasElement)=>{
    const ctx=raw.getContext('2d')!
    return [[775,820],[265,1170]].map(([x,y])=>{
      const px=ctx.getImageData(Math.floor(x*raw.width/1080),Math.floor(y*raw.height/1360),1,1)
      return Array.from(px.data)
    })
  })
  expect(sun[0]-sun[2]).toBeGreaterThan(65)
  expect(water[2]-water[0]).toBeGreaterThan(45)
  expect([sun[3],water[3]]).toEqual([255,255])
}

test('DjVu: metadata and cover, original pixels, selection, search and progress on restart',async({page})=>{
  test.setTimeout(70_000)
  const errors=observe(page)
  const workers=trackOcr(page)
  await page.setViewportSize({width:768,height:1024})
  await page.goto('/#library')
  await prepare(page,atlas)
  await expect(card(page)).toContainText('Across the inlet')
  await expect(card(page)).toContainText('River Studio')
  await expect(card(page)).toContainText(/DjVu/i)
  await expect(card(page)).toContainText(/Pages:\s*6.*kB/i)
  await expect.poll(()=>card(page).locator('.ur-cover img').evaluateAll(imgs=>(imgs[0] as HTMLImageElement)?.naturalWidth??0)).toBeGreaterThan(0)
  await ui(page,'search-library').fill('River Studio')
  await ui(page,'book-favorite').click()
  await expect(ui(page,'book-favorite')).toHaveAttribute('aria-pressed','true')
  await nav(page,'collections').click()
  await ui(page,'new-collection').click()
  await ui(page,'collection-name').fill('Scans')
  await ui(page,'collection-save').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav(page,'library').click()
  await ui(page,'book-details').click()
  await ui(page,'book-collection').selectOption({label:'Scans'})
  await ui(page,'book-save').click()
  await openCard(card(page))
  await expect(counter(page)).toHaveText('1 / 6')
  await assertArtwork(page)
  const layer=side(page,1).locator('.textLayer')
  await expect(layer).toContainText('silver')
  await chooseText(layer,'silver')
  await page.getByRole('button',{name:'Highlight',exact:true}).click()
  await expect(page.locator('.reader-toast')).toHaveText('Saved')
  await ui(page,'reader-adaptive').click()
  await expect(reflow(page)).toContainText(/silver.*cliffs.*station/s)
  await expect(page.locator('.adaptive-notice')).toContainText('Original DjVu')
  await expect(page.locator('.adaptive-notice')).not.toContainText('PDF')
  await expect(ui(page,'reader-ocr')).toHaveCount(0)
  await ui(page,'reader-original').click()
  await assertArtwork(page)
  await searchAndJump(page,'lighthousekeeper')
  await expect(counter(page)).toHaveText('6 / 6')
  await expect(ui(page,'reader-adaptive')).toHaveAttribute('aria-pressed','true')
  await ui(page,'reader-bookmark').click()
  await ui(page,'reader-notes').click()
  await expect(page.locator('.annotation-item')).toHaveCount(2)
  await ui(page,'reader-panel-close').click()
  await ui(page,'reader-original').click()
  await expect(side(page,6).locator('.textLayer')).toContainText('lighthousekeeper')
  await ui(page,'reader-close').click()
  await page.reload()
  await expect(ui(page,'book-favorite')).toHaveAttribute('aria-pressed','true')
  await ui(page,'book-details').click()
  await expect(ui(page,'book-collection').locator('option:checked')).toHaveText('Scans')
  await page.keyboard.press('Escape')
  await openCard(card(page))
  await expect(counter(page)).toHaveText('6 / 6')
  await expect(side(page,6).locator('canvas')).toBeVisible()
  await ui(page,'reader-notes').click()
  await page.locator('.annotation-item').getByText('silver').click()
  await expect(counter(page)).toHaveText('1 / 6')
  await assertArtwork(page)
  await noSpill(page)
  expect(workers,'no OCR on text extraction, search or navigation').toHaveLength(0)
  expect(errors).toEqual([])
})

test('standalone .djv: only page is a scan, OCR can be cancelled, original remains available',async({page})=>{
  const errors=observe(page)
  await page.setViewportSize({width:320,height:568})
  await page.goto('/#library')
  await prepare(page,standalone)
  await openCard(card(page))
  await expect(counter(page)).toHaveText('1 / 1')
  await expect(side(page,1).locator('canvas')).toBeVisible()
  await expect(ui(page,'reader-next')).toBeDisabled()
  await ui(page,'reader-adaptive').click()
  await expect(ui(page,'djvu-ocr-language').locator('option')).toHaveCount(4)
  await ui(page,'reader-ocr').click()
  await ui(page,'reader-ocr-cancel').click()
  await expect(ui(page,'reader-ocr')).toBeEnabled()
  await ui(page,'reader-original').click()
  await page.setViewportSize({width:568,height:320})
  await expect(side(page,1).locator('canvas')).toBeVisible()
  await noSpill(page)
  expect(errors).toEqual([])
})

test('PWA offline before import: four real OCR workers, RTL, search and durable cache',async({page,context})=>{
  test.setTimeout(150_000)
  const errors=observe(page)
  const workers=trackOcr(page)
  await page.setViewportSize({width:390,height:844})
  await page.goto('/#library')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller,null,{timeout:45_000})
  await context.setOffline(true)
  await page.reload()
  expect(await page.evaluate(()=>navigator.onLine)).toBe(false)
  await prepare(page,atlas)
  await openCard(card(page))
  await assertArtwork(page)
  await ui(page,'reader-adaptive').click()
  await expect(reflow(page)).toContainText('silver')
  const cases=[
    ['eng',/ferry/i],
    ['rus',/берег/iu],
    ['tur',/tekne/iu],
    ['ara',/الماء/u],
  ] as const
  for(const [i,[locale,answer]] of cases.entries()){
    await ui(page,'reader-next').click()
    await expect(counter(page)).toHaveText((i+2)+' / 6')
    await ui(page,'djvu-ocr-language').selectOption(locale)
    expect(workers).toHaveLength(i)
    await ui(page,'reader-ocr').click()
    await expect(reflow(page)).toContainText(answer,{timeout:30_000})
    expect(workers).toHaveLength(i+1)
    await noSpill(page)
  }
  await expect(reflow(page).locator('p').first()).toHaveCSS('direction','rtl')
  await ui(page,'reader-close').click()
  // Closing the tab loses all JS state; reopening offline must use persisted
  // library data, OCR results and the installed app shell, not another scan.
  const library=page.url()
  await page.close()
  const next=await context.newPage()
  const issues=observe(next)
  const restartedWorkers=trackOcr(next)
  const response=await next.goto(library)
  expect(response?.fromServiceWorker()).toBe(true)
  await openCard(card(next))
  await expect(counter(next)).toHaveText('5 / 6')
  await expect(reflow(next)).toContainText(/الماء/u)
  await searchAndJump(next,'ferry')
  await expect(counter(next)).toHaveText('2 / 6')
  await ui(next,'reader-next').click()
  await expect(reflow(next)).toContainText(/берег/iu)
  await ui(next,'reader-next').click()
  await expect(reflow(next)).toContainText(/tekne/iu)
  await ui(next,'reader-original').click()
  await expect(side(next,4).locator('canvas')).toBeVisible()
  expect(restartedWorkers).toHaveLength(0)
  expect([...errors,...issues]).toEqual([])
})

const real=process.env.UR_DJVU_SPEC
if(real){
  test('external 71-page DjVu v3 reference: shared dictionaries, first and last page',async({page})=>{
    test.setTimeout(75_000)
    const errors=observe(page)
    const hash=createHash('sha256').update(await readFile(real)).digest('hex')
    expect(hash).toBe('a061db04d2c315816820650be1eab383cc33d32a3793e52a3a59c4586c6196f2')
    await page.goto('/#library')
    await prepare(page,real)
    await openCard(card(page))
    await expect(counter(page)).toHaveText('1 / 71')
    await expect(side(page,1).locator('canvas')).toBeVisible({timeout:15_000})
    await expect(side(page,1).locator('.textLayer')).toContainText('Lizardtech')
    await ui(page,'reader-contents').click()
    await page.getByRole('spinbutton').fill('71')
    await page.getByRole('button',{name:'Go',exact:true}).click()
    if(await ui(page,'reader-panel-close').isVisible())await ui(page,'reader-panel-close').click()
    await expect(counter(page)).toHaveText('71 / 71')
    await expect(side(page,71).locator('canvas')).toBeVisible({timeout:15_000})
    await ui(page,'reader-adaptive').click()
    await expect(reflow(page)).toContainText(/SORTEDPOS/i)
    await searchAndJump(page,'worldwide infrastructure')
    await expect(counter(page)).toHaveText('1 / 71')
    expect(errors).toEqual([])
  })
}
