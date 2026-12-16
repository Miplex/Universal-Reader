import {describe,expect,it} from 'vitest'
import {defaultReaderControls,normalizeReaderControls} from '../src/appearance/reader-controls'

describe('device-local reader navigation preferences',()=>{
  it('uses backward compatible defaults for absent and invalid input',()=>{
    for (const item of [null,undefined,42,'bad',[],{swipeEnabled:'false',swipeSensitivity:'far',haptics:1}]) {
      expect(normalizeReaderControls(item)).toEqual(defaultReaderControls)
    }
  })
  it('retains all supported values without importing unrelated fields',()=>{
    expect(normalizeReaderControls({swipeEnabled:false,swipeSensitivity:'high',haptics:true,readerSize:80}))
      .toEqual({swipeEnabled:false,swipeSensitivity:'high',haptics:true})
    expect(normalizeReaderControls({swipeSensitivity:'low'}).swipeSensitivity).toBe('low')
  })
})
