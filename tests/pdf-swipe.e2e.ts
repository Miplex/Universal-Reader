import {expect, test, type Page} from '@playwright/test'
import {chooseText, fixture, noSpill, observe, openFile, ui} from './qa-helpers'

// These are Chromium touch inputs (including native panning and pinch), not
// mocked Reader callbacks. They are not a physical Android or e-ink test.
test.use({hasTouch:true, isMobile:true, viewport:{width:390,height:844}})
test.skip(({browserName})=>browserName!=='chromium', 'Requires Chromium CDP touch dispatch')
const pane = (page:Page) => page.locator('.ur-pdf-port')
const layout = (page:Page) => page.locator('.ur-pdf-controls select')
const current = (page:Page) => page.locator('[data-pdf-index][aria-current=page]')
async function onPage(page:Page, n:number) {
  const counter=await page.evaluate(n => {
    const format=new Intl.NumberFormat(document.documentElement.lang)
    return format.format(n)+' / '+format.format(3)
  },n)
  await expect(page.locator('.reader-counter')).toHaveText(counter)
  await expect(current(page)).toHaveAttribute('data-pdf-index',String(n-1))
  await expect(current(page).locator('canvas')).toBeVisible({timeout:15_000})
}
async function pdf(page:Page) {
  await openFile(page,fixture('lab-notes.pdf'))
  await layout(page).selectOption('single')
  await expect(page.locator('[data-pdf-index]')).toHaveCount(1)
  await onPage(page,1)
}

type Point={x:number,y:number,id:number}
async function surface(page:Page) {
  // Use the visible portion of the active paper, not the toolbar or the margins.
  const box=await current(page).evaluate(el=>{
    const paper=el.getBoundingClientRect(), host=el.closest('.ur-pdf-port')!.getBoundingClientRect()
    const left=Math.max(host.left,paper.left), top=Math.max(host.top,paper.top)
    return {x:(left+Math.min(host.right,paper.right))/2,y:(top+Math.min(host.bottom,paper.bottom))/2}
  })
  return {x:Math.round(box.x),y:Math.round(box.y)}
}

async function touch(page:Page, path:Point[][], interval=0, cancel=false) {
  const cdp=await page.context().newCDPSession(page)
  try {
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:path[0]})
    for (const touchPoints of path.slice(1)) {
      if(interval) await page.waitForTimeout(interval) // intentional finger travel time
      await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints})
    }
    await cdp.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]})
    // Let the touch end and any synthetic click settle before a negative assertion.
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  } finally {await cdp.detach()}
}
async function drag(page:Page, dx:number, dy=0, interval=0, cancel=false) {
  const mid=await surface(page)
  const steps=interval?10:4
  await touch(page,Array.from({length:steps+1},(_,i)=>[{
    id:1,x:Math.round(mid.x+dx*(i/steps-.5)),y:Math.round(mid.y+dy*(i/steps-.5))
  }]),interval,cancel)
}

test('PDF swipe: first/last page, fast and slow single steps, zoom, progress and reopen',async ({page})=>{
  const errors=observe(page)
  await pdf(page)
  await expect(ui(page,'reader-prev')).toBeDisabled()
  await drag(page,160)
  await onPage(page,1)
  await page.getByRole('button',{name:'Zoom out'}).click()
  const zoom=await page.locator('.ur-pdf-controls output').innerText()
  await drag(page,-160)
  await onPage(page,2)
  await expect(page.locator('.reader-turn-cue')).toHaveCount(1)
  await expect(page.locator('.reader-progress')).toHaveAttribute('aria-valuenow','33')
  await expect(page.locator('.ur-pdf-controls output')).toHaveText(zoom)
  await drag(page,-160,3,65)
  await onPage(page,3)
  await expect(ui(page,'reader-next')).toBeDisabled()
  await drag(page,-160)
  await onPage(page,3)
  await drag(page,160)
  await onPage(page,2)
  await ui(page,'reader-close').click()
  await ui(page,'book-open').click()
  await layout(page).selectOption('single')
  await onPage(page,2)
  expect(errors).toEqual([])
})

test('PDF swipe: short, diagonal, cancelled, selected, search drawer and viewport-edge input',async ({page})=>{
  const errors=observe(page)
  await page.setViewportSize({width:1180,height:820})
  await pdf(page)
  await drag(page,-20)
  await onPage(page,1)
  await drag(page,-150,110)
  await onPage(page,1)
  await drag(page,-160,0,0,true)
  await onPage(page,1)
  const y=(await surface(page)).y
  await touch(page,[[{x:1164,y,id:1}],[{x:1080,y,id:1}],[{x:950,y,id:1}]])
  await onPage(page,1)
  await chooseText(current(page).locator('.textLayer'),'Morning began')
  await expect(page.locator('.selection-tools')).toBeVisible()
  await drag(page,-160)
  await onPage(page,1)
  await page.evaluate(()=>window.getSelection()?.removeAllRanges())
  await expect(page.locator('.selection-tools')).toHaveCount(0)
  await ui(page,'reader-search').click()
  await ui(page,'reader-query').fill('coast')
  await expect(ui(page,'reader-next')).toBeDisabled()
  await drag(page,-160)
  await onPage(page,1)
  await ui(page,'reader-panel-close').click()
  await drag(page,-160)
  await onPage(page,2)
  expect(errors).toEqual([])
})

test('PDF swipe: vertical single/continuous scrolling, spread and zoomed horizontal pan are native',async ({page})=>{
  const errors=observe(page)
  await page.setViewportSize({width:844,height:390})
  await pdf(page)
  const top=()=>pane(page).evaluate(el=>el.scrollTop)
  await drag(page,2,-104,26)
  await expect.poll(top).toBeGreaterThan(20)
  await onPage(page,1)
  await layout(page).selectOption('continuous')
  await drag(page,-160)
  await onPage(page,1)
  const before=await top()
  await drag(page,0,-104,26)
  await expect.poll(top).toBeGreaterThan(before+20)
  await layout(page).selectOption('spread')
  await expect(page.locator('[data-pdf-index]')).toHaveCount(2)
  await drag(page,-160)
  await onPage(page,1)
  await layout(page).selectOption('single')
  await page.getByRole('button',{name:'Zoom in'}).click()
  const left=()=>pane(page).evaluate(el=>el.scrollLeft)
  await expect.poll(left).toBeGreaterThan(20)
  const from=await left()
  await drag(page,-160,0,18)
  await expect.poll(left).toBeGreaterThan(from+10)
  await onPage(page,1)
  expect(errors).toEqual([])
})

test('PDF swipe: a two-finger pinch zooms the viewport without turning a page',async ({page})=>{
  const errors=observe(page)
  await pdf(page)
  const {x,y}=await surface(page)
  const scale=()=>page.evaluate(()=>visualViewport!.scale)
  const before=await scale()
  await touch(page,Array.from({length:9},(_,i)=>[
    {x:x-28-i*14,y,id:1},{x:x+28+i*14,y,id:2}
  ]),15)
  await expect.poll(scale).toBeGreaterThan(before+.05)
  await onPage(page,1)
  expect(errors).toEqual([])
})

test('PDF swipe: sensitivity, opt-out and opt-in vibration calls via the reader settings',async ({page})=>{
  const errors=observe(page)
  // Spy only on the optional Web API. No claim that hardware physically vibrated.
  await page.addInitScript(()=>{
    let calls=0
    Object.defineProperty(navigator,'vibrate',{value:()=>{calls++;return true}})
    Object.defineProperty(window,'vibrationCalls',{get:()=>calls})
  })
  const vibrations=()=>page.evaluate(()=>Reflect.get(window,'vibrationCalls'))
  await pdf(page)
  await ui(page,'reader-appearance').click()
  const gestures=ui(page,'reader-gestures')
  await gestures.getByLabel('Swipe sensitivity').selectOption('low')
  await gestures.getByLabel('Swipe to turn pages').uncheck()
  await ui(page,'reader-panel-close').click()
  await drag(page,-160)
  await onPage(page,1)
  await ui(page,'reader-appearance').click()
  await gestures.getByLabel('Swipe to turn pages').check()
  await ui(page,'reader-panel-close').click()
  await drag(page,-75)
  await onPage(page,1)
  await drag(page,-160)
  await onPage(page,2)
  expect(await vibrations()).toBe(0)
  await ui(page,'reader-appearance').click()
  await gestures.getByLabel('Swipe sensitivity').selectOption('high')
  await gestures.getByLabel('Vibrate on supported devices').check()
  await ui(page,'reader-panel-close').click()
  await drag(page,-75)
  await onPage(page,3)
  await drag(page,-160)
  await onPage(page,3)
  expect(await vibrations()).toBe(1)
  expect(errors).toEqual([])
})

test('PDF swipe: Arabic RTL at 140% keeps physical direction, counter and toolbar after rotation',async ({page})=>{
  const errors=observe(page)
  await page.setViewportSize({width:320,height:568})
  await page.goto('/#settings')
  await ui(page,'app-language').selectOption('ar')
  await ui(page,'ui-font-slider').press('End')
  await pdf(page)
  await expect(page.locator('html')).toHaveAttribute('dir','rtl')
  const fits=async()=>{
    await noSpill(page)
    for (const bar of ['.reader-top','.reader-toolbar','.ur-pdf-controls']) {
      expect(await page.locator(bar).evaluate(el=>el.scrollWidth-el.clientWidth),bar).toBeLessThanOrEqual(1)
    }
    await expect(ui(page,'reader-next')).toBeInViewport({ratio:.95})
    await expect(ui(page,'reader-focus')).toBeInViewport({ratio:.95})
  }
  await fits()
  await drag(page,-150)
  await onPage(page,2)
  await page.setViewportSize({width:568,height:320})
  await fits()
  await onPage(page,2)
  await drag(page,150)
  await onPage(page,1)
  expect(errors).toEqual([])
})
