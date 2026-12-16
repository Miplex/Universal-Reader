import {afterEach, describe, expect, it, vi} from 'vitest'
import {foreground, palettes} from '../src/appearance/colors'
import {
  appVars, defaultUI, exportAppearance, importAppearance, initial, presets, readerVars, sanitizeAppearance,
  uiPercent, uiPixels, uiScale, validateAppearance
} from '../src/appearance/model'

const appearance = (size:unknown) => ({
  ...initial, reader:presets.arabic, ui:{...defaultUI,size}
})
afterEach(() => vi.unstubAllGlobals())

describe('interface scale and legacy appearance backups', () => {
  it('round-trips all UI stops through the v1 schema without changing reader typography', () => {
    const store=new Map<string,string>()
    vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)})
    expect(uiPercent(defaultUI.size)).toBe(100)
    expect(uiScale).toEqual({min:85,max:140,step:5})
    for (let percent:number=uiScale.min;percent<=uiScale.max;percent+=uiScale.step) {
      const state = appearance(uiPixels(percent))
      expect(importAppearance(state)).toBe(true)
      const restored = exportAppearance()
      expect(restored).toEqual(state)
      expect(uiPercent(restored.ui.size)).toBe(percent)
      expect(appVars(restored.ui,palettes.default.light,foreground)['--ui-font-scale']).toBe(String(percent/100))
      expect(readerVars(restored.reader)).toEqual(readerVars(presets.arabic))
    }
  })

  it('keeps every old pixel size valid and exact (including off-grid percentages)', () => {
    for (let size=14;size<=22;size++) {
      const state = appearance(size)
      expect(validateAppearance(state)).toBe(true)
      expect(sanitizeAppearance(state)).toEqual(state)
      expect(uiPixels(uiPercent(size))).toBe(size)
    }
    expect(uiPercent(17)).toBe(106.25)
  })

  it('rejects malformed or out-of-range sizes and leaves the reading profile intact', () => {
    for (const invalid of [null,'large',{},Number.NaN,Infinity,13.5,22.5,'16px; color:red']) {
      const state = appearance(invalid)
      expect(validateAppearance(state)).toBe(false)
      const safe = sanitizeAppearance(state)
      expect(safe.ui.size).toBe(defaultUI.size)
      expect(safe.reader).toEqual(presets.arabic)
    }
  })
})
