import {afterEach, describe, expect, it, vi} from 'vitest'
import { appFields, contrast, fixPalette, fixPaper, foreground, fromHSL, fromRGB, isColor, palettes, papers, surfaceKeys, textKeys, toHSL, toRGB, type Palette } from '../src/appearance/colors'
import { exportAppearance, importAppearance, initial, isDark, newId, presets, readerVars, sanitizeAppearance, storageKey, validateAppearance, type Appearance } from '../src/appearance/model'
import { languages, messages, translator } from '../src/appearance/messages'

afterEach(()=>vi.unstubAllGlobals())

describe('semantic palettes',()=>{
  it('satisfies 4.5:1 contrast on theme surfaces, backgrounds, buttons and selections',()=>{
    for(const pair of Object.values(palettes)){
      for(const p of [pair.light,pair.dark]){
        for(const k of textKeys)for(const bg of surfaceKeys) expect(contrast(p[k],p[bg])).toBeGreaterThanOrEqual(4.5)
        expect(contrast(p.button,p.onButton)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(p.selection,foreground(p.selection))).toBeGreaterThanOrEqual(4.5)
      }
    }
    for(const p of Object.values(papers)){
      for(const bg of [p.paper,p.highlight,p.select]) for(const t of [p.ink,p.link]) expect(contrast(t,bg)).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('repairs contradictory custom colors; a second pass is stable',()=>{
    let seed = 1978
    const random = () => '#'+((seed=(Math.imul(seed,1664525)+1013904223)>>>0)&0xffffff).toString(16).padStart(6,'0')
    for (let i=0;i<120;i++) {
      const source = Object.fromEntries(appFields.map(k=>[k,random()])) as Palette
      const corrected = fixPalette(source)
      const ratios = textKeys.flatMap(k=>surfaceKeys.map(bg=>contrast(corrected[k],corrected[bg])))
      expect(Math.min(...ratios,contrast(corrected.button,corrected.onButton))).toBeGreaterThanOrEqual(4.5)
      expect(fixPalette(corrected)).toEqual(corrected)
      const r = fixPaper({paper:random(),ink:random(),link:random(),select:random(),highlight:random()})
      expect(Math.min(...[r.paper,r.highlight,r.select].flatMap(bg=>[contrast(r.ink,bg),contrast(r.link,bg)]))).toBeGreaterThanOrEqual(4.5)
      expect(fixPaper(r)).toEqual(r)
    }
  })
  it('parses color values only, never CSS or URLs',()=>{
    for(const input of ['url(bad)','rgb(0 0 0)','#12345g','#fff','red','#100000;'])expect(isColor(input)).toBe(false)
    expect(fromRGB(toRGB('#febb19'))).toBe('#febb19')
    expect(toHSL('#ff0000')).toEqual([0,100,50])
    expect(toHSL('#008000')[0]).toBe(120)
    expect(fromHSL([240,100,50])).toBe('#0000ff')
    expect(fromHSL([0,0,100])).toBe('#ffffff')
    expect(contrast('#ffffff','#000000')).toBe(21)
  })
})

describe('appearance storage and profiles',()=>{
  it('picks the right light/dark variant on the system and local schedule',()=>{
    expect(isDark('system',true,13)).toBe(true)
    expect(isDark('system',false,0)).toBe(false)
    expect([0,6,7,12,18,19,23].map(h=>isDark('auto',false,h))).toEqual([true,true,false,false,false,true,true])
    expect(isDark('dark',false,7)).toBe(true)
    expect(isDark('light',true,0)).toBe(false)
  })
  it('keeps page and application appearance independent',()=>{
    const state = sanitizeAppearance({...initial,reader:presets.arabic})
    expect(state.reader.font).toBe('naskh')
    expect(state.ui).toEqual(initial.ui)
    const night = sanitizeAppearance({...state,ui:{...state.ui,mode:'dark',theme:'midnight'}})
    expect(readerVars(night.reader)).toEqual(readerVars(state.reader))
  })
  it('round-trips theme variants, a separate custom reader and saved profiles through storage',()=>{
    const store=new Map<string,string>()
    vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)})
    const id = newId()
    const state:Appearance = {
      ...initial, ui:{...initial.ui,theme:id},
      reader:{ ...initial.reader,scheme:'custom',colors:{...papers.oled,ink:'#ffffff'} },
      themes:[{id,name:'الليل',...palettes.midnight}],profiles:[{id:newId(),name:'Gündüz',reader:presets.day}]
    }
    expect(validateAppearance(initial)).toBe(true)
    expect(validateAppearance(state)).toBe(true)
    expect(importAppearance(state)).toBe(true)
    expect(exportAppearance()).toEqual(state)
    expect(importAppearance({...state,ui:{...state.ui,mode:'invalid'}})).toBe(false)
    expect(exportAppearance()).toEqual(state)
    store.set(storageKey,'{invalid')
    expect(exportAppearance()).toEqual(initial)
  })
  it('rejects missing theme references, injected styles, unknown members and unsafe typography',()=>{
    for(const x of [
      {...initial,ui:{...initial.ui,theme:'unknown'}},
      {...initial,ui:{...initial.ui,theme:'constructor'}},
      {...initial,reader:{...initial.reader,align:'evil',size:500}},
      {...initial,reader:{...initial.reader,scheme:'custom',colors:{...papers.white,paper:'url(//x)'}}},
      {...initial,extra:'not allowed'},
      {...initial,themes:[{...palettes.default,id:newId(),name:'   '}]},
      {...initial,themes:[{...palettes.default,id:newId(),name:'a',dark:{...palettes.default.dark,text:palettes.default.dark.bg}}]},
      {...initial,profiles:Array(33).fill({name:'x',id:newId(),reader:presets.day})},
      null,{},'not an object'
    ])expect(validateAppearance(x)).toBe(false)
  })
  it('reports a failed save without throwing on unavailable local storage',()=>{
    vi.stubGlobal('localStorage',{getItem(){throw new Error()},setItem(){throw new Error()}})
    expect(exportAppearance()).toEqual(initial)
    expect(importAppearance(initial)).toBe(false)
  })
  it('has all four UI strings for each key, independent of reading direction',()=>{
    for(const lang of languages) {
      const t=translator(lang)
      for(const key of Object.keys(messages) as Array<keyof typeof messages>) expect(t(key).trim().length).toBeGreaterThan(0)
    }
    expect(translator('ar')('reading')).toBe('القراءة')
  })
})
