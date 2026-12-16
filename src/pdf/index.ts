import {
  AnnotationMode, GlobalWorkerOptions, OPS, PDFDataRangeTransport, TextLayer,
  getDocument, type PDFDocumentLoadingTask,type PDFDocumentProxy,type PDFPageProxy,
} from 'pdfjs-dist/legacy/build/pdf.mjs'
import type {Meta,Section} from '../core/model'
import {ocrSection,type Illustration,type PageInput,type Run} from './layout'

function assets() {
  return new URL(import.meta.env.BASE_URL+'ur-pdf/',document.baseURI).href
}

// Never construct a URL from any part of an imported document. Large files
// use the local Blob as a random-access, cancellable PDF.js byte source.
const chunkSize=256*1024
class LocalSource extends PDFDataRangeTransport {
  private stopped=false
  onFailure?:()=>void
  constructor(private blob:Blob,head:Uint8Array) {super(blob.size,head,true)}
  override abort() {this.stopped=true}
  override requestDataRange(begin:number,end:number) {
    this.blob.slice(begin,end).arrayBuffer().then(bytes=>{
      if(!this.stopped) this.onDataRange(begin,new Uint8Array(bytes))
    }).catch(()=>{if(!this.stopped) this.onFailure?.()})
  }
}

function clamped(s:unknown,max=250) {
  return typeof s==='string' ? s.replace(/[\u0000-\u0008]/g,'').trim().slice(0,max)||undefined : undefined
}
async function metadata(pdf:PDFDocumentProxy):Promise<Meta> {
  const data=await pdf.getMetadata().catch(()=>null)
  const info=(data?.info || {}) as Record<string,unknown>
  const date=clamped(info.CreationDate)?.replace(/^D:(\d{4}).*$/,'$1')
  return {title:clamped(info.Title),author:clamped(info.Author),description:clamped(info.Subject,2500),
    language:clamped(info.Language,32),date}
}

export type Dimensions={width:number,height:number}
export function dimensions(page:PDFPageProxy):Dimensions {
  const {width,height}=page.getViewport({scale:1})
  if(!Number.isFinite(width+height) || Math.min(width,height)<1 || Math.max(width,height)>150000) throw Error('PDF_GEOMETRY')
  return {width,height}
}

async function raster(page:PDFPageProxy,edge:number,signal:AbortSignal,recordImages=false) {
  signal.throwIfAborted()
  const {width,height}=dimensions(page)
  const scale=Math.min(3.5,edge/Math.max(width,height))
  const viewport=page.getViewport({scale})
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(viewport.width)
  canvas.height=Math.ceil(viewport.height)
  const task=page.render({canvas,viewport,annotationMode:AnnotationMode.DISABLE,recordImages})
  const stop=()=>task.cancel()
  signal.addEventListener('abort',stop,{once:true})
  try {
    await task.promise
    return canvas
  } catch(err) {
    canvas.width=canvas.height=0
    throw err
  } finally {signal.removeEventListener('abort',stop)}
}

async function jpeg(canvas:HTMLCanvasElement,quality:number) {
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',quality))
  if(!blob || blob.size>750000) return ''
  const reader=new FileReader()
  return new Promise<string>((resolve,reject)=>{
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=()=>reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function illustrations(page:PDFPageProxy,signal:AbortSignal) {
  const result:Illustration[]=[]
  const ops=await page.getOperatorList({annotationMode:AnnotationMode.DISABLE})
  const images:number[]=[OPS.paintImageXObject,OPS.paintInlineImageXObject,OPS.paintImageXObjectRepeat]
  if(!ops.fnArray.some((op:number)=>images.includes(op))) return {images:result,area:0}
  const canvas=await raster(page,1200,signal,true)
  const crop=document.createElement('canvas')
  const {width,height}=dimensions(page)
  let area=0
  try {
    // PDF.js exposes normalized top-left, bottom-left, top-right triples.
    const coords=(page.imageCoordinates ?? []) as ArrayLike<number>
    for(let i=0;i+5<Math.min(coords.length,6*80) && result.length<8;i+=6) {
      signal.throwIfAborted()
      const [a,b,c,d,e,f]=[coords[i],coords[i+1],coords[i+2],coords[i+3],coords[i+4],coords[i+5]]
      if(!Number.isFinite(a+b+c+d+e+f)) continue
      const left=Math.max(0,Math.min(a,c,e,c+e-a)), top=Math.max(0,Math.min(b,d,f,d+f-b))
      const dx=Math.min(1,Math.max(a,c,e,c+e-a))-left
      const dy=Math.min(1,Math.max(b,d,f,d+f-b))-top
      if(dx<.07 || dy<.04 || dx*dy<.008) continue
      area=Math.max(area,dx*dy)
      if(dx*dy>.76) continue // background or full-page scan: leave it in Original
      crop.width=Math.ceil(canvas.width*dx)
      crop.height=Math.ceil(canvas.height*dy)
      crop.getContext('2d')!.drawImage(canvas,canvas.width*left,canvas.height*top,crop.width,crop.height,0,0,crop.width,crop.height)
      const src=await jpeg(crop,.84)
      if(src) result.push({x:(left+dx/2)*width,y:top*height,src})
    }
    return {images:result,area}
  } finally {canvas.width=canvas.height=crop.width=crop.height=0}
}

async function textRuns(page:PDFPageProxy,signal:AbortSignal) {
  const stream=page.streamTextContent().getReader()
  const viewport=page.getViewport({scale:1})
  const runs:Run[]=[]
  let length=0
  try {
    while(true) {
      signal.throwIfAborted()
      const {done,value}=await stream.read()
      if(done) break
      for(const item of value.items) {
        if(!('str' in item) || !item.str.trim()) continue
        length+=item.str.length
        if(length>500000 || runs.length>=35000) throw Error('PDF_TEXT_LIMIT')
        const [x,y]=viewport.convertToViewportPoint(item.transform[4],item.transform[5])
        const size=Math.abs(item.height || Math.hypot(item.transform[2],item.transform[3]))*page.userUnit
        runs.push({value:item.str,x,y,width:Math.abs(item.width)*page.userUnit,size,rtl:item.dir==='rtl'})
      }
    }
    return runs
  } finally {await stream.cancel().catch(()=>{})}
}

class LayoutWorker {
  private worker?:Worker
  private sequence=0
  private pending=new Map<number,{resolve:(s:Section)=>void,reject:(e:Error)=>void}>()
  dispose() {
    this.worker?.terminate()
    this.worker=undefined
    for(const entry of this.pending.values()) entry.reject(Error('PDF_CLOSED'))
    this.pending.clear()
  }
  compute(page:PageInput) {
    if(!this.worker) {
      this.worker=new Worker(new URL('./layout.worker.ts',import.meta.url),{type:'module'})
      this.worker.onmessage=({data})=>{
        const job=this.pending.get(data.id)
        this.pending.delete(data.id)
        if(data.error) job?.reject(Error('PDF_REFLOW'))
        else job?.resolve(data.section)
      }
      this.worker.onerror=()=>this.dispose()
    }
    const id=++this.sequence
    return new Promise<Section>((resolve,reject)=>{
      this.pending.set(id,{resolve,reject})
      this.worker!.postMessage({id,page})
    })
  }
}

function remember<T>(map:Map<number,T>,index:number,value:T,limit:number) {
  map.delete(index)
  map.set(index,value)
  if(map.size>limit) map.delete(map.keys().next().value!)
}

export class PdfDoc {
  readonly pageCount:number
  private flow=new Map<number,Section>()
  private quick=new Map<number,Section>()
  private scanned=new Map<number,Section>()
  private candidates=new Set<number>()
  private layout=new LayoutWorker()
  private close=new AbortController()
  private running?:AbortController
  private closed?:Promise<void>

  constructor(private pdf:PDFDocumentProxy,private task:PDFDocumentLoadingTask,readonly meta:Meta,readonly first:Dimensions) {
    this.pageCount=pdf.numPages
  }

  async page(index:number) {
    this.close.signal.throwIfAborted()
    if(!Number.isInteger(index) || index<0 || index>=this.pageCount) throw RangeError('PDF_INDEX')
    return this.pdf.getPage(index+1)
  }

  async section(index:number,includeImages=true):Promise<Section> {
    const cached=this.scanned.get(index) || this.flow.get(index) || (!includeImages && this.quick.get(index))
    if(cached) return cached
    const page=await this.page(index)
    const signal=this.close.signal
    try {
      const runs=await textRuns(page,signal)
      const figures=includeImages && runs.length
        ? await illustrations(page,signal).catch(()=>({images:[],area:0}))
        : {images:[],area:0}
      signal.throwIfAborted()
      const section=await this.layout.compute({index,width:dimensions(page).width,runs,images:figures.images})
      const useful=section.text.replace(/[^\p{L}\p{N}]/gu,'').length
      // Never run OCR automatically on the whole book. Offer it for pages
      // with absent/low-coverage text or a dominant scan only.
      if(useful<16 || (figures.area>.45 && useful<250) || section.text.includes('\ufffd\ufffd\ufffd')) this.candidates.add(index)
      if(includeImages) remember(this.flow,index,section,5)
      else remember(this.quick,index,section,24)
      return this.scanned.get(index) ?? section
    } finally {page.cleanup()}
  }

  canScan(index:number) {return this.candidates.has(index) && !this.scanned.has(index)}

  async scan(index:number,signal?:AbortSignal):Promise<Section> {
    if(!this.canScan(index)) return this.section(index)
    signal?.throwIfAborted()
    this.running?.abort()
    const control=this.running=new AbortController()
    const cancel=()=>control.abort()
    signal?.addEventListener('abort',cancel,{once:true})
    let canvas:HTMLCanvasElement|undefined,page:PDFPageProxy|undefined
    try {
      page=await this.page(index)
      const {recognize}=await import('./ocr')
      canvas=await raster(page,2100,control.signal)
      const text=await recognize(canvas,assets()+'ocr/',control.signal)
      control.signal.throwIfAborted()
      if(!text.trim()) throw Error('PDF_OCR_EMPTY')
      const scanned=ocrSection(index,text)
      remember(this.scanned,index,scanned,100)
      return scanned
    } finally {
      signal?.removeEventListener('abort',cancel)
      if(canvas) canvas.width=canvas.height=0
      page?.cleanup()
      if(this.running===control) this.running=undefined
    }
  }
  
  async cover():Promise<string|undefined> {
    if(this.meta.cover) return this.meta.cover
    const page=await this.page(0)
    let canvas:HTMLCanvasElement|undefined
    try {
      canvas=await raster(page,480,this.close.signal)
      return this.meta.cover=await jpeg(canvas,.78)||undefined
    } finally {
      if(canvas) canvas.width=canvas.height=0
      page.cleanup()
    }
  }

  destroy():Promise<void> {
    if(!this.closed) {
      this.close.abort()
      this.running?.abort()
      this.layout.dispose()
      this.flow.clear()
      this.quick.clear()
      this.scanned.clear()
      this.candidates.clear()
      this.closed=this.task.destroy().finally(()=>TextLayer.cleanup())
    }
    return this.closed
  }
}

export async function openPdf(file:Blob,{signal,metadataOnly=false}:{
  signal?:AbortSignal; metadataOnly?:boolean
}={}):Promise<PdfDoc> {
  signal?.throwIfAborted()
  if(file.size>256*1024*1024) throw Error('tooLarge')
  if(file.size<8) throw Error('PDF_INVALID')
  const head=new Uint8Array(await file.slice(0,chunkSize).arrayBuffer())
  signal?.throwIfAborted()
  if(!new TextDecoder().decode(head.subarray(0,1024)).includes('%PDF-')) throw Error('PDF_INVALID')
  const base=assets()
  GlobalWorkerOptions.workerSrc=base+'worker.js'
  GlobalWorkerOptions.rendererSrc=base+'renderer.js'
  const range=file.size>chunkSize ? new LocalSource(file,head) : undefined
  // The display API renders appearance pixels, never annotation actions,
  // document scripts, attachments, interactive forms or navigable links.
  const task=getDocument({
    ...(range ? {range,rangeChunkSize:chunkSize,disableStream:true,disableAutoFetch:true} : {data:head}),
    cMapUrl:base+'cmaps/', cMapPacked:true, iccUrl:base+'iccs/',
    wasmUrl:base+'wasm/',standardFontDataUrl:base+'standard_fonts/',
    // A conservative import needs the parser, not a second rendering worker.
    // Rendering fonts in that worker also requires structuredClone.
    disableWorkerRendering:metadataOnly || typeof structuredClone!=='function',
    enableXfa:false, maxImageSize:32_000_000, canvasMaxAreaInBytes:48*1024*1024,
    useSystemFonts:false,verbosity:0,
  })
  // PDF.js destroy() may wait for a worker handshake. Race the whole open,
  // including metadata, so cancellation/timeout never wedges the queue.
  let interrupt!:(reason:Error)=>void
  const interrupted=new Promise<never>((_,reject)=>{interrupt=reject})
  const cancel=()=>interrupt(signal?.reason??new DOMException('Aborted','AbortError'))
  signal?.addEventListener('abort',cancel,{once:true})
  if(range) range.onFailure=()=>interrupt(Error('unreadable'))
  const timeout=setTimeout(()=>interrupt(Error('PDF_TIMEOUT')),45000)
  try {
    const pdf=await Promise.race([task.promise,interrupted])
    if(pdf.numPages<1 || pdf.numPages>12000) throw Error('tooLarge')
    const [meta,first]=await Promise.race([Promise.all([metadata(pdf),pdf.getPage(1)]),interrupted])
    if(range) range.onFailure=()=>{void task.destroy().catch(()=>{})}
    return new PdfDoc(pdf,task,meta,dimensions(first))
  } catch(e) {
    range?.abort()
    void task.destroy().catch(()=>{})
    if(e instanceof Error && e.name==='PasswordException') throw Error('protected')
    throw e
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort',cancel)
  }
}
