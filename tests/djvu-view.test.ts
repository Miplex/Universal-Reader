import {describe,expect,it} from 'vitest'
import {framesFor,positionFor,scrollFor,visible} from '../src/pdf/geometry'
import {pagePoints,sheetStyle,thumbnailWindow,thumbStep} from '../src/djvu/view-geometry'
import {viewText} from '../src/djvu/view-strings'

describe('DjVu original scan presentation',()=>{
  const portrait={width:1200,height:1800,dpi:150}
  const viewport={width:390,height:620}
  it('accounts for scan DPI at 100% without resizing the source grid',()=>{
    const dim=pagePoints(portrait,0)
    const equivalent=pagePoints({width:2400,height:3600,dpi:300},0)
    expect(dim).toEqual({width:576,height:864})
    expect(equivalent).toEqual(dim)
    expect(pagePoints({...portrait,dpi:0},0)).toEqual({width:288,height:432})
    const g=framesFor('single',1,viewport,2,0,dim,new Map())
    expect(g.frames[0]).toMatchObject({width:768,height:1152})
  })
  it('keeps the image and selectable text on one unrotated sheet',()=>{
    for(const rotation of [0,90,180,270]){
      const {width,height}=pagePoints(portrait,rotation)
      const style=sheetStyle(width,height,rotation)
      expect(style.width).toBe(576)
      expect(style.height).toBe(864)
      if(rotation)expect(style.transform).toContain('rotate('+rotation+'deg)')
      else expect(style.transform).toBe('none')
    }
  })
  it('holds the fractional locator after mixed dimensions and a viewport change',()=>{
    for(const rotation of [0,90,180,270])for(const port of [viewport,{width:1000,height:520}]){
      const first=pagePoints(portrait,rotation)
      const alt=pagePoints({width:1740,height:1200,dpi:200},rotation)
      const g=framesFor('continuous','width',port,4000,0,first,new Map([[4,alt],[2000,alt]]))
      const y=scrollFor(g,2000,.4)
      expect(positionFor(g,y,0).index).toBe(2000)
      expect(positionFor(g,y,0).ratio).toBeCloseTo(.4)
      expect(visible(g,y).map(f=>f.index)).toContain(2000)
      expect(visible(g,y).length).toBeLessThan(10)
    }
  })
  it('requests only visible thumbnails and immediate neighbors even in long documents',()=>{
    expect(thumbnailWindow(0,320,1)).toEqual([0])
    expect(thumbnailWindow(0,320,5000)).toEqual([0,1,2,3,4])
    expect(thumbnailWindow(2000*thumbStep,320,5000)).toEqual([1999,2000,2001,2002,2003,2004])
    expect(thumbnailWindow(4996*thumbStep,320,5000)).toEqual([4995,4996,4997,4998,4999])
    expect(thumbnailWindow(78,330,5000)).toEqual([0,1,2,3,4,5,6])
  })
  it('labels all controls in four languages, including regional language tags',()=>{
    for(const key of ['controls','thumbs','rotate','loading','toggle','width','zoomIn'] as const){
      const labels=['en','ru-RU','tr-TR','ar'].map(lang=>viewText(lang)[key])
      expect(new Set(labels).size).toBe(4)
    }
    expect(viewText('other')).toEqual(viewText('en'))
  })
})
