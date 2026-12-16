import {chromium, expect, test, type BrowserContext, type Page} from '@playwright/test'
import {mkdtemp, readFile, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {card,fixture,observe,openCard,ui} from './qa-helpers'

// Preserve all object offsets. Add legal comments before the final xref
// table and update its location, so the real mixed PDF spans three parts.
async function multiPartPdf() {
  const raw=await readFile(fixture('lab-notes.pdf'))
  const trailer=raw.lastIndexOf('\nstartxref\n')
  const xref=Number.parseInt(raw.subarray(trailer+11).toString('ascii'),10)
  expect(raw.subarray(xref,xref+4).toString()).toBe('xref')
  const padding=Buffer.from(('%'+'.'.repeat(126)+'\n').repeat(8192))
  return Buffer.concat([
    raw.subarray(0,xref),padding,raw.subarray(xref,trailer),
    Buffer.from('\nstartxref\n'+(xref+padding.length)+'\n%%EOF\n')
  ])
}

// Simulate ONLY a failed structured clone for media Blobs in the library.
// The picker, transactions, bytes, workers, service worker and OS-level
// Chromium processes are real. This does not emulate an ONYX provider.
async function denyBlobs(page:Page) {
  await page.evaluate(()=>{
    const add=IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add=function(this:IDBObjectStore,row,...args){
      if (this.transaction.db.name==='universal-reader-library-v1' && row.data instanceof Blob) {
        document.documentElement.dataset.blobFault='1'
        throw new DOMException('Synthetic clone failure','DataCloneError')
      }
      return Reflect.apply(add,this,[row,...args])
    }
  })
}

async function verifyBook(page:Page){
  await expect(card(page)).toHaveAttribute('data-book-status','ready',{timeout:15_000})
  await expect(ui(page,'book-favorite')).toHaveAttribute('aria-pressed','true')
  await openCard(card(page))
  await expect(page.locator('[data-pdf-index="0"] .textLayer')).toContainText('Morning began',{timeout:15_000})
  await ui(page,'reader-notes').click()
  await expect(page.locator('.annotation-item')).toHaveCount(1)
  await ui(page,'reader-panel-close').click()
  await ui(page,'reader-close').click()
}

test('fallback PDF and bookmark survive Chromium process restart offline and .uread restore without Blob writes',async({baseURL},info)=>{
  test.setTimeout(90_000)
  const temp=await mkdtemp(join(tmpdir(),'ur-reader-idb-'))
  const launch=(profile:string)=>chromium.launchPersistentContext(join(temp,profile),{
    executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,
    args:['--no-sandbox','--disable-sync','--no-default-browser-check'],
    viewport:{width:758,height:1024},baseURL,
  })
  const backup=info.outputPath('cold.uread')
  const source=await multiPartPdf()
  let ctx:BrowserContext|undefined
  try {
    ctx=await launch('saved')
    const first=ctx.pages()[0]
    const errors=observe(first)
    await first.goto('/#library')
    await first.waitForFunction(()=>!!navigator.serviceWorker.controller)
    await denyBlobs(first)
    const [chooser]=await Promise.all([
      first.waitForEvent('filechooser'),first.getByRole('button',{name:'Import books'}).click()
    ])
    await chooser.setFiles({name:'sample.pdf',mimeType:'application/pdf',buffer:source})
    await expect(card(first)).toHaveAttribute('data-book-status','ready',{timeout:20_000})
    await expect(first.locator('html')).toHaveAttribute('data-blob-fault','1')
    await ui(first,'book-favorite').click()
    await expect(ui(first,'book-favorite')).toHaveAttribute('aria-pressed','true')
    await openCard(card(first))
    await expect(first.locator('[data-pdf-index="0"] .textLayer')).toContainText('Morning began',{timeout:15_000})
    await ui(first,'reader-bookmark').click()
    await expect(first.locator('.reader-toast')).toHaveText('Saved')
    expect(errors).toEqual([])
    await ctx.close()

    // New Chromium process, same private data directory, no network.
    ctx=await launch('saved')
    await ctx.setOffline(true)
    const next=ctx.pages()[0]
    const coldErrors=observe(next)
    const response=await next.goto('/#library')
    expect(response?.fromServiceWorker()).toBe(true)
    expect(await next.evaluate(()=>navigator.onLine)).toBe(false)
    await verifyBook(next)
    await ui(next,'backup-menu').click()
    const [download]=await Promise.all([next.waitForEvent('download'),ui(next,'export-backup').click()])
    await download.saveAs(backup)
    const raw=await readFile(backup)
    const offset=44+raw.readUInt32LE(8)
    expect(raw.subarray(offset,offset+source.length).equals(source)).toBe(true)
    expect(coldErrors).toEqual([])
    await ctx.close()

    // Different persistent profile, empty IDB. Restore must work despite
    // the same simulated implementation failure; do not rely on old data.
    ctx=await launch('empty')
    const fresh=ctx.pages()[0]
    const restoreErrors=observe(fresh)
    await fresh.goto('/#library')
    await denyBlobs(fresh)
    await ui(fresh,'backup-menu').click()
    await ui(fresh,'backup-files').setInputFiles(backup)
    await ui(fresh,'restore-confirm').click()
    await expect(fresh.getByRole('dialog')).toContainText('Library restored',{timeout:15_000})
    await expect(fresh.locator('html')).toHaveAttribute('data-blob-fault','1')
    await fresh.reload()
    await verifyBook(fresh)
    expect(restoreErrors).toEqual([])
    console.log('Cold and restored PDF:',source.length,'bytes; bookmark, favorite, exact media bytes; browser:',ctx.browser()?.version())
  } finally {
    await ctx?.close()
    await rm(temp,{recursive:true,force:true})
  }
})
