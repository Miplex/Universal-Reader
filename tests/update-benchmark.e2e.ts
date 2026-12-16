import {test,expect,type Browser,type Page} from '@playwright/test'
import {stat} from 'node:fs/promises'
import {resolve,sep} from 'node:path'
import {ui} from './qa-helpers'

// Optional paired benchmark: both production builds get identical local
// transport and isolation. Never compare the old production build to Vite dev.
const oldDist=process.env.UR_BENCHMARK_DIST
const stress=process.env.UR_STRESS_DIR
type Timing={card:number;ready:number;firstState:string;largestTickGap:number;ticks:number}

async function clockImport(page:Page,filename:string) {
  // Start *inside* Chromium on the input change, not before the automation
  // transfers the file. Only inspect public DOM; never bypass the ingest path.
  await ui(page,'import-files').evaluate(el=>{
    el.addEventListener('change',()=>{
      const start=performance.now()
      let mark=-1,firstState='',last=start,largestTickGap=0,ticks=0
      const sample=()=>{
        const now=performance.now()
        largestTickGap=Math.max(largestTickGap,now-last)
        last=now
        ticks++
      }
      const heartbeat=setInterval(sample,16)
      const observer=new MutationObserver(()=>{
        const book=document.querySelector<HTMLElement>('[data-testid=book-card]')
        if(!book || !book.getClientRects().length || !book.textContent?.trim())return
        const status=book.dataset.bookStatus??'ready' // 1.0 has no intermediate card
        const elapsed=performance.now()-start
        if(mark<0){mark=elapsed;firstState=status}
        if(status!=='ready' && status!=='failed')return
        observer.disconnect()
        clearInterval(heartbeat)
        largestTickGap=Math.max(largestTickGap,performance.now()-last)
        const result:Timing={card:mark,ready:status==='ready'?elapsed:-1,firstState,largestTickGap,ticks}
        document.documentElement.dataset.bench=JSON.stringify(result)
      })
      observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-book-status']})
    },{once:true,capture:true})
  })
  await ui(page,'import-files').setInputFiles(filename)
  await page.waitForFunction(()=>Boolean(document.documentElement.dataset.bench),null,{timeout:45_000})
  const timing=await page.evaluate(()=>JSON.parse(document.documentElement.dataset.bench!) as Timing)
  expect(timing.ready).toBeGreaterThanOrEqual(timing.card)
  return timing
}

async function measure(browser:Browser,baseURL:string,dir:string,filename:string){
  const ctx=await browser.newContext({baseURL,serviceWorkers:'block',viewport:{width:390,height:844}})
  try{
    const root=resolve(dir)
    await ctx.route('**/*',async route=>{
      const url=new URL(route.request().url())
      const file=resolve(root,decodeURIComponent(url.pathname.slice(1))||'index.html')
      if(!file.startsWith(root+sep)||url.origin!==new URL(baseURL).origin)return route.abort()
      try{
        // Let Playwright map static resource MIME types using the file path.
        await route.fulfill({path:file})
      }catch{await route.fulfill({status:404})}
    })
    const page=await ctx.newPage()
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto('/#library')
    await expect(ui(page,'import-files')).toBeAttached()
    const timing=await clockImport(page,filename)
    expect(errors).toEqual([])
    return timing
  }finally{await ctx.close()}
}

if(oldDist&&stress){
  for(const name of ['journal.txt','campaign.epub','pages.pdf']){
    test('paired import benchmark: '+name,async({browser,baseURL},info)=>{
      test.setTimeout(180_000)
      const file=resolve(stress,name)
      const bytes=(await stat(file)).size
      const builds=[oldDist,process.env.UR_CURRENT_DIST||'dist']
      const samples:Timing[][]=[[],[]]
      for(let round=0;round<=5;round++){
        for(const build of round%2?[1,0]:[0,1]){
          const timing=await measure(browser,baseURL!,builds[build],file)
          if(round)samples[build].push(timing) // first pair discarded
        }
      }
      const results=samples.map(rows=>{
        function median(key:'card'|'ready'|'largestTickGap'){
          return Number(rows.map(r=>r[key]).sort((a,b)=>a-b)[2].toFixed(1))
        }
        return {card:median('card'),ready:median('ready'),maxTickGap:median('largestTickGap'),rows}
      })
      const report=JSON.stringify({name,bytes,browser:browser.version(),v10:results[0],v11:results[1]})
      await info.attach(name+'.json',{body:report,contentType:'application/json'})
      console.log(report)
    })
  }
}
