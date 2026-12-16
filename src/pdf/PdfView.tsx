import {usePageSwipe,type SwipeBinding} from '../ui/usePageSwipe'
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, Maximize, MoveHorizontal } from 'lucide-react'
import { AnnotationMode, TextLayer, type PDFPageProxy, type RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { type Dimensions, type PdfDoc, dimensions } from './index'
import { framesFor, pixelScale, positionFor, scrollFor, visible, type Frame, type Layout, type Zoom } from './geometry'
import { pdfText } from './strings'
import './pdf.css'

type Props={
  doc:PdfDoc;index:number;ratio?:number
  onIndex:(index:number,ratio:number)=>void
  onChoose:(index:number)=>void
  swipe:SwipeBinding
  mode:Layout;setMode:(mode:Layout)=>void
  t:(key:string)=>string
  lang?:string
}
type Measure=(index:number,d:Dimensions)=>void
const Paper=memo(function Paper({doc,frame,measure,dpr,lang,active,onChoose}:{
  doc:PdfDoc;frame:Frame;measure:Measure;dpr:number;lang?:string;active:boolean
  onChoose:Props['onChoose']
}) {
  const host=useRef<HTMLDivElement>(null)
  const [failed,setFailed]=useState(false)
  const [attempt,retry]=useState(0)
  const {index,width,height,x,y}=frame
  const s=pdfText(lang)
  useEffect(()=>{
    let valid=true,task:RenderTask|undefined,layer:TextLayer|undefined,page:PDFPageProxy|undefined
    const container=host.current!
    const canvas=document.createElement('canvas')
    const text=document.createElement('div')
    text.className='ur-pdf-text textLayer'
    setFailed(false)
    async function draw(){
      page=await doc.page(index)
      if(!valid) return
      const size=dimensions(page)
      measure(index,size)
      const viewport=page.getViewport({scale:width/size.width})
      const scale=pixelScale(width,height,dpr)
      canvas.width=Math.ceil(width*scale)
      canvas.height=Math.ceil(height*scale)
      canvas.setAttribute('aria-hidden','true')
      task=page.render({
        canvas,viewport,transform:[scale,0,0,scale,0,0],
        // Only the visual appearance of PDF annotations is rendered.
        annotationMode:AnnotationMode.ENABLE,
      })
      await task.promise
      if(!valid)return
      container.replaceChildren(canvas,text)
      text.style.setProperty('--total-scale-factor',String(viewport.scale*viewport.userUnit))
      layer=new TextLayer({container:text,viewport,textContentSource:page.streamTextContent()})
      // Support WebViews without CSS round() and pages with rotations.
      const rotated=viewport.rotation%180!==0
      text.style.width=(rotated?height:width)+'px'
      text.style.height=(rotated?width:height)+'px'
      await layer.render()
    }
    void draw().catch(()=>{if(valid && !canvas.isConnected)setFailed(true)})
    return ()=>{
      valid=false
      task?.cancel()
      layer?.cancel()
      canvas.remove()
      text.remove()
      canvas.width=canvas.height=0
      page?.cleanup()
    }
  },[doc,index,width,height,dpr,measure,attempt])

  // Coordinates are physical pixels inside the fixed dir="ltr" page port.
  // Older engines ignore insetInlineStart/insetBlockStart and stack pages.
  return <section data-pdf-index={index} className="ur-pdf-page"
    aria-label={s.page+' '+(index+1).toLocaleString(lang)}
    aria-current={active?'page':undefined} style={{width,height,left:x,top:y}}
    onClick={()=>{if(!active && !window.getSelection()?.toString()) onChoose(index)}}>
    <div className="ur-pdf-surface" ref={host}/>
    {failed && <div className="ur-pdf-error" role="alert" dir="auto">{s.failed}
      <button className="ur-btn" onClick={()=>retry(n=>n+1)}>{s.retry}</button>
    </div>}
  </section>
})

export default function PdfView({doc,index,ratio=0,onIndex,onChoose,mode,setMode,swipe,lang}:Props) {
  const s=pdfText(lang)
  const target=useRef<HTMLDivElement>(null)
  const [zoom,setZoom]=useState<Zoom>('width')
  const [port,resize]=useState({width:0,height:0,dpr:1})
  const [known,update]=useState(()=>new Map<number,Dimensions>())
  const auto=useRef<number|null>(null)
  const [offset,move]=useState(0)
  const paired=mode==='spread'
  const begin=mode==='continuous'?0:paired?index-index%2:index
  const rtl=/^(ar|he|ur|fa)(-|$)/i.test(doc.meta.language??'')
  const geometry=useMemo(()=>framesFor(mode,zoom,port,doc.pageCount,begin,doc.first,known,rtl),
    [mode,zoom,port,doc,begin,known,rtl])
  const active=geometry.frames[index-begin]
  const scale=active.width/(known.get(index)??doc.first).width*.75
  const shown=visible(geometry,offset)
  const measure=useCallback<Measure>((i,dim)=>{
    update(current=>{
      const prev=current.get(i)??doc.first
      if(prev.width===dim.width && prev.height===dim.height)return current
      return new Map(current).set(i,dim)
    })
  },[doc])

  useLayoutEffect(()=>{
    const pane=target.current!
    const read=()=>{
      const width=pane.clientWidth,height=pane.clientHeight,dpr=window.devicePixelRatio||1
      resize(prev=>prev.height===height && prev.width===width && prev.dpr===dpr ? prev : {width,height,dpr})
    }
    read()
    const observer=new ResizeObserver(read)
    observer.observe(pane)
    window.addEventListener('resize',read)
    return ()=>{observer.disconnect();window.removeEventListener('resize',read)}
  },[])

  const lastScroll=useRef<{index:number;ratio:number}|undefined>(undefined)
  const previous=useRef(geometry)
  useLayoutEffect(()=>{
    const pane=target.current!
    if(!port.width || !port.height)return
    const old=previous.current
    previous.current=geometry
    const last=lastScroll.current
    if(old===geometry && last && last.index===index && Math.abs(last.ratio-ratio)<.001)return
    lastScroll.current=undefined
    const desired=scrollFor(geometry,index,ratio)
    pane.scrollTop=desired
    auto.current=pane.scrollTop
    move(pane.scrollTop)
    if(geometry.width!==old.width && geometry.width>port.width) {
      pane.scrollLeft=Math.max(0,(geometry.width-port.width)/2)
    }
  },[geometry,index,ratio,port])

  const scroll=()=>{
    const y=target.current!.scrollTop
    move(y)
    if(auto.current!==null && Math.abs(y-auto.current)<.5)return
    auto.current=null
    const found=positionFor(geometry,y,index)
    if(found.index!==index || Math.abs(found.ratio-ratio)>.0001) {
      lastScroll.current=found
      onIndex(found.index,found.ratio)
    }
  }
  const change=(factor:number)=>setZoom(Math.min(5,Math.max(.08,scale*factor)))
  const gestures=usePageSwipe(swipe,mode==='single'&&geometry.width<=port.width+1?'page':'off')
  return <div className="ur-pdf" data-layout={mode}>
    <div className="ur-pdf-controls" role="group" aria-label={s.controls}>
      <button className="icon-btn" data-ui-hint={s.zoomOut} aria-label={s.zoomOut} disabled={scale<=.08} onClick={()=>change(.8)}><Minus size={17}/></button>
      <output dir="ltr">{Math.round(100*scale).toLocaleString(lang)}%</output>
      <button className="icon-btn" data-ui-hint={s.zoomIn} aria-label={s.zoomIn} disabled={scale>=4.995} onClick={()=>change(1.25)}><Plus size={17}/></button>
      <button className="icon-btn" data-ui-hint={s.width} aria-label={s.width} aria-pressed={zoom==='width'} onClick={()=>setZoom('width')}><MoveHorizontal size={18}/></button>
      <button className="icon-btn" data-ui-hint={s.fit} aria-label={s.fit} aria-pressed={zoom==='fit'} onClick={()=>setZoom('fit')}><Maximize size={17}/></button>
      <select value={mode} aria-label={s.layout} onChange={e=>setMode(e.target.value as Layout)}>
        <option value="continuous">{s.continuous}</option>
        <option value="single">{s.single}</option>
        <option value="spread">{s.spread}</option>
      </select>
    </div>
    <div className="ur-pdf-port" dir="ltr" tabIndex={0} ref={target} onScroll={scroll} {...gestures}>
      {port.width>0 && port.height>0 && <div className={'ur-pdf-stage ur-pdf-'+mode} style={{width:geometry.width,height:geometry.height}}>
        {shown.map(frame=><Paper key={frame.index} doc={doc} frame={frame} measure={measure}
          dpr={port.dpr} lang={lang} active={frame.index===index} onChoose={onChoose}/>)}
      </div>}
    </div>
  </div>
}
