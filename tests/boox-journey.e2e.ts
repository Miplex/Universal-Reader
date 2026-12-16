import {test,expect,type Page,type BrowserContext} from '@playwright/test'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {card,fixture,nav,noSpill,observe,openCard,ui} from './qa-helpers'

const ready = (p:Page) => p.locator('[data-testid=book-card][data-book-status=ready]')
const textAt = (p:Page,index=0) => p.locator('[data-pdf-index="'+index+'"] .textLayer')
const failure = (p:Page) => p.locator('[data-import-state=failed] [role=alert]')
const input = (p:Page) => ui(p,'import-files')
const file = (name:string,buffer:Buffer) => ({name,mimeType:'application/pdf',buffer})
const mixed = () => readFile(fixture('lab-notes.pdf'))
const timeout = 20_000

// Optional, private-data-free manual test kit. Never overwrite a prior kit.
async function keepSample(name:string,data:Buffer){
  const dir=process.env.UR_BOOX_KIT_DIR
  if(!dir)return
  await mkdir(dir,{recursive:true})
  await writeFile(join(dir,name),data,{flag:'wx'})
}


// Real cross-referenced PDF files, generated offline with synthetic content.
// Text pages are intentionally uncompressed to exercise multi-range reads.
// An optional JPEG replaces all text: no hidden OCR text layer or PDF font.
function pdf(title:string,pages=1,jpeg?:Buffer) {
  const parts:Buffer[] = []
  const offsets:number[] = [0]
  let offset = 0
  const add = (value:Buffer|string) => {
    const bytes = typeof value==='string' ? Buffer.from(value,'latin1') : value
    parts.push(bytes)
    offset+=bytes.length
  }
  const object = (header:string, stream?:Buffer) => {
    add(offsets.push(offset)-1+' 0 obj\n<< '+header)
    if (stream) {
      add(' /Length '+stream.length+' >>\nstream\n')
      add(stream)
      add('\nendstream')
    } else add(' >>')
    add('\nendobj\n')
  }
  add('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
  object('/Type /Catalog /Pages 2 0 R')
  const kids=Array.from({length:pages},(_,i)=>(i*2+5)+' 0 R').join(' ')
  object('/Type /Pages /Kids ['+kids+'] /Count '+pages)
  object('/Title ('+title+')')
  if(jpeg) object('/Type /XObject /Subtype /Image /Width 612 /Height 792 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',jpeg)
  else object('/Type /Font /Subtype /Type1 /BaseFont /Helvetica')
  const resource = jpeg?'/XObject << /I 4 0 R >>':'/Font << /F 4 0 R >>'
  for(let n=1;n<=pages;n++){
    object('/Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << '+resource+' >> /Contents '+(n*2+4)+' 0 R')
    let commands='q 612 0 0 792 0 0 cm /I Do Q'
    if(!jpeg){
      commands='BT /F 10 Tf 30 755 Td 12 TL (Buoy '+n+' of '+pages+') Tj\n'
      const lines=pages>1?58:1
      for(let k=1;k<=lines;k++) commands+='T* (Chart '+n+'/'+k+': harbor salinity, the east channel and the direction of the current.) Tj\n'
      commands+='ET'
    }
    object('',Buffer.from(commands))
  }
  const start=offset
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
  for(const value of offsets.slice(1)) add(String(value).padStart(10,'0')+' 00000 n \n')
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R /Info 3 0 R >>\nstartxref\n'+start+'\n%%EOF\n')
  return Buffer.concat(parts)
}

async function rasterScan(p:Page){
  const image = await p.evaluate(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=612;canvas.height=792
    const ctx=canvas.getContext('2d')!
    ctx.fillStyle='white'
    ctx.fillRect(0,0,612,792)
    ctx.fillStyle='black'
    ctx.font='bold 28px sans-serif'
    for(let n=1;n<=12;n++)ctx.fillText('Scanned harbor report '+n,56,n*55)
    return canvas.toDataURL('image/jpeg',.9).split(',')[1]
  })
  return pdf('Raster atlas',1,Buffer.from(image,'base64'))
}

test('PDF matrix: real text, image-only scan and mixed multipage files; offline reopen and import',async({page,context})=>{
  test.setTimeout(90_000)
  const errors=observe(page)
  await page.goto('/#library')
  await page.waitForFunction(()=>!!navigator.serviceWorker?.controller)
  const scan=await rasterScan(page)
  const files=[file('text.pdf',pdf('Tide index')),file('scan.pdf',scan),file('field.pdf',await mixed())]
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('button',{name:'Import books'}).click()])
  expect(chooser.isMultiple()).toBe(true)
  await chooser.setFiles(files)
  await expect(ready(page)).toHaveCount(3,{timeout})
  await openCard(ready(page).filter({hasText:'Tide index'}))
  await expect(textAt(page)).toContainText('Buoy 1 of 1',{timeout})
  await ui(page,'reader-close').click()
  await openCard(ready(page).filter({hasText:'Raster atlas'}))
  const canvas=page.locator('[data-pdf-index="0"] canvas')
  await expect(canvas).toBeVisible({timeout})
  await expect.poll(()=>canvas.evaluate((el:HTMLCanvasElement)=>{
    const data=el.getContext('2d')!.getImageData(0,0,el.width,el.height).data
    let ink=0,paper=0
    for(let i=0;i<data.length;i+=4)if(data[i+3]>200) {
      if(data[i]<50) ink++
      if(data[i]>245) paper++
    }
    return Math.min(ink,paper)
  }),{timeout}).toBeGreaterThan(500)
  expect((await textAt(page).allTextContents()).join('').trim()).toBe('')
  await ui(page,'reader-close').click()
  await openCard(ready(page).filter({hasText:'Field guide'}))
  await expect(textAt(page)).toContainText('Morning began',{timeout})
  await page.getByRole('combobox',{name:'Page layout'}).selectOption('single')
  await ui(page,'reader-next').click()
  await expect(page.locator('[data-pdf-index="1"] canvas')).toBeVisible({timeout})
  await ui(page,'reader-bookmark').click()
  await expect(page.locator('.reader-toast')).toHaveText('Saved')
  await ui(page,'reader-close').click()
  await expect(card(page)).toHaveCount(3)
  await page.close()
  await context.setOffline(true)
  const reopened=await context.newPage()
  const offlineErrors=observe(reopened)
  const res=await reopened.goto('/#library')
  expect(res?.fromServiceWorker()).toBe(true)
  await expect(ready(reopened)).toHaveCount(3)
  await openCard(ready(reopened).filter({hasText:'Field guide'}))
  await expect(reopened.locator('[data-pdf-index="1"] canvas')).toBeVisible({timeout})
  await ui(reopened,'reader-notes').click()
  await expect(reopened.locator('.annotation-item')).toHaveCount(1)
  await ui(reopened,'reader-panel-close').click()
  await ui(reopened,'reader-close').click()
  await input(reopened).setInputFiles(file('offline.pdf',pdf('Offline harbor')))
  await expect(ready(reopened)).toHaveCount(4,{timeout})
  await openCard(ready(reopened).filter({hasText:'Offline harbor'}))
  await expect(textAt(reopened)).toContainText('Buoy 1 of 1',{timeout})
  expect([...errors,...offlineErrors]).toEqual([])
  for(const sample of files)await keepSample(sample.name,sample.buffer)
})

test('large text PDF: 4096 unique pages, first and last page rendered, bounded canvases',async({page},info)=>{
  test.setTimeout(90_000)
  const errors=observe(page)
  await page.setViewportSize({width:390,height:844})
  await page.goto('/#library')
  const path=info.outputPath('atlas.pdf')
  const source=pdf('Deep water atlas',4096)
  expect(source.length).toBeGreaterThan(16*1024*1024)
  await writeFile(path,source)
  const start=performance.now()
  await input(page).setInputFiles(path)
  await expect(ready(page)).toHaveCount(1,{timeout:40_000})
  const added=performance.now()
  await openCard(ready(page))
  await expect(textAt(page)).toContainText('Buoy 1 of 4096',{timeout})
  const first=performance.now()
  await ui(page,'reader-contents').click()
  await page.getByRole('spinbutton').fill('4096')
  await page.getByRole('button',{name:'Go',exact:true}).click()
  if(await ui(page,'reader-panel-close').isVisible())await ui(page,'reader-panel-close').click()
  await expect(textAt(page,4095)).toContainText('Buoy 4096 of 4096',{timeout})
  const canvases=await page.locator('[data-pdf-index] canvas').count()
  expect(canvases).toBeGreaterThan(0)
  expect(canvases).toBeLessThanOrEqual(16)
  console.log('Large PDF, Chromium:',{bytes:source.length,readyMs:Math.round(added-start),
    firstMs:Math.round(first-added),lastMs:Math.round(performance.now()-first),canvases})
  await noSpill(page)
  expect(errors).toEqual([])
  await keepSample('optional-stress-4096-pages-22MB.pdf',source)
})

// Simulate specific *browser API failures*, never Android firmware or a real
// full disk. Intercept only the primary book write; the actual IDB transaction,
// abort, recovery, chunk handling, parsing, UI and exports remain unmocked.
async function failWrites(page:Page,error:string){
  await page.evaluate(name=>{
    for(const method of ['add','put'] as const){
      const original=IDBObjectStore.prototype[method]
      IDBObjectStore.prototype[method]=function(this:IDBObjectStore,row,...args) {
        if(this.name==='files' && row.data instanceof Blob){
          document.documentElement.dataset.simulatedFault=name
          throw new DOMException('QA-only content://private/secret-stem.pdf',name)
        }
        return Reflect.apply(original,this,[row,...args])
      }
      window.addEventListener('qa:repair',()=>{IDBObjectStore.prototype[method]=original},{once:true})
    }
  },error)
}

async function exportLog(page:Page){
  const panel=ui(page,'import-diagnostics')
  if(!await ui(page,'export-import-log').isVisible())await panel.locator('summary').click()
  const [download]=await Promise.all([page.waitForEvent('download'),ui(page,'export-import-log').click()])
  expect(download.suggestedFilename()).toMatch(/\.json$/)
  const text=await readFile(await download.path(),'utf8')
  expect(text).not.toMatch(/QA-only|secret-stem|content:\/\/|Buoy|Chart |salinity|Private document|\.pdf\b|\/storage\/|\/data\/user\//i)
  const log=JSON.parse(text)
  expect(log.schema).toBe(1)
  expect(log.device.capacitor).toBeTruthy()
  expect(log.device.chromium).toBeTruthy()
  const ids=log.operations.map((op:{id:string})=>op.id)
  expect(new Set(ids).size).toBe(ids.length)
  return log
}

test.describe('injected storage and processor failures',()=>{
  test.use({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true})
  for(const [name,message] of [
    ['QuotaExceededError','Not enough local storage'],
    ['InvalidStateError','Local storage is unavailable'],
    ['AbortError','Import interrupted'],
  ])test(name+' simulation: no partial book; local error, redacted diagnostic and retry',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    await input(page).setInputFiles(fixture('harbor.txt'))
    await expect(ready(page)).toHaveCount(1)
    await failWrites(page,name)
    await input(page).setInputFiles(file('secret-stem.pdf',pdf('Private document')))
    await expect(failure(page)).toContainText(message)
    await expect(page.locator('html')).toHaveAttribute('data-simulated-fault',name)
    await expect(card(page)).toHaveCount(1)
    await expect(page.locator('body')).not.toContainText('content://')
    await expect(page.locator('body')).not.toContainText(name)
    const report=await exportLog(page)
    expect(report.operations).toHaveLength(2)
    const op=report.operations.find((o:{mime:string})=>o.mime==='application/pdf')
    expect(op).toMatchObject({picker:'web',scheme:'file'})
    expect(op.durationMs).toBeGreaterThanOrEqual(0)
    expect(op.stages).toContainEqual(expect.objectContaining({
      stage:'storage',exception:expect.objectContaining({name,message:expect.any(String),stack:expect.any(Array)})
    }))
    await noSpill(page)
    await page.evaluate(()=>window.dispatchEvent(new Event('qa:repair')))
    await page.locator('[data-import-action=retry]').click()
    await expect(ready(page)).toHaveCount(2,{timeout})
    await page.reload()
    await expect(ready(page)).toHaveCount(2)
    await openCard(ready(page).filter({hasText:'Private document'}))
    await expect(textAt(page)).toContainText('Buoy 1 of 1',{timeout})
    expect(errors).toEqual([])
  })

  test('DataCloneError simulation: chunk fallback, reload and byte-exact backup',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    await expect(input(page)).toBeAttached()
    await failWrites(page,'DataCloneError')
    const bytes=pdf('Private document',512)
    await input(page).setInputFiles(file('secret-stem.pdf',bytes))
    await expect(page.locator('html')).toHaveAttribute('data-simulated-fault','DataCloneError')
    await expect(ready(page)).toHaveCount(1,{timeout})
    const report=await exportLog(page)
    expect(report.operations).toHaveLength(1)
    expect(report.operations[0]).toMatchObject({size:bytes.length,picker:'web',backend:'idb-chunks'})
    await ui(page,'clear-import-log').click()
    await page.reload()
    await expect(ready(page)).toHaveCount(1)
    await openCard(ready(page))
    await expect(textAt(page)).toContainText('Buoy 1 of 512',{timeout})
    await ui(page,'reader-close').click()
    await ui(page,'backup-menu').click()
    const [download]=await Promise.all([page.waitForEvent('download'),ui(page,'export-backup').click()])
    const data=await readFile(await download.path())
    expect(data.subarray(0,8).toString()).toBe('UREAD01\n')
    const start=44+data.readUInt32LE(8)
    expect(data.subarray(start,start+bytes.length).equals(bytes)).toBe(true)
    expect(errors).toEqual([])
  })

  test('reload mid-PDF inspection: restart from committed bytes, no second file selection',async({page})=>{
    const errors=observe(page)
    let release!:()=>void
    const gate=new Promise<void>(resolve=>{release=resolve})
    const worker=/\/ur-pdf\/worker\.js(?:\?.*)?$/
    await page.route(worker,async route=>{
      await gate
      await route.abort().catch(()=>{})
    },{times:1})
    await page.goto('/#library')
    try{
      const request=page.waitForRequest(worker,{timeout:10_000})
      await input(page).setInputFiles(file('in-flight.pdf',pdf('River ledger')))
      await request
      await expect(card(page)).toHaveAttribute('data-book-status','processing')
      await page.reload({waitUntil:'domcontentloaded'})
    }finally{release()}
    await expect(ready(page)).toHaveCount(1,{timeout})
    await openCard(ready(page))
    await expect(textAt(page)).toContainText('Buoy 1 of 1',{timeout})
    expect(errors).toEqual([])
  })

  test('failed PDF worker load: saved book survives; after reload Retry opens original bytes',async({page})=>{
    const errors=observe(page)
    await page.route(/\/ur-pdf\/worker\.js(?:\?.*)?$/,route=>route.abort())
    await page.goto('/#library')
    await input(page).setInputFiles(fixture('lab-notes.pdf'))
    await expect(failure(page)).toContainText('PDF processing failed',{timeout})
    await expect(card(page)).toHaveCount(1)
    await page.unrouteAll()
    await page.reload()
    await expect(ui(page,'book-retry')).toHaveCount(1)
    await ui(page,'book-retry').click()
    await expect(ready(page)).toHaveCount(1,{timeout})
    await openCard(ready(page))
    await expect(textAt(page)).toContainText('Morning began',{timeout})
    expect(errors).toEqual([])
  })
})

const baseline=process.env.UR_BOOX_BASELINE_DIST
async function previousVersion(context:BrowserContext){
  // Same origin, V1.1.0 static release bytes, then V1.1.1 without the route.
  await context.route(/^http:\/\/127\.0\.0\.1:\d+\//,async route=>{
    const path=decodeURIComponent(new URL(route.request().url()).pathname.slice(1))||'index.html'
    if(path.includes('..')||path.includes('\\'))return route.abort()
    await route.fulfill({path:join(baseline!,path)})
  })
}

if(baseline)test.describe('released V1.1.0 controls',()=>{
  test.use({serviceWorkers:'block'})
  test('same injected Blob DataCloneError fails in V1.1.0, without identifying the device cause',async({page,context})=>{
    await previousVersion(context)
    await page.goto('/#library')
    await expect(input(page)).toBeAttached()
    await failWrites(page,'DataCloneError')
    await input(page).setInputFiles(file('secret-stem.pdf',pdf('Private document',512)))
    await expect(page.locator('html')).toHaveAttribute('data-simulated-fault','DataCloneError')
    await expect(failure(page)).toBeVisible()
    await expect(card(page)).toHaveCount(0)
  })

  test('V1.1.0 → current: both in-place and .uread preserve mixed PDF, EPUB, bookmark, page, language and appearance',async({browser,page,context,baseURL},info)=>{
    test.setTimeout(75_000)
    await previousVersion(context)
    await page.goto('/#library')
    await input(page).setInputFiles([fixture('lab-notes.pdf'),fixture('island.epub')])
    await expect(ready(page)).toHaveCount(2,{timeout})
    const oldPDF=ready(page).filter({hasText:'Field guide'})
    await oldPDF.getByTestId('book-favorite').click()
    await expect(oldPDF.getByTestId('book-favorite')).toHaveAttribute('aria-pressed','true')
    await openCard(oldPDF)
    await expect(textAt(page)).toContainText('Morning began',{timeout})
    await page.getByRole('combobox',{name:'Page layout'}).selectOption('single')
    await ui(page,'reader-next').click()
    await expect(page.locator('[data-pdf-index="1"] canvas')).toBeVisible({timeout})
    await ui(page,'reader-bookmark').click()
    await expect(page.locator('.reader-toast')).toHaveText('Saved')
    await ui(page,'reader-close').click()
    await nav(page,'settings').click()
    await page.locator('[data-mode-choice=dark]').click()
    await ui(page,'app-language').selectOption('ar')
    await nav(page,'library').click()
    await ui(page,'backup-menu').click()
    const [download]=await Promise.all([page.waitForEvent('download'),ui(page,'export-backup').click()])
    const backup=info.outputPath('old-reader.uread')
    await download.saveAs(backup)
    const verify=async (p:Page)=>{
      await p.reload()
      await expect(ui(p,'import-diagnostics')).toBeAttached() // new build; not the old route or an old SW cache
      await expect(p.locator('html')).toHaveAttribute('dir','rtl')
      await expect(p.locator('html')).toHaveAttribute('data-mode','dark')
      await expect(ready(p)).toHaveCount(2)
      await expect(ready(p).filter({hasText:'Island mornings'})).toHaveCount(1)
      const book=ready(p).filter({hasText:'Field guide'})
      await expect(book.getByTestId('book-favorite')).toHaveAttribute('aria-pressed','true')
      await openCard(book)
      await expect(p.locator('[data-pdf-index="1"][aria-current="page"] canvas')).toBeVisible({timeout})
      await ui(p,'reader-notes').click()
      await expect(p.locator('.annotation-item')).toHaveCount(1)
    }
    await context.unrouteAll()
    await verify(page)
    const clean=await browser.newContext({baseURL,serviceWorkers:'block'})
    try{
      const fresh=await clean.newPage()
      await fresh.goto('/#library')
      await ui(fresh,'backup-menu').click()
      await ui(fresh,'backup-files').setInputFiles(backup)
      await ui(fresh,'restore-confirm').click()
      await expect(fresh.getByRole('dialog')).toContainText(/Library restored|تمت استعادة المكتبة/)
      await verify(fresh)
    }finally{await clean.close()}
  })
})

// This substitutes only the Android plugin replies, the system picker, and
// Capacitor's internal file URL. It is NOT Android/WebView, SAF, or hardware QA.
// Capacitor's JS proxy, production UI and full document pipeline are exercised.
type Selected = {name:string; bytes:Buffer; mime?:string; chunkOnly?:boolean}|{error:string}
type BridgeArgs = {name:string;data:string;index:number;offset:number;session:string;size:number}
async function androidReplies(page:Page,sdk:number){
  const state={
    next:[] as Selected[], attempts:0, closed:0, environments:0,
    stages:[] as number[], offsets:[] as number[], fetches:[] as number[],
    exports:[] as Buffer[], unexpected:[] as string[],
    hold:undefined as Promise<void>|undefined,
  }
  const session='2aa1461a-26f8-4312-94c9-fb8b260f351f'
  const path='/data/user/0/app.universalreader.reader.preview111/cache/reader-import/8f7cf528-4c82-4aea-8925-81ffb452bbc2.bin'
  let current:Selected|undefined
  let writing=Buffer.alloc(0),length=0
  const fail=(message:string)=>{state.unexpected.push(message);return {bridgeError:'read'}}
  await page.route('**/_capacitor_file_/**',async route=>{
    if(!current||'error' in current) {fail('fetch outside stage');return route.abort()}
    state.fetches.push(state.stages.at(-1)!)
    if(current.chunkOnly)return route.fulfill({status:404})
    return route.fulfill({contentType:'application/octet-stream',body:current.bytes})
  })
  await page.exposeFunction('qaBridge',async (plugin:string,method:string,args:BridgeArgs)=>{
    if(plugin==='App'&&method==='removeListener')return
    if(plugin==='ReaderBackup'){
      switch(method){
        case 'begin':
          if(args.name!=='reader-import-diagnostics.json')return fail('report filename')
          writing=Buffer.alloc(0);length=args.size
          return {cancelled:false}
        case 'write':
          if(writing.length!==args.offset)return fail('report offset')
          writing=Buffer.concat([writing,Buffer.from(args.data,'base64')])
          return
        case 'finish':
          if(writing.length!==length)return fail('short report')
          state.exports.push(writing)
          return
      }
    }
    if(plugin!=='ReaderImport')return fail(plugin+'.'+method)
    if(method==='getEnvironment'){
      state.environments++
      return {manufacturer:'TEST',model:'Simulated device',sdk,release:sdk===30?'11':'14',
        webViewPackage:'test.webview',webViewVersion:'103.0.1.2'}
    }
    if(method==='pick'){
      state.attempts++
      return state.next.length?{cancelled:false,session,count:state.next.length}:{cancelled:true}
    }
    if(args.session!==session)return fail('wrong session')
    if(method==='close'){state.closed++;current=undefined;return}
    if(method==='discard'){current=undefined;return}
    if(method==='stage'){
      state.stages.push(args.index)
      if(state.hold)await state.hold
      current=state.next[args.index]
      if(!current)return fail('unknown selection')
      if('error' in current)return {bridgeError:current.error}
      return {name:current.name,mime:current.mime??'application/pdf',size:current.bytes.length,path}
    }
    if(method==='chunk'&&current&&'bytes' in current){
      state.offsets.push(args.offset)
      return {data:current.bytes.subarray(args.offset,args.offset+192*1024).toString('base64')}
    }
    return fail(method)
  })
  await page.addInitScript(()=>{
    const methods=(names:string[])=>names.map(name=>({name,rtype:'promise'}))
    Object.assign(window,{
      androidBridge:{},
      Capacitor:{
        getPlatform:()=> 'android',
        isNativePlatform:()=>true,
        convertFileSrc:(path:string)=>location.origin+'/_capacitor_file_'+path,
        PluginHeaders:[
          {name:'App',methods:[{name:'addListener',rtype:'callback'},...methods(['removeListener','exitApp'])]},
          {name:'ReaderImport',methods:methods(['pick','stage','discard','close','chunk','getEnvironment'])},
          {name:'ReaderBackup',methods:methods(['begin','write','finish','abort'])},
        ],
        nativeCallback:()=> 'mock-listener',
        async nativePromise(plugin:string,method:string,data:BridgeArgs){
          const bridge=(window as unknown as {qaBridge:(p:string,m:string,d:BridgeArgs)=>Promise<{bridgeError?:string}|undefined>}).qaBridge
          const reply=await bridge(plugin,method,data)
          if(reply?.bridgeError)throw Object.assign(new Error('content://private/QA-only/secret-stem.pdf'),{code:reply.bridgeError})
          return reply
        }
      }
    })
  })
  await page.goto('/#library')
  await expect.poll(()=>state.environments).toBeGreaterThan(0)
  await expect(ui(page,'import-trigger')).toBeVisible()
  return state
}

test.describe('simulated Capacitor responses in Chromium, not device tests',()=>{
  test.use({serviceWorkers:'block',viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  test('SDK 30: cancel picker; multi-document direct transfer, denied item and 192 KiB chunk fallback',async({page})=>{
    const errors=observe(page)
    const mock=await androidReplies(page,30)
    const trigger=ui(page,'import-trigger')
    await trigger.click()
    await expect.poll(()=>mock.attempts).toBe(1)
    await expect(trigger).toBeEnabled()
    await expect(card(page)).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(mock.stages).toHaveLength(0)
    const large=pdf('Private document',110)
    mock.next=[
      {name:'secret-stem',mime:'application/octet-stream',bytes:await mixed()},
      {error:'access'},
      {name:'book.pdf',bytes:large,chunkOnly:true},
    ]
    await trigger.click()
    await expect(ui(page,'native-import-error')).toContainText('File access denied',{timeout})
    await expect(ready(page)).toHaveCount(2,{timeout})
    await expect(trigger).toBeEnabled()
    expect(mock.stages).toEqual([0,1,2])
    expect(mock.fetches).toEqual([0,2])
    expect(mock.offsets).toEqual(Array.from({length:Math.ceil(large.length/(192*1024))},(_,i)=>i*192*1024))
    expect(mock.closed).toBe(1)
    await noSpill(page)
    await ui(page,'import-diagnostics').locator('summary').click()
    await ui(page,'export-import-log').click()
    await expect.poll(()=>mock.exports.length).toBe(1)
    const text=mock.exports[0].toString()
    expect(text).not.toMatch(/QA-only|secret-stem|content:\/\/|Buoy|salinity|Private document|\.pdf\b|\/data\/user\//i)
    const report=JSON.parse(text)
    expect(report.device).toMatchObject({sdk:30,manufacturer:'TEST',model:'Simulated device',webview:'103.0.1.2'})
    const done=report.operations.filter((op:{stages:{stage:string}[]})=>op.stages.some(s=>s.stage==='ready'))
    expect(done).toHaveLength(2)
    expect(done[0].id).not.toBe(done[1].id)
    for(const op of done)expect(op).toMatchObject({picker:'saf',scheme:'content',backend:'idb-blob'})
    expect(mock.unexpected).toEqual([])
    await page.reload()
    await expect(ready(page)).toHaveCount(2)
    await openCard(ready(page).filter({hasText:'Private document'}))
    await expect(textAt(page)).toContainText('Buoy 1 of 110',{timeout})
    await ui(page,'reader-close').click()
    await openCard(ready(page).filter({hasText:'Field guide'}))
    await expect(textAt(page)).toContainText('Morning began',{timeout})
    expect(errors).toEqual([])
  })

  test('SDK 30: cancel in-flight provider read; use secondary WebView picker',async({page})=>{
    const errors=observe(page)
    const mock=await androidReplies(page,30)
    mock.next=[{name:'unused.pdf',bytes:pdf('Unused')}]
    let resume!:()=>void
    mock.hold=new Promise<void>(resolve=>{resume=resolve})
    await ui(page,'import-trigger').click()
    try{
      await expect.poll(()=>mock.stages.length).toBe(1)
      await ui(page,'native-import-status').getByRole('button',{name:'Cancel'}).click()
    }finally{resume()}
    await expect.poll(()=>mock.closed).toBeGreaterThanOrEqual(1)
    await expect(ui(page,'import-trigger')).toBeEnabled()
    await expect(card(page)).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await ui(page,'android-import-options').locator('summary').click()
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),ui(page,'import-web-picker').click()])
    await chooser.setFiles(fixture('lab-notes.pdf'))
    await expect(ready(page)).toHaveCount(1,{timeout})
    await openCard(ready(page))
    await expect(textAt(page)).toContainText('Morning began',{timeout})
    expect(mock.attempts).toBe(1)
    expect(mock.unexpected).toEqual([])
    expect(errors).toEqual([])
  })

  test('SDK 34: default WebView picker and explicit Android Files share the library',async({page})=>{
    const errors=observe(page)
    const mock=await androidReplies(page,34)
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),ui(page,'import-trigger').click()])
    await chooser.setFiles(fixture('lab-notes.pdf'))
    await expect(ready(page)).toHaveCount(1,{timeout})
    expect(mock.attempts).toBe(0)
    await ui(page,'android-import-options').locator('summary').click()
    mock.next=[{name:'modern.pdf',bytes:pdf('Seagrass')}]
    await ui(page,'import-saf').click()
    await expect(ready(page)).toHaveCount(2,{timeout})
    expect(mock.attempts).toBe(1)
    expect(mock.unexpected).toEqual([])
    await openCard(ready(page).filter({hasText:'Seagrass'}))
    await expect(textAt(page)).toContainText('Buoy 1 of 1',{timeout})
    expect(errors).toEqual([])
  })

  test('SDK 30: localized provider faults, no unfiltered exception strings or phantom books',async({page})=>{
    const errors=observe(page)
    const mock=await androidReplies(page,30)
    for(const [language,code,message] of [
      ['ru','access','Нет доступа к файлу'],['tr','incomplete','İçe aktarma kesintiye uğradı'],
      ['ar','read','تعذّرت قراءة الملف'],['en','quota','Not enough local storage'],
    ]){
      await nav(page,'settings').click()
      await ui(page,'app-language').selectOption(language)
      const previous=mock.environments
      await nav(page,'library').click()
      await expect.poll(()=>mock.environments).toBeGreaterThan(previous)
      mock.next=[{error:code}]
      await ui(page,'import-trigger').click()
      await expect(ui(page,'native-import-error')).toContainText(message)
      await expect(page.locator('body')).not.toContainText('QA-only')
      await expect(card(page)).toHaveCount(0)
      await expect(ui(page,'import-trigger')).toBeEnabled()
      await noSpill(page)
    }
    expect(mock.unexpected).toEqual([])
    expect(errors).toEqual([])
  })
})
