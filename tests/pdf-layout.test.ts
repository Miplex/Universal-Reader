import {describe,it,expect} from 'vitest'
import {reflow,ocrSection,type Run} from '../src/pdf/layout'
import {framesFor,scrollFor,positionFor,visible,pixelScale} from '../src/pdf/geometry'
import {pdfText} from '../src/pdf/strings'

const run=(x:number,y:number,value:string,width=150,size=12,rtl=false):Run=>({x,y,value,width,size,rtl})
const page=(runs:Run[])=>reflow({width:600,index:1,runs})

describe('Adaptive PDF layout',()=>{
  it('reorders two columns below a spanning heading, not line by line',()=>{
    const section=page([
      run(30,40,'Field notes',440,22),
      run(30,80,'Morning'),run(340,80,'Afternoon'),
      run(30,96,'and sunrise'),run(340,96,'and sunset'),
      run(30,112,'east.'),run(340,112,'west.'),
    ])
    expect(section.html).toContain('<h2 dir="auto">Field notes</h2>')
    expect(section.text).toBe('Field notes\n\nMorning and sunrise east.\n\nAfternoon and sunset west.')
    expect(section.id).toBe('pdf-2')
  })
  it('does not mistake 2 sparse word clusters for a table',()=>{
    const s=page([run(30,20,'a'),run(310,20,'b'),run(30,37,'c'),run(310,37,'d')])
    expect(s.html).not.toContain('<table')
    expect(s.text).toBe('a b c d')
  })
  it('recognizes aligned table rows and a numbered list',()=>{
    const s=page([
      run(50,50,'Station',90),run(185,50,'Wind',65),run(350,50,'Wave',55),
      run(50,74,'West',90),run(185,74,'Mild',65),run(350,74,'Low',55),
      run(30,110,'1. Observe'),run(30,128,'2. Record'),
    ])
    expect(s.html).toContain('<table><tbody><tr><td dir="auto">Station')
    expect(s.html).toContain('1. Observe</li><li dir="auto">2. Record</li></ol>')
    expect(s.text).toContain('West\tMild\tLow')
  })
  it('separates paragraphs and preserves bullet lists',()=>{
    const s=page([run(20,20,'First line'),run(20,36,'kept.'),run(20,95,'Next.'),run(20,120,'• North'),run(20,136,'• South')])
    expect(s.text).toContain('First line kept.\n\nNext.')
    expect(s.html).toContain('<ul><li dir="auto">North</li><li dir="auto">South</li></ul>')
  })
  it('uses script direction, including two-column Arabic',()=>{
    const rtl=(x:number,y:number,text:string)=>run(x,y,text,175,12,true)
    const s=page([rtl(40,20,'صباح'),rtl(320,20,'مَسَاء'),rtl(40,36,'الورد'),rtl(320,36,'الخير'),rtl(40,52,'والحب'),rtl(320,52,'والنور')])
    expect(s.dir).toBe('rtl')
    expect(s.text.indexOf('مَسَاء')).toBeLessThan(s.text.indexOf('صباح'))
  })
  it('never treats extracted text or OCR output as markup',()=>{
    const input='<img src=x onerror=alert(1)> & "rest"'
    for(const s of [page([run(50,20,input)]),ocrSection(1,input)]) {
      expect(s.text).toBe(input)
      expect(s.html).not.toContain('<img')
      expect(s.html).toContain('&lt;img')
    }
  })
  it('accepts only raster output for figures',()=>{
    const section=reflow({runs:[run(40,30,'test')],width:300,index:0,
      images:[{x:0,y:0,src:'file:///no'},{x:10,y:35,src:'data:image/jpeg;base64,AA=='},{x:50,y:65,src:'data:image/svg+xml,<script>'}]})
    expect(section.html.match(/<img/g)).toHaveLength(1)
    expect(section.html).not.toContain('file:///')
    expect(section.html).not.toContain('<script>')
  })
  it('is bounded for empty or malformed coordinates',()=>{
    const s=page([run(NaN,30,'Bad'),run(50,10,'  '),run(60,0,'Bad',10,-1)])
    expect(s.html).toBe('')
    expect(s.text).toBe('')
  })
})

describe('PDF windowing and scale',()=>{
  const viewport={width:390,height:620}
  const first={width:612,height:792}
  it('only creates frames intersecting or near a narrow viewport',()=>{
    const g=framesFor('continuous','width',viewport,5000,0,first,new Map())
    const y=scrollFor(g,4290,.3)
    expect(positionFor(g,y,0).index).toBe(4290)
    expect(positionFor(g,y,0).ratio).toBeCloseTo(.3)
    expect(visible(g,y).length).toBeLessThan(6)
    expect(visible(g,y).map(p=>p.index)).toContain(4290)
  })
  it('supports mixed page sizes and restoring fractional position after a resize',()=>{
    const map=new Map([[1,{width:792,height:612}]])
    const g=framesFor('continuous',1,viewport,12,0,first,map)
    const g2=framesFor('continuous','width',{width:750,height:300},12,0,first,map)
    for(const f of [g,g2]) {
      const p=positionFor(f,scrollFor(f,1,.61),1)
      expect(p.index).toBe(1)
      expect(p.ratio).toBeCloseTo(.61)
    }
  })
  it('fits one page or a spread and reverses paired physical order only when requested',()=>{
    const single=framesFor('single','fit',viewport,12,3,first,new Map())
    expect(single.frames).toHaveLength(1)
    expect(single.height).toBe(viewport.height)
    const double=framesFor('spread','fit',viewport,12,8,first,new Map(),true)
    expect(double.frames[0].x).toBeGreaterThan(double.frames[1].x)
    expect(double.width).toBe(viewport.width)
    expect(double.frames[0].index).toBe(8)
  })
  it('caps high-DPI render buffers, not CSS zoom',()=>{
    const r=pixelScale(6400,6400,4)
    expect(r*6400).toBeLessThanOrEqual(4096)
    expect(6400**2*r**2).toBeLessThanOrEqual(4500001)
  })
  it('labels controls and local OCR in four UI languages',()=>{
    for(const key of ['width','zoomIn','noText','ocr'] as const) {
      expect(new Set(['en','ru','tr','ar'].map(lang=>pdfText(lang)[key])).size).toBe(4)
    }
  })
})
