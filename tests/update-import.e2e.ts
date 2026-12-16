import {expect,test,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {card,fixture,inReader,nav,noSpill,observe,openCard,ui} from './qa-helpers'

const input=(page:Page)=>ui(page,'import-files')
const state=(page:Page,value:string)=>ui(page,'import-queue').locator('[data-import-state="'+value+'"]')
const action=(page:Page,value:string)=>ui(page,'import-queue').locator('[data-import-action="'+value+'"]')
const ready=(page:Page)=>page.locator('[data-testid=book-card][data-book-status=ready]')
const memo=(color:string,name='tides.txt')=>({name,mimeType:'text/plain',buffer:Buffer.from('Chapter One\n\nThe '+color+' harbor light.\n')})

// Delay *only* metadata jobs so tests can reliably interact before completion.
// No app APIs, synthetic success responses or writes to the database. Opening
// an early card exercises the real detect + parse workers on stored bytes.
async function holdMetadata(page:Page){
  await page.evaluate(()=>{
    const send=Worker.prototype.postMessage
    const held:Array<()=>void>=[]
    Worker.prototype.postMessage=function(this:Worker,...args:Parameters<typeof send>){
      const msg=args[0]
      const resume=()=>Reflect.apply(send,this,args)
      if(msg?.metaOnly && msg.file instanceof Blob){
        held.push(resume)
        document.documentElement.dataset.pendingJobs=String(held.length)
      }else resume()
    } as typeof send
    window.addEventListener('qa:release',()=>{
      Worker.prototype.postMessage=send
      held.forEach(fn=>fn())
    },{once:true})
  })
}
const held=(page:Page)=>expect(page.locator('html')).toHaveAttribute('data-pending-jobs',/^[1-9]/)
const release=(page:Page)=>page.evaluate(()=>{window.dispatchEvent(new Event('qa:release'))})

test.describe('import lifecycle',()=>{
  test.use({serviceWorkers:'block',viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  test('processing is non-modal: search, open older and provisional books, preserve edits',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    await input(page).setInputFiles(memo('BLUE'))
    await expect(ready(page)).toHaveCount(1)
    await holdMetadata(page)
    await input(page).setInputFiles(fixture('island.epub'))
    await held(page)
    const processing=state(page,'processing')
    await expect(processing).toContainText('island.epub')
    await expect(processing.locator('progress')).not.toHaveAttribute('value',/.+/)
    const pending=page.locator('[data-book-status=processing]')
    await expect(pending).toHaveCount(1)
    await noSpill(page)
    await ui(page,'search-library').fill('tides')
    await expect(card(page)).toHaveCount(1)
    await openCard(ready(page))
    await expect(inReader(page)).toContainText('BLUE harbor')
    await ui(page,'reader-close').click()
    await ui(page,'search-library').fill('')
    await pending.getByTestId('book-favorite').click()
    await expect(pending.getByTestId('book-favorite')).toHaveAttribute('aria-pressed','true')
    await openCard(pending)
    await expect(inReader(page)).toContainText('East shore')
    await ui(page,'reader-next').click()
    await expect(inReader(page)).toContainText('West shore')
    await ui(page,'reader-bookmark').click()
    await expect(page.locator('.reader-toast')).toHaveText('Saved')
    await ui(page,'reader-close').click()
    await expect(pending).toHaveCount(1)
    await release(page)
    const complete=ready(page).filter({hasText:'Island mornings'})
    await expect(complete.getByTestId('book-favorite')).toHaveAttribute('aria-pressed','true')
    await openCard(complete)
    await expect(inReader(page)).toContainText('West shore')
    await ui(page,'reader-notes').click()
    await expect(page.locator('.annotation-item')).toHaveCount(1)
    expect(errors).toEqual([])
  })

  test('restart during metadata extraction completes from the saved file',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    await holdMetadata(page)
    await input(page).setInputFiles(fixture('island.epub'))
    await held(page)
    await expect(card(page)).toHaveAttribute('data-book-status','processing')
    // Unload terminates the unreleased worker. The fresh document must recover
    // without the original FileList and without another import.
    await page.reload()
    await expect(ready(page)).toContainText('Island mornings',{timeout:15_000})
    await expect(card(page)).toHaveCount(1)
    await openCard(card(page))
    await expect(inReader(page)).toContainText('East shore')
    expect(errors).toEqual([])
  })

  test('cancel individual and remaining jobs without removing an older book',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    await input(page).setInputFiles(memo('BLUE'))
    await expect(ready(page)).toHaveCount(1)
    await holdMetadata(page)
    await input(page).setInputFiles(['one','two','three','four'].map(id=>memo(id,id+'.txt')))
    await held(page)
    await expect(state(page,'processing')).toHaveCount(4)
    await expect(card(page)).toHaveCount(5)
    await state(page,'processing').filter({hasText:'two.txt'}).locator('[data-import-action=cancel]').click()
    await expect(state(page,'cancelled')).toContainText('two.txt')
    await action(page,'cancel-all').click()
    await expect(state(page,'cancelled')).toHaveCount(4)
    await expect(card(page)).toHaveCount(1)
    await page.reload()
    await expect(card(page)).toHaveCount(1)
    await openCard(ready(page))
    await expect(inReader(page)).toContainText('BLUE harbor')
    expect(errors).toEqual([])
  })

  test('valid files survive a damaged DjVu; retry a transient worker fetch failure',async({page})=>{
    const errors=observe(page)
    const broken={name:'damaged.djvu',mimeType:'image/vnd.djvu',buffer:(await readFile(fixture('update-atlas.djvu'))).subarray(0,72)}
    await page.goto('/#library')
    await input(page).setInputFiles([broken,memo('BLUE'),memo('GOLD','view.txt')])
    await expect(state(page,'failed')).toContainText('damaged.djvu',{timeout:12_000})
    await expect(state(page,'failed').getByRole('alert')).not.toBeEmpty()
    await expect(ready(page)).toHaveCount(2)
    await expect(ui(page,'book-retry')).toHaveCount(1)
    await openCard(ready(page).filter({hasText:'view'}))
    await expect(inReader(page)).toContainText('GOLD harbor')
    await ui(page,'reader-close').click()
    // Only this request is aborted; the retry runs a real worker from disk.
    await page.route(/\/assets\/worker-[\w-]+\.js$/,r=>r.abort('failed'),{times:1})
    await input(page).setInputFiles(fixture('island.epub'))
    const failed=state(page,'failed').filter({hasText:'island.epub'})
    await expect(failed).toBeVisible()
    await failed.locator('[data-import-action=retry]').click()
    await expect(ready(page).filter({hasText:'Island mornings'})).toHaveCount(1)
    await expect(card(page)).toHaveCount(4)
    await expect(state(page,'failed')).toHaveCount(1)
    await nav(page,'stats').click()
    await nav(page,'library').click()
    await expect(ready(page)).toHaveCount(3)
    await noSpill(page)
    expect(errors).toEqual([])
  })

  test('same name and size is a decision, not a hash: skip, replace, keep both',async({page})=>{
    const errors=observe(page)
    await page.goto('/#library')
    const initial=memo('BLUE')
    const changed=memo('GOLD','TIDES.txt')
    await input(page).setInputFiles(initial)
    await expect(ready(page)).toHaveCount(1)
    await ui(page,'book-favorite').click()
    await expect(ui(page,'book-favorite')).toHaveAttribute('aria-pressed','true')
    await input(page).setInputFiles(changed)
    await expect(state(page,'duplicate')).toContainText('TIDES.txt')
    await noSpill(page)
    await action(page,'skip').click()
    await expect(state(page,'skipped')).toHaveCount(1)
    await openCard(card(page))
    await expect(inReader(page)).toContainText('BLUE harbor')
    await ui(page,'reader-close').click()
    await input(page).setInputFiles({...changed,buffer:Buffer.alloc(changed.buffer.length)})
    await action(page,'replace').click()
    await expect(state(page,'failed')).toHaveCount(1)
    await openCard(card(page))
    await expect(inReader(page)).toContainText('BLUE harbor')
    await ui(page,'reader-close').click()
    await input(page).setInputFiles(changed)
    await action(page,'replace').click()
    await expect(state(page,'processing')).toHaveCount(0)
    await expect(ready(page)).toHaveCount(1)
    await expect(ui(page,'book-favorite')).toHaveAttribute('aria-pressed','true')
    await openCard(card(page))
    await expect(inReader(page)).toContainText('GOLD harbor')
    await ui(page,'reader-close').click()
    await input(page).setInputFiles(changed)
    await action(page,'keep').click()
    await expect(ready(page)).toHaveCount(2)
    await page.reload()
    await expect(ready(page)).toHaveCount(2)
    await expect(page.locator('[data-testid=book-favorite][aria-pressed=true]')).toHaveCount(1)
    expect(errors).toEqual([])
  })
})

test('large plain text reports actual source-byte progress before ready',async({page})=>{
  const errors=observe(page)
  await page.goto('/#library')
  await expect(input(page)).toBeAttached()
  await page.evaluate(()=>{
    const amounts:Array<[number,number]>=[]
    const watch=new MutationObserver(()=>{
      const progress=document.querySelector<HTMLProgressElement>('[data-import-state=processing] progress[value]')
      const prev=amounts.at(-1)?.[0]
      if(progress && progress.value!==prev)amounts.push([progress.value,progress.max])
    })
    watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['value','max']})
    window.addEventListener('qa:stop',()=>{
      watch.disconnect()
      document.documentElement.dataset.samples=JSON.stringify(amounts)
    },{once:true})
  })
  const buffer=Buffer.from(('Течение у южной пристани. The tide at the southern pier.\n\n').repeat(75_000))
  await input(page).setInputFiles({name:'field-notes.txt',mimeType:'text/plain',buffer})
  await expect(ready(page)).toHaveCount(1,{timeout:20_000})
  const samples=await page.evaluate(()=>{
    window.dispatchEvent(new Event('qa:stop'))
    return JSON.parse(document.documentElement.dataset.samples!) as Array<[number,number]>
  })
  expect(samples.length).toBeGreaterThan(0)
  let previous=0
  for(const [bytes,total] of samples){
    expect(total).toBe(buffer.length)
    expect(bytes).toBeGreaterThan(previous)
    expect(bytes).toBeLessThanOrEqual(total)
    previous=bytes
  }
  await openCard(card(page))
  await expect(inReader(page)).toContainText('Течение у южной пристани.')
  expect(errors).toEqual([])
})
