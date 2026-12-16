import {usePageSwipe,type SwipeBinding} from '../ui/usePageSwipe'
import {memo,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import {File,GalleryVertical,LayoutGrid,Maximize,Minus,MoveHorizontal,Plus,RotateCw} from 'lucide-react'
import type {DjvuDoc} from './index'
import {framesFor,pixelScale,positionFor,scrollFor,visible,type Frame,type Zoom} from '../pdf/geometry'
import {useBackLayer} from '../platform/back'
import {pagePoints,sheetStyle,thumbnailWindow,thumbStep,type ScanSize} from './view-geometry'
import {viewText} from './view-strings'
import '../pdf/pdf.css'
import './djvu-view.css'

type Props={
  doc:DjvuDoc;index:number;ratio?:number;lang?:string;focused?:boolean
  onIndex:(index:number,ratio:number)=>void
  onChoose:(index:number)=>void
  swipe:SwipeBinding
  mode:'continuous'|'single';setMode:(mode:'continuous'|'single')=>void
  onThumbnail:(index:number)=>void
  thumbnails:boolean;setThumbnails:(open:boolean)=>void
  t?:(key:string)=>string
}
type Measure=(index:number,size:ScanSize)=>void
type Zones=Awaited<ReturnType<DjvuDoc['zones']>>

function paint(target:HTMLElement,image:ImageData) {
  const canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  canvas.width=image.width
  canvas.height=image.height
  const ctx=canvas.getContext('2d')
  if(!ctx)throw new Error('canvas')
  ctx.putImageData(image,0,0)
  // Commit atomically: keep the previous bitmap visible while resizing.
  const old=target.querySelector('canvas')
  target.replaceChildren(canvas)
  if(old)old.width=old.height=0
}

/** The hidden text in a DjVu file is untrusted plain text. Use the decoder's
 * original pixel rectangles, not reconstructed line breaks or HTML. */
function textLayer(target:HTMLElement,zones:Zones,size:ScanSize){
  const ctx=document.createElement('canvas').getContext('2d')
  if(!ctx)return
  ctx.font='100px sans-serif'
  const space=ctx.measureText(' ').width
  const fragment=document.createDocumentFragment()
  function append(zone:Zones[number]){
    const {x,y,text}=zone
    if(!text || ![x,y,zone.width,zone.height].every(Number.isFinite))return
    if(zone.width<=0 || zone.height<=0 || x>=size.width || y>=size.height || x+zone.width<=0 || y+zone.height<=0)return
    const span=document.createElement('span')
    span.dir='auto'
    span.textContent=text
    span.style.left=x+'px'
    span.style.top=y+'px'
    // A trailing separator belongs to the copyable text, not to the word
    // rectangle. Keep it without letting two adjacent highlights overlap.
    if(/^\S+ $/.test(text))span.style.wordSpacing='-'+space+'px'
    const advance=Math.max(1,ctx!.measureText(text.trimEnd()).width)
    span.style.transform='scale('+zone.width/advance+','+zone.height/100+')'
    fragment.appendChild(span)
  }
  // Character-level documents may have thousands of zones per page. Yield
  // between chunks but publish a complete layer in a single DOM mutation.
  let next=0,frame=0
  function run(){
    const start=performance.now()
    while(next<zones.length){
      append(zones[next++])
      if(next%128===0 && performance.now()-start>6){
        frame=requestAnimationFrame(run)
        return
      }
    }
    target.replaceChildren(fragment)
  }
  run()
  return ()=>cancelAnimationFrame(frame)
}

const Paper=memo(function Paper({doc,frame,dpr,measure,rotation,lang,active,onChoose}:{
  doc:DjvuDoc;frame:Frame;dpr:number;measure:Measure;rotation:number;lang?:string
  active:boolean;onChoose:Props['onChoose']
}){
  const raster=useRef<HTMLDivElement>(null),layer=useRef<HTMLDivElement>(null)
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading')
  const [attempt,retry]=useState(0)
  const [source,setSource]=useState<{zones:Zones;size:ScanSize}>()
  const {index,x,y,width,height}=frame
  const s=viewText(lang)
  const sheet=sheetStyle(width,height,rotation)
  // At low DPI a bilevel page decoded 1:1 has very jagged small print.
  // Supersample smaller pages, respecting the shared canvas memory limit.
  const longEdge=Math.max(width,height)
  const edge=Math.ceil(longEdge*pixelScale(width,height,Math.max(dpr,Math.min(2,1800/longEdge))))

  useEffect(()=>{
    const controller=new AbortController()
    const signal=controller.signal
    void doc.pageInfo(index,signal).then(async size=>{
      if(signal.aborted)return
      measure(index,size)
      const zones=await doc.zones(index,signal)
      if(!signal.aborted && zones.length)setSource({zones,size})
    }).catch(()=>{/* Missing/malformed OCR must not prevent reading the scan. */})
    return ()=>controller.abort()
  },[doc,index,measure,attempt])

  useEffect(()=>{
    if(source && layer.current)return textLayer(layer.current,source.zones,source.size)
  },[source])

  useEffect(()=>{
    const host=raster.current!
    const controller=new AbortController()
    const signal=controller.signal
    if(!host.firstChild)setStatus('loading')
    // Debounce repeated viewport changes while a bitmap is already present.
    const timer=window.setTimeout(()=>{
      void doc.render(index,edge,signal).then(image=>{
        if(signal.aborted)return
        paint(host,image)
        setStatus('ready')
      }).catch(()=>{if(!signal.aborted)setStatus('error')})
    },host.firstChild?90:0)
    return ()=>{window.clearTimeout(timer);controller.abort()}
  },[doc,index,edge,attempt])

  useEffect(()=>{
    const host=raster.current!
    return ()=>{
      const canvas=host.querySelector('canvas')
      if(canvas)canvas.width=canvas.height=0
      host.replaceChildren()
    }
  },[])

  return <section data-djvu-index={index} data-pdf-index={index} className="ur-pdf-page"
    aria-label={s.page+' '+(index+1).toLocaleString(lang)} aria-current={active?'page':undefined}
    aria-busy={status==='loading'} style={{width,height,left:x,top:y}}
    onClick={()=>{if(!active && !window.getSelection()?.toString())onChoose(index)}}>
    <div className="ur-djvu-sheet" style={sheet}>
      <div className="ur-pdf-surface" ref={raster}/>
      <div className="ur-djvu-text textLayer" ref={layer} style={source&&{
        width:source.size.width,height:source.size.height,
        transform:'scale('+sheet.width/source.size.width+','+sheet.height/source.size.height+')',
      }}/>
    </div>
    {status==='loading'&&<div className="ur-djvu-loading" dir="auto">{s.loading}</div>}
    {status==='error'&&<div className="ur-pdf-error" role="alert" dir="auto">{s.failed}
      <button className="ur-btn" onClick={e=>{e.stopPropagation();retry(n=>n+1)}}>{s.retry}</button>
    </div>}
  </section>
})

function Thumbnails({doc,index,lang,rotation,choose}:{
  doc:DjvuDoc;index:number;lang?:string;rotation:number;choose:(i:number)=>void
}){
  const s=viewText(lang)
  const pane=useRef<HTMLDivElement>(null)
  const [items,setItems]=useState<number[]>([])
  // Scroll offsets are always LTR, while Arabic starts on the right. Keep
  // source order for Tab and assistive technology in both directions.
  const rtl=lang==='ar'
  const slot=useCallback((i:number)=>rtl?doc.pageCount-1-i:i,[doc,rtl])
  const read=useCallback(()=>{
    const el=pane.current!
    const next=thumbnailWindow(el.scrollLeft,el.clientWidth,doc.pageCount).map(slot)
    if(rtl)next.reverse()
    setItems(old=>old.length===next.length && old[0]===next[0]?old:next)
  },[doc,rtl,slot])
  useLayoutEffect(()=>{
    const el=pane.current!
    el.scrollLeft=(slot(index)+.5)*thumbStep-el.clientWidth/2
    read()
    const observer=new ResizeObserver(read)
    observer.observe(el)
    return ()=>observer.disconnect()
  },[index,read,slot])

  useEffect(()=>{
    const el=pane.current!
    const controller=new AbortController()
    const signal=controller.signal
    // The decoder's queue is serial. Yield between thumbnails, never enqueue
    // the whole strip ahead of a zoom, page jump or OCR request.
    async function fill(){
      for(const i of items){
        const slot=el.querySelector<HTMLElement>('[data-djvu-thumb="'+i+'"] .ur-djvu-preview')
        if(signal.aborted)return
        if(!slot || slot.firstChild)continue
        try{
          const image=await doc.render(i,144,signal)
          if(signal.aborted)return
          paint(slot,image)
        }catch{
          if(!signal.aborted){slot.textContent='!';slot.title=s.failed}
        }
      }
    }
    void fill()
    return ()=>controller.abort()
  },[items,doc,s.failed])

  return <div ref={pane} data-testid="djvu-page-strip" className="ur-djvu-strip"
    dir="ltr" role="group" aria-label={s.thumbs} onScroll={read} onKeyDown={ev=>{
      if(!['ArrowRight','ArrowLeft','Home','End'].includes(ev.key))return
      ev.preventDefault()
      const current=Number((ev.target as HTMLElement).closest<HTMLElement>('[data-djvu-thumb]')?.dataset.djvuThumb??index)
      const next=ev.key==='Home'?0:ev.key==='End'?doc.pageCount-1:current+((ev.key==='ArrowLeft')===rtl?1:-1)
      if(next<0 || next>=doc.pageCount)return
      const el=pane.current!
      el.scrollLeft=(slot(next)+.5)*thumbStep-el.clientWidth/2
      read()
      requestAnimationFrame(()=>el.querySelector<HTMLElement>('[data-djvu-thumb="'+next+'"]')?.focus({preventScroll:true}))
    }}>
    <div style={{width:doc.pageCount*thumbStep}}>
      {items.map(i=><button key={i} data-djvu-thumb={i} style={{left:slot(i)*thumbStep+4,width:thumbStep-8}}
        aria-current={index===i?'page':undefined} aria-label={s.page+' '+(i+1).toLocaleString(lang)}
        onClick={()=>choose(i)}>
        <span className="ur-djvu-preview" style={{transform:'rotate('+rotation+'deg)'}} aria-hidden="true"/>
        <span>{(i+1).toLocaleString(lang)}</span>
      </button>)}
    </div>
  </div>
}

export default function DjvuView({doc,index,ratio=0,onIndex,onChoose,mode,setMode,swipe,thumbnails,setThumbnails,onThumbnail,lang,focused=false}:Props) {
  const s=viewText(lang)
  const target=useRef<HTMLDivElement>(null)
  const thumbButton=useRef<HTMLButtonElement>(null)
  const closeThumbs=()=>{setThumbnails(false);thumbButton.current?.focus({preventScroll:true})}
  useBackLayer(thumbnails&&!focused,closeThumbs,40)
  useEffect(()=>{if(focused)setThumbnails(false)},[focused])
  const [rotation,setRotation]=useState(0)
  const [zoom,setZoom]=useState<Zoom>('width')
  const [port,resize]=useState({width:0,height:0,dpr:1})
  const [sizes,update]=useState(()=>new Map<number,ScanSize>())
  const measure=useCallback<Measure>((i,size)=>{
    update(current=>{
      const prev=current.get(i)??doc.first
      if(prev.width===size.width && prev.height===size.height && prev.dpi===size.dpi)return current
      return new Map(current).set(i,size)
    })
  },[doc])
  const first=useMemo(()=>pagePoints(doc.first,rotation),[doc,rotation])
  const known=useMemo(()=>new Map(Array.from(sizes,([i,size])=>[i,pagePoints(size,rotation)])),[sizes,rotation])
  const begin=mode==='continuous'?0:index
  const geometry=useMemo(()=>framesFor(mode,zoom,port,doc.pageCount,begin,first,known),
    [mode,zoom,port,doc,begin,first,known])
  const active=geometry.frames[index-begin]
  const scale=active.width/(known.get(index)??first).width*.75
  const auto=useRef<number|null>(null)
  const [offset,move]=useState(0)
  const shown=visible(geometry,offset)

  useLayoutEffect(()=>{
    const pane=target.current!
    const read=()=>{
      const width=pane.clientWidth,height=pane.clientHeight,dpr=window.devicePixelRatio||1
      resize(prev=>prev.height===height && prev.width===width && prev.dpr===dpr?prev:{width,height,dpr})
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
    pane.scrollTop=scrollFor(geometry,index,ratio)
    auto.current=pane.scrollTop
    move(pane.scrollTop)
    if(geometry.width!==old.width && geometry.width>port.width)pane.scrollLeft=(geometry.width-port.width)/2
  },[geometry,index,ratio,port])

  const scroll=()=>{
    const y=target.current!.scrollTop
    move(y)
    if(auto.current!==null && Math.abs(y-auto.current)<.5)return
    auto.current=null
    const found=positionFor(geometry,y,index)
    if(found.index!==index || Math.abs(found.ratio-ratio)>.0001){
      lastScroll.current=found
      onIndex(found.index,found.ratio)
    }
  }
  const change=(factor:number)=>setZoom(Math.min(8,Math.max(.05,scale*factor)))
  const gestures=usePageSwipe(swipe,mode==='single'&&geometry.width<=port.width+1?'page':'off')
  const layoutTitle=s.toggle+': '+(mode==='continuous'?s.single:s.continuous)
  return <div className="ur-pdf ur-djvu" data-rotation={rotation} data-layout={mode}>
    <div className="ur-pdf-controls ur-djvu-controls" role="group" aria-label={s.controls}>
      <button className="icon-btn" ref={thumbButton} data-testid="djvu-thumbnails"
        data-ui-hint={s.thumbs} aria-label={s.thumbs} aria-expanded={thumbnails} aria-pressed={thumbnails}
        onClick={()=>setThumbnails(!thumbnails)}><LayoutGrid size={17}/></button>
      <button className="icon-btn" data-testid="djvu-zoom-out" data-ui-hint={s.zoomOut} aria-label={s.zoomOut}
        disabled={scale<=.05} onClick={()=>change(.8)}><Minus size={17}/></button>
      <output dir="ltr">{Math.round(100*scale).toLocaleString(lang)}%</output>
      <button className="icon-btn" data-testid="djvu-zoom-in" data-ui-hint={s.zoomIn} aria-label={s.zoomIn}
        disabled={scale>=7.995} onClick={()=>change(1.25)}><Plus size={17}/></button>
      <button className="icon-btn" data-testid="djvu-fit-width" data-ui-hint={s.width} aria-label={s.width}
        aria-pressed={zoom==='width'} onClick={()=>setZoom('width')}><MoveHorizontal size={18}/></button>
      <button className="icon-btn" data-testid="djvu-fit-page" data-ui-hint={s.fit} aria-label={s.fit}
        aria-pressed={zoom==='fit'} onClick={()=>setZoom('fit')}><Maximize size={17}/></button>
      <button className="icon-btn" data-testid="djvu-rotate" data-ui-hint={s.rotate} aria-label={s.rotate}
        onClick={()=>setRotation(r=>(r+90)%360)}><RotateCw size={17}/></button>
      <button className="icon-btn" data-testid="djvu-layout" data-ui-hint={layoutTitle} aria-label={layoutTitle}
        onClick={()=>setMode(mode==='continuous'?'single':'continuous')}>
        {mode==='continuous'?<File size={17}/>:<GalleryVertical size={17}/>}
      </button>
    </div>
    {thumbnails&&!focused&&<Thumbnails doc={doc} index={index} lang={lang} rotation={rotation}
      choose={i=>{onThumbnail(i);closeThumbs()}}/>}
    <div className="ur-pdf-port" data-testid="djvu-port" dir="ltr" tabIndex={0}
      ref={target} onScroll={scroll} {...gestures}>
      {port.width>0 && port.height>0 && <div className={'ur-pdf-stage ur-pdf-'+mode}
        style={{width:geometry.width,height:geometry.height}}>
        {shown.map(frame=><Paper key={frame.index} doc={doc} frame={frame} measure={measure}
          dpr={port.dpr} lang={lang} active={frame.index===index} onChoose={onChoose} rotation={rotation}/>)}
      </div>}
    </div>
  </div>
}
