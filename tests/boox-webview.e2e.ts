import {expect, test, type Page} from '@playwright/test'
import {fixture, observe} from './qa-helpers'

// Also runnable with an older CHROMIUM_PATH. Do not use Playwright visibility
// selectors here: its current injected helpers call Element.checkVisibility,
// which doesn't exist in the Chromium versions this regression covers.
test.use({serviceWorkers:'block',viewport:{width:768,height:1024}})

async function click(page:Page,id:string) {
  await page.waitForFunction(name=>!!document.querySelector('[data-testid="'+name+'"]'),id)
  await page.evaluate(name=>document.querySelector<HTMLElement>('[data-testid="'+name+'"]')!.click(),id)
}

async function journey(page:Page) {
  const errors=observe(page)
  const workers:string[]=[]
  page.on('worker',worker=>workers.push(new URL(worker.url()).pathname))
  await page.goto('/#library')
  await page.setInputFiles('[data-testid=import-files]',fixture('lab-notes.pdf'))
  await page.waitForFunction(()=>!!document.querySelector('[data-book-status="ready"]'))
  expect(await page.evaluate(()=>document.body.innerText)).toContain('Field guide')
  expect(workers.some(url=>url.endsWith('/ur-pdf/worker.js'))).toBe(true)
  await click(page,'book-open')
  await page.waitForFunction(()=>document.querySelector('[data-pdf-index="0"] .textLayer')?.textContent?.includes('Morning began'))
  // A text layer alone is insufficient: older PDF.js workers may stop the
  // operator list at the first embedded font, leaving the whole canvas white.
  const pixels=await page.evaluate(()=>{
    const canvas=document.querySelector<HTMLCanvasElement>('[data-pdf-index="0"] canvas')!
    const ctx=canvas.getContext('2d')!
    const rect=canvas.getBoundingClientRect()
    const bytes=ctx.getImageData(0,0,canvas.width,Math.floor(canvas.height*.38)).data
    let ink=0, paper=0
    for(let i=0;i<bytes.length;i+=4) if(bytes[i+3]>200) {
      if(bytes[i]<100)ink++
      if(bytes[i]>240)paper++
    }
    const front=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height*.18)
    const controls=document.querySelector('[data-testid=reader-next]')!.getBoundingClientRect()
    return {ink,paper,front:front?.closest('[data-pdf-index]')?.getAttribute('data-pdf-index'),
      reachable:controls.top>=0 && controls.bottom<=window.innerHeight+1}
  })
  expect(pixels.ink).toBeGreaterThan(500)
  expect(pixels.paper).toBeGreaterThan(500)
  expect(pixels.front).toBe('0')
  expect(pixels.reachable).toBe(true)
  await click(page,'reader-adaptive')
  const reflow=()=>page.waitForFunction(()=>document.querySelector<HTMLElement>('.reader-article')?.innerText?.includes('Morning began'))
  await reflow()
  await page.reload()
  await reflow()
  expect(errors).toEqual([])
}

test('WebView: unmodified browser, PDF pixels, page stacking, controls, adaptive text and reload',async({page})=>{
  await journey(page)
})

test('WebView: missing APIs in UI and parser do not break stored PDFs',async({page})=>{
  // Controlled capability simulation, not OEM firmware emulation.
  const missing=`
    delete AbortSignal.prototype.throwIfAborted;
    delete Promise.withResolvers;
    delete Object.hasOwn;
    delete Array.prototype.at;
    delete String.prototype.at;
    delete Object.getPrototypeOf(Uint8Array.prototype).at;
    delete ArrayBuffer.prototype.transferToFixedLength;
    delete globalThis.structuredClone;
  `
  await page.addInitScript({content:missing})
  let parserLoads=0
  await page.route('**/ur-pdf/worker.js',async route=>{
    const response=await route.fetch()
    parserLoads++
    await route.fulfill({response,body:missing+await response.text()})
  })
  await journey(page)
  expect(parserLoads).toBeGreaterThan(0)
})

test('WebView: legacy CSS font scale and gestures work after reload',async({page})=>{
  const errors=observe(page)
  await page.setViewportSize({width:320,height:568})
  await page.goto('/#settings')
  await page.waitForFunction(()=>!!document.querySelector('[data-testid="ui-font-increase"]'))
  const readFont=()=>page.evaluate(()=>parseFloat(getComputedStyle(document.querySelector('nav a')!).fontSize))
  const before=await readFont()
  for(let i=0;i<8;i++)await click(page,'ui-font-increase')
  expect(await readFont()).toBeCloseTo(before*1.4,1)
  await page.evaluate(()=>document.querySelector<HTMLButtonElement>('[data-appearance=reading]')!.click())
  await page.waitForFunction(()=>!!document.querySelector('[data-testid="reader-gestures"]'))
  await page.evaluate(()=>document.querySelector<HTMLInputElement>('[data-testid="reader-gestures"] input')!.click())
  await page.reload()
  await page.waitForFunction(()=>!!document.querySelector('[data-testid="ui-font-increase"]'))
  expect(await readFont()).toBeCloseTo(before*1.4,1)
  await page.evaluate(()=>document.querySelector<HTMLButtonElement>('[data-appearance=reading]')!.click())
  await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('[data-testid="reader-gestures"] input')?.checked===false)
  const spill=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
  expect(spill).toBeLessThanOrEqual(1)
  expect(errors).toEqual([])
})
