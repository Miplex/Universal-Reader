import {describe,expect,it} from 'vitest'
import {isDjvuHeader} from '../src/core/signatures'
import {probableFormat} from '../src/core/load'
import {detectDocument} from '../src/formats/engine'

const djvuHeader=(form:string)=>new TextEncoder().encode('AT&TFORM\u0000\u0000\u0000\u0004'+form)
describe('DjVu import routing',()=>{
 it.each(['DJVU','DJVM'])('recognizes %s without relying on extension',async form=>{
  const data=djvuHeader(form), file=new File([data],'unrelated.bin')
  expect(isDjvuHeader(data)).toBe(true)
  expect(await probableFormat(file)).toBe('djvu')
  expect(await detectDocument(file,file.name)).toBe('djvu')
 })
 it.each(['atlas.djvu','atlas.djv'])('distinguishes a cheap hint from strict format detection: %s',async name=>{
  const file=new File(['this is only plain text'],name)
  expect(await probableFormat(file)).toBe('djvu')
  await expect(detectDocument(file,name)).rejects.toThrow('invalid')
 })
 it('does not accept other IFF document kinds as DjVu',()=>{
  expect(isDjvuHeader(djvuHeader('TEST'))).toBe(false)
  expect(isDjvuHeader(djvuHeader('DJVU').slice(0,12))).toBe(false)
 })
})
