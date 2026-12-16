import 'fake-indexeddb/auto'
import {readFileSync} from 'node:fs'
import {beforeAll,describe,expect,it} from 'vitest'
import init,{wasmSimd128Supported} from 'djvu-rs'
import {Decoder} from '../src/djvu/decoder'
import {alignZones,cleanText,pageSection,usable} from '../src/djvu/layout'
import {targetDpi,pageDimensions,validateRaster} from '../src/djvu/limits'
import {inspectContainer,localSource,metadataFromAnnotation} from '../src/djvu/metadata'
import {cachedPageNumbers,clearDjvuOcr,maxCachedPages,readOcr,writeOcr} from '../src/djvu/cache'

const atlas = new Blob([readFileSync('fixtures/update-atlas.djvu')])
const single = new Blob([readFileSync('fixtures/update-standalone.djv')])
beforeAll(async()=>{
  // The same locked package bytes used in production, without network I/O.
  const kind = wasmSimd128Supported() ? 'simd128' : 'scalar'
  await init(readFileSync('node_modules/djvu-rs/'+kind+'/djvu_rs_bg.wasm'))
})

describe('Local DjVu WASM and IFF adapter',()=>{
  it('reads compressed ANTz metadata without decoding page images',async()=>{
    const read = localSource(atlas)
    let bytes = 0
    const meta = await inspectContainer(atlas.size,(start,count)=>{
      bytes += count
      return read(start,count)
    })
    expect(meta).toEqual({author:'River Studio',title:'Across the inlet'})
    expect(bytes).toBeLessThan(1024)
  })

  it('parses only literal metadata fields, including quoted or octal text',()=>{
    const input = String.raw`(metadata (Title "Bird \"A\"") (Author "\320\220") (Language "ru")) (Title "Other")`
    expect(metadataFromAnnotation(new TextEncoder().encode(input))).toEqual({title:'Bird "A"',author:'А',language:'ru'})
  })

  it('rejects partial documents and invalid byte ranges before reading payloads',async()=>{
    const partial = atlas.slice(0,atlas.size-1)
    await expect(inspectContainer(partial.size,localSource(partial))).rejects.toThrow('DJVU_INVALID')
    await expect(localSource(atlas)(atlas.size-1,2)).rejects.toThrow('DJVU_TRUNCATED')
  })

  it('matches range-based preview and owned-document output for a bundled book',async()=>{
    const preview = new Decoder(atlas), full = new Decoder(atlas)
    try {
      const a = await preview.open(true), b = await full.open(false)
      expect(a).toEqual(b)
      expect(b).toMatchObject({pageCount:6,first:{width:1080,height:1360,dpi:150}})
      for(const i of [0,1,5]) {
        const cover = await preview.render(i,480)
        const page = await full.render(i,480)
        expect(Buffer.compare(Buffer.from(cover.bytes),Buffer.from(page.bytes))).toBe(0)
        expect(page.bytes.length).toBe(page.width*page.height*4)
        expect(Math.max(page.width,page.height)).toBeLessThanOrEqual(480)
      }
      await expect(full.info(6)).rejects.toThrow('DJVU_INDEX')
    } finally {preview.free();full.free()}
  })

  it('maps native word coordinates and keeps the reading order of both text pages',async()=>{
    const doc = new Decoder(atlas)
    try {
      await doc.open(false)
      const first = await doc.layer(0,true)
      expect(first.zones[0]).toEqual({text:'Across ',x:80,y:140,width:247,height:49})
      expect(first.zones.map(z=>z.text).join('')).toContain('A path of silver')
      expect(pageSection(0,first).html).toContain('<h2 dir="auto">Across the inlet</h2>')
      expect(pageSection(0,first).text).toContain('inlet. The green cliffs')
      const last = await doc.layer(5,false)
      expect(last.source).toContain('lighthousekeeper')
      expect(last.zones).toEqual([])
      for(const index of [1,2,3,4]) expect((await doc.layer(index,true)).source).toBe('')
    } finally {doc.free()}
  })

  it('keeps a standalone image-only .djv an actual scan, not empty fake text',async()=>{
    const doc = new Decoder(single)
    try {
      expect((await doc.open(false)).pageCount).toBe(1)
      const page = await doc.render(0,1140)
      const dark = page.bytes.filter((n,i)=>i%4===0 && n<32).length
      expect(dark).toBeGreaterThan(500)
      expect(dark).toBeLessThan(page.width*page.height/2)
      expect(await doc.layer(0,true)).toEqual({source:'',zones:[]})
      expect(await doc.fingerprint()).toMatch(/^[a-f0-9]{64}$/)
    } finally { doc.free() }
  })

  it('caps original and target grids; never upsamples from native',()=>{
    expect(targetDpi(1400,3100,300,5000)).toBe(300)
    expect(targetDpi(1400,3100,300,1550)).toBe(150)
    expect(pageDimensions(640,480,1).dpi).toBe(300)
    expect(()=>pageDimensions(10000,10000,300)).toThrow('tooLarge')
    expect(()=>validateRaster(4096,4096)).toThrow('tooLarge')
    expect(()=>targetDpi(500,500,300,NaN)).toThrow('DJVU_SIZE')
  })

  it('escapes text and preserves paragraphs, adjacent characters and clipped zones',()=>{
    const source = cleanText('Hi\n\u001fA & B < C')
    expect(pageSection(1,{source,zones:[]}).html)
      .toBe('<p dir="auto">Hi</p><p dir="auto">A &amp; B &lt; C</p>')
    const zones = alignZones(source,['H','i','A'].map((text,i)=>({x:i*10-2,y:1,width:10,height:6,text})),
      {width:25,height:8,dpi:300})
    expect(zones.map(z=>z.text).join('')).toBe('Hi A ')
    expect(zones[0].width).toBe(8)
    expect(zones[2].width).toBe(7)
    expect(usable('12')).toBe(false)
    expect(usable('مرحبا بالعالم')).toBe(true)
  })
})

describe('DjVu OCR cache: separate from the library backup',()=>{
  const record = {bookId:'atlas',index:0,language:'tur' as const,fingerprint:'abc',layer:{source:'Sakin kıyı',zones:[]}}
  it('isolates books, respects cancellation and purges by ID and on restore',async()=>{
    await clearDjvuOcr()
    await writeOcr(record)
    await writeOcr({...record,bookId:'other'})
    const cancel = new AbortController()
    cancel.abort()
    await expect(writeOcr({...record,index:1},cancel.signal)).rejects.toHaveProperty('name','AbortError')
    expect(await cachedPageNumbers('atlas')).toEqual(new Set([0]))
    await clearDjvuOcr('atlas')
    expect(await readOcr('atlas',0)).toBeUndefined()
    expect(await readOcr('other',0)).toMatchObject({language:'tur',layer:{source:'Sakin kıyı'}})
    await clearDjvuOcr()
    expect(await readOcr('other',0)).toBeUndefined()
  })

  it('evicts the oldest scan at the global bound without evicting books',async()=>{
    await clearDjvuOcr()
    await writeOcr(record)
    for(let index=1;index<=maxCachedPages;index++) await writeOcr({...record,index})
    expect(await readOcr('atlas',0)).toBeUndefined()
    expect((await cachedPageNumbers('atlas')).size).toBe(maxCachedPages)
    expect(await readOcr('atlas',maxCachedPages)).toMatchObject({layer:record.layer})
    await clearDjvuOcr()
  })
})

const real = process.env.UR_DJVU_SPEC
if(real) it('published v3 reference: every page has visible scan pixels and a text layer',async()=>{
  const doc = new Decoder(new Blob([readFileSync(real)]))
  try {
    const {pageCount} = await doc.open(false)
    expect(pageCount).toBe(71)
    let rectangles = 0
    for(let i=0;i<pageCount;i++) {
      const layer = await doc.layer(i,true)
      expect(layer.source.trim().length).toBeGreaterThan(0)
      rectangles += layer.zones.length
      const {width,height,bytes} = await doc.render(i,720)
      expect(bytes.length).toBe(4*width*height)
      let dark = 0
      for(let j=0;j<bytes.length;j+=4) if(bytes[j]<230 && bytes[j+3]) dark++
      expect(dark).toBeGreaterThan(100)
    }
    expect(rectangles).toBeGreaterThan(20_000)
  } finally {doc.free()}
},60_000)
