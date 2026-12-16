// Run against the built PWA: CHROMIUM_PATH=/path/to/chromium node tests/typography-cold.mjs
import { chromium, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { createReadStream,statSync } from 'node:fs'
import { mkdtemp,rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname,resolve,sep } from 'node:path'

const root=resolve('dist')
const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.webmanifest':'application/manifest+json'}
const server=createServer((req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost')
    const path=resolve(root,'.'+(url.pathname==='/'?'/index.html':decodeURIComponent(url.pathname)))
    if(!path.startsWith(root+sep)||!statSync(path).isFile())throw new Error('Not found')
    res.setHeader('Content-Type',mime[extname(path)]??'application/octet-stream')
    const stream=createReadStream(path)
    stream.on('error',()=>res.destroy())
    stream.pipe(res)
  } catch { res.writeHead(404).end() }
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
const profile=await mkdtemp(resolve(tmpdir(),'ur-text-cold-'))
const launch=()=>chromium.launchPersistentContext(profile,{
  executablePath:process.env.CHROMIUM_PATH, headless:true, args:['--no-sandbox'],viewport:{width:390,height:844},
})
let context
try {
  context=await launch()
  let page=context.pages()[0]
  await page.goto(origin+'/#library')
  await page.getByTestId('import-files').setInputFiles('fixtures/desk.md')
  await page.getByTestId('book-open').click()
  await expect(page.locator('[data-section-content]')).toBeVisible()
  await page.getByTestId('reader-appearance').click()
  await page.getByTestId('reader-typography-scope').selectOption('book')
  await page.getByTestId('reader-font-slider').press('End')
  await expect(page.locator('.reader-article')).toHaveCSS('font-size','54px')
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await page.getByTestId('reader-panel-close').click()
  const url=page.url()
  await context.close()
  await new Promise(r=>server.close(r))
  context=await launch()
  await context.setOffline(true)
  page=context.pages()[0]
  const response=await page.goto(url)
  expect(response.fromServiceWorker()).toBe(true)
  await expect(page.locator('[data-section-content]')).toBeVisible()
  await expect(page.locator('.reader-article')).toHaveCSS('font-size','54px')
  await page.getByTestId('reader-appearance').click()
  await expect(page.getByTestId('reader-typography-scope')).toHaveValue('book')
  console.log('PASS: a new offline Chromium process restored the document, scope and 54 px per-book override after the host stopped.')
} finally {
  await context?.close()
  if(server.listening)await new Promise(r=>server.close(r))
  await rm(profile,{recursive:true,force:true})
}
