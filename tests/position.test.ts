import {describe,it,expect} from 'vitest'
import {clamp,readingPercent} from '../src/core/reader-position'
describe('reading position',()=>{
 it('handles empty and out of bounds locations',()=>{expect(readingPercent(0,1,0)).toBe(0);expect(clamp(Infinity)).toBe(0);expect(clamp(-1)).toBe(0);expect(readingPercent(10,.5,3)).toBe(100)})
 it('computes document progress from sections and within-section fractions',()=>{expect(readingPercent(0,.5,4)).toBe(13);expect(readingPercent(3,1,4)).toBe(100)})
})
