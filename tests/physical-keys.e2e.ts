import {expect,test,type Page} from '@playwright/test'
import {fixture,nav,observe,openFile,ui} from './qa-helpers'

type Config={session:number;learn:boolean;sideButtons:boolean;volumeButtons:boolean;previousKey:number|null;nextKey:number|null}
type NativeKey={keyCode:number;scanCode:number;name:string}|{step:1|-1}
type KeyMock={active?:Config;emit(signal:NativeKey,session?:number,seq?:number):void;back():void}
declare global {interface Window { readerKeysMock:KeyMock }}

async function injectAndroidKeys(page:Page) {
  await page.addInitScript(()=>{
    type Signal = (value:unknown)=>void
    const callbacks = new Map<string,Signal>()
    let back:Signal|undefined, count=0, sequence=0
    const mock=window.readerKeysMock={
      active:undefined as Config|undefined,
      emit(signal:NativeKey, session=mock.active?.session, seq=++sequence) {
        for(const cb of callbacks.values()) cb({...signal,session,sequence:seq})
      },
      back(){back?.({canGoBack:true})},
    }
    const method=(name:string,rtype:'callback'|'promise'='promise')=>({name,rtype})
    Object.assign(window,{
      androidBridge:{},
      Capacitor:{
        getPlatform:()=> 'android', isNativePlatform:()=>true,
        PluginHeaders:[
          {name:'ReaderPageKeys',methods:[method('activate'),method('deactivate'),method('addListener','callback'),method('removeListener')]},
          {name:'App',methods:[method('addListener','callback'),method('removeListener'),method('exitApp')]},
        ],
        nativeCallback(plugin:string, name:string, options:{eventName:string}, cb:Signal){
          if(name!=='addListener') throw Error('unexpected callback')
          if(plugin==='App'&&options.eventName==='backButton'){back=cb;return 'reader-back'}
          if(plugin!=='ReaderPageKeys'||options.eventName!=='pageKey')throw Error('unexpected page event')
          const id='page-keys-'+(++count); callbacks.set(id,cb); return id
        },
        async nativePromise(plugin:string,name:string, options:{callbackId?:string;session?:number}){
          if(plugin==='App'&&name==='removeListener'){back=undefined;return}
          if(plugin==='ReaderPageKeys'&&name==='activate'){mock.active=options as Config;return}
          if(plugin==='ReaderPageKeys'&&name==='deactivate'){if(mock.active?.session===options.session)mock.active=undefined;return}
          if(plugin==='ReaderPageKeys'&&name==='removeListener'){callbacks.delete(options.callbackId!);return}
          throw Error('unexpected promise '+plugin+'.'+name)
        },
      },
    })
  })
}

const config=(page:Page)=>page.evaluate(()=>window.readerKeysMock.active??null)
const counter=(page:Page)=>page.locator('.reader-counter')
const group=(page:Page)=>ui(page,'reader-physical-buttons')

test('simulated Android: learn code, inspect scope, persist, turn once and pause over Reader settings',async({page})=>{
  const errors=observe(page)
  await injectAndroidKeys(page)
  await page.goto('/#settings')
  await page.locator('[data-appearance=reading]').click()
  await expect(group(page)).toBeVisible()
  await expect(group(page).getByLabel('Use side page-turn buttons')).toBeChecked()
  await expect(group(page).getByLabel('Use volume buttons to turn pages')).not.toBeChecked()
  await group(page).getByLabel('Use volume buttons to turn pages').check()
  await group(page).getByRole('button',{name:'Configure previous page'}).click()
  await expect.poll(()=>config(page)).toMatchObject({learn:true,volumeButtons:true})
  await page.evaluate(()=>window.readerKeysMock.emit({keyCode:401,scanCode:934,name:'KEYCODE_TEST_SIDE'}))
  await expect(group(page)).toContainText('Key #401')
  await expect(group(page).getByRole('status')).toContainText('934')
  await expect.poll(()=>config(page)).toBeNull()

  await page.reload()
  await page.locator('[data-appearance=reading]').click()
  await expect(group(page)).toContainText('Key #401')
  await expect(group(page).getByLabel('Use volume buttons to turn pages')).toBeChecked()
  await openFile(page,fixture('lab-notes.pdf'))
  await expect(counter(page)).toHaveText('1 / 3')
  await expect.poll(()=>config(page)).toMatchObject({learn:false,volumeButtons:true,previousKey:401})
  const old=(await config(page))!.session
  await page.evaluate(session=>{
    window.readerKeysMock.emit({step:1},session,10)
    window.readerKeysMock.emit({step:1},session,10)
  },old)
  await expect(counter(page)).toHaveText('2 / 3')
  await ui(page,'reader-appearance').click()
  await expect.poll(()=>config(page)).toBeNull()
  await page.evaluate(session=>window.readerKeysMock.emit({step:1},session,11),old)
  await expect(counter(page)).toHaveText('2 / 3')
  await page.evaluate(()=>window.readerKeysMock.back())
  await expect(page.locator('.reader-drawer')).toHaveCount(0)
  await expect.poll(async()=>(await config(page))?.session??old).not.toBe(old)
  await page.evaluate(()=>window.readerKeysMock.emit({step:-1}))
  await expect(counter(page)).toHaveText('1 / 3')
  await ui(page,'reader-close').click()
  await expect(nav(page,'library')).toHaveAttribute('aria-current','page')
  await expect.poll(()=>config(page)).toBeNull()
  expect(errors).toEqual([])
})

test('simulated Android: a volume key detected during learn does not opt in',async({page})=>{
  await injectAndroidKeys(page)
  await page.goto('/#settings')
  await page.locator('[data-appearance=reading]').click()
  await group(page).getByRole('button',{name:'Configure next page'}).click()
  await expect.poll(()=>config(page)).toMatchObject({learn:true})
  await page.evaluate(()=>window.readerKeysMock.emit({keyCode:25,scanCode:114,name:'KEYCODE_VOLUME_DOWN'}))
  await expect(group(page).getByRole('alert')).toHaveText('Detected a volume key. Use the separate volume setting instead.')
  await expect(group(page).getByLabel('Use volume buttons to turn pages')).not.toBeChecked()
  await expect(group(page)).toContainText('Automatic (standard page key)')
  await expect.poll(()=>config(page)).toBeNull()
})

test('simulated Android: Back cancels detection, unknown scan is local and reset restores both switches',async({page})=>{
  const errors=observe(page)
  await injectAndroidKeys(page)
  await page.goto('/#settings')
  await page.locator('[data-appearance=reading]').click()
  const assign=group(page).getByRole('button',{name:'Configure next page'})
  await assign.click()
  await expect.poll(()=>config(page)).toMatchObject({learn:true})
  const old=(await config(page))!.session
  await page.evaluate(()=>window.readerKeysMock.back())
  await expect.poll(()=>config(page)).toBeNull()
  await expect(assign).toBeEnabled()
  await assign.click()
  await expect.poll(()=>config(page)).toMatchObject({learn:true})
  await page.evaluate(previous=>{
    window.readerKeysMock.emit({keyCode:512,scanCode:989,name:'KEY_TEST'},previous)
    window.readerKeysMock.emit({keyCode:0,scanCode:219,name:'KEYCODE_UNKNOWN'})
  },old)
  await expect(group(page)).toContainText('Scan #219')
  await expect(group(page).getByRole('status')).toContainText('KEYCODE_UNKNOWN')
  await group(page).getByLabel('Use side page-turn buttons').uncheck()
  await group(page).getByLabel('Use volume buttons to turn pages').check()
  await group(page).getByRole('button',{name:'Reset to default'}).click()
  await expect(group(page).getByLabel('Use side page-turn buttons')).toBeChecked()
  await expect(group(page).getByLabel('Use volume buttons to turn pages')).not.toBeChecked()
  await expect(group(page)).not.toContainText('Scan #219')
  expect(errors).toEqual([])
})

test('simulated Android: consecutive DjVu signals, blur, search input and a different flowing book',async({page})=>{
  const errors=observe(page)
  await injectAndroidKeys(page)
  await openFile(page,fixture('update-atlas.djvu'))
  await expect(page.locator('[data-djvu-index="0"] canvas')).toBeVisible({timeout:15000})
  await ui(page,'djvu-layout').click()
  await expect(page.locator('[data-djvu-index]')).toHaveCount(1)
  await expect.poll(()=>config(page)).toMatchObject({learn:false,sideButtons:true,volumeButtons:false})
  await page.evaluate(()=>{
    window.readerKeysMock.emit({step:1})
    window.readerKeysMock.emit({step:1})
  })
  await expect(counter(page)).toHaveText('3 / 6')
  await expect(page.locator('[data-djvu-index="2"] canvas')).toBeVisible({timeout:15000})
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await expect.poll(()=>config(page)).toBeNull()
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect.poll(()=>config(page)).toMatchObject({learn:false})
  await ui(page,'reader-search').click()
  await expect(ui(page,'reader-query')).toBeFocused()
  await expect.poll(()=>config(page)).toBeNull()
  await ui(page,'reader-panel-close').click()
  await expect.poll(()=>config(page)).toMatchObject({learn:false})
  const previous=(await config(page))!.session
  await ui(page,'reader-close').click()
  await expect.poll(()=>config(page)).toBeNull()

  await ui(page,'import-files').setInputFiles({
    name:'reader-keys-test.txt', mimeType:'text/plain',
    buffer:Buffer.from('Universal Reader key fixture. Long flowing paragraph. '.repeat(800)),
  })
  const item=ui(page,'book-card').filter({hasText:'TXT'})
  await expect(item).toHaveAttribute('data-book-status','ready',{timeout:15000})
  await item.getByTestId('book-open').click()
  const flow=page.locator('.flow-scroll')
  await expect(flow).toContainText('key fixture')
  await expect.poll(()=>config(page)).toMatchObject({learn:false})
  expect((await config(page))!.session).not.toBe(previous)
  await page.evaluate(session=>{
    window.readerKeysMock.emit({step:1},session)
    window.readerKeysMock.emit({step:1})
  },previous)
  const ratio=()=>flow.evaluate(el=>el.scrollTop/el.clientHeight)
  await expect.poll(ratio).toBeCloseTo(.9,1)
  await page.evaluate(()=>window.readerKeysMock.emit({step:-1}))
  await expect.poll(ratio).toBeCloseTo(0,1)
  expect(errors).toEqual([])
})
