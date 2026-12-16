import type {Meta,Section} from '../core/model'
import {Channel} from './channel'
import {cachedPageNumbers, readOcr, writeOcr, type OcrLanguage} from './cache'
import {alignZones, cleanText, pageSection, usable, type Dimensions, type Layer} from './layout'
import {maxDocumentBytes} from './metadata'
import type {Header} from './protocol'

export type {OcrLanguage} from './cache'
export type {Dimensions, Zone} from './layout'

const assets = ()=>new URL(import.meta.env.BASE_URL+'ur-pdf/',document.baseURI).href

function remember<T>(values:Map<number,T>,index:number,value:T,count:number) {
  values.delete(index)
  values.set(index,value)
  if(values.size > count) values.delete(values.keys().next().value!)
}

function canvasFor(image:ImageData) {
  const canvas = document.createElement('canvas')
  canvas.width = image.width
  canvas.height = image.height
  const context = canvas.getContext('2d')
  if(!context) throw Error('DJVU_CANVAS')
  context.putImageData(image,0,0)
  return canvas
}

export class DjvuDoc {
  readonly pageCount:number
  readonly meta:Meta
  readonly first:Dimensions
  private sizes = new Map<number,Dimensions>()
  private layers = new Map<number,Layer>()
  private quick = new Map<number,Layer>()
  private scanned = new Map<number,Layer>()
  private candidates = new Set<number>()
  private lifetime = new AbortController()
  private running?:AbortController
  private saved?:Promise<Set<number>>

  constructor(private channel:Channel, header:Header, private bookId?:string) {
    this.pageCount = header.pageCount
    this.meta = header.meta
    this.first = header.first
    this.sizes.set(0,this.first)
  }

  private check(index:number) {
    this.lifetime.signal.throwIfAborted()
    if(!Number.isInteger(index) || index<0 || index>=this.pageCount) throw RangeError('DJVU_INDEX')
  }

  async pageInfo(index:number,signal?:AbortSignal):Promise<Dimensions> {
    signal?.throwIfAborted()
    this.check(index)
    const cached = this.sizes.get(index)
    if(cached) return cached
    const size = await this.channel.request('info',{index},signal)
    this.sizes.set(index,size)
    return size
  }

  async render(index:number,maxEdge = 1800,signal?:AbortSignal):Promise<ImageData> {
    this.check(index)
    const {width,height,bytes} = await this.channel.request('image',{index,edge:maxEdge},signal)
    signal?.throwIfAborted()
    return new ImageData(bytes,width,height)
  }

  async cover():Promise<string|undefined> {
    if(this.meta.cover) return this.meta.cover
    const canvas = canvasFor(await this.render(0,480,this.lifetime.signal))
    const thumb = document.createElement('canvas')
    try {
      // Limit even the unusual 1-DPI encodings where a decoder cannot
      // request a fractional DPI. The stored thumbnail remains small.
      const scale = Math.min(1,480/Math.max(canvas.width,canvas.height))
      thumb.width = Math.max(1,Math.round(canvas.width*scale))
      thumb.height = Math.max(1,Math.round(canvas.height*scale))
      const context = thumb.getContext('2d')
      if(!context) return
      context.drawImage(canvas,0,0,thumb.width,thumb.height)
      const result = thumb.toDataURL('image/jpeg',.78)
      if(result.startsWith('data:image/jpeg;base64,') && result.length < 750_000) this.meta.cover = result
      return this.meta.cover
    } finally {canvas.width=canvas.height=thumb.width=thumb.height=0}
  }

  private async cachedOcr(index:number,signal?:AbortSignal):Promise<Layer|undefined> {
    if(!this.bookId) return
    const pages = await (this.saved ??= cachedPageNumbers(this.bookId))
    if(!pages.has(index)) return
    signal?.throwIfAborted()
    const saved = await readOcr(this.bookId,index)
    if(!saved || !saved.fingerprint || saved.fingerprint !== await this.channel.request('fingerprint',{},signal)) return
    const source = cleanText(saved.layer?.source)
    if(!source) return
    const zones = alignZones(source,saved.layer.zones,await this.pageInfo(index,signal))
    return {source,zones}
  }

  private rememberOcr(index:number,layer:Layer) {
    this.candidates.delete(index)
    this.quick.delete(index)
    this.layers.delete(index)
    remember(this.scanned,index,layer,12)
  }

  private async read(index:number,withZones:boolean,signal?:AbortSignal):Promise<Layer> {
    signal?.throwIfAborted()
    this.check(index)
    const cached = this.scanned.get(index) ?? this.layers.get(index) ?? (!withZones && this.quick.get(index))
    if(cached) return cached
    const layer = await this.channel.request('layer',{index,withZones},signal)
    if(!usable(layer.source)) {
      // Cache errors must not turn a local scan into an unreadable document.
      const found = await this.cachedOcr(index,signal).catch(()=>undefined)
      signal?.throwIfAborted()
      this.lifetime.signal.throwIfAborted()
      const newer = this.scanned.get(index)
      if(newer) return newer
      if(found) {
        this.rememberOcr(index,found)
        return found
      }
      this.candidates.add(index)
    }
    if(withZones) remember(this.layers,index,layer,5)
    else remember(this.quick,index,layer,20)
    return layer
  }

  async zones(index:number,signal?:AbortSignal) {return (await this.read(index,true,signal)).zones}

  async section(index:number,includeImages=true):Promise<Section> {
    // Original View retains the exact page. Adaptive uses the hidden text
    // and geometric hints, not a guessed reconstruction of scanned figures.
    return pageSection(index,await this.read(index,includeImages))
  }

  canScan(index:number) {return this.candidates.has(index) && !this.scanned.has(index)}

  async scan(index:number,signal?:AbortSignal,language:OcrLanguage='eng'):Promise<Section> {
    signal?.throwIfAborted()
    const section = await this.section(index)
    signal?.throwIfAborted()
    if(!this.canScan(index)) return section
    this.running?.abort()
    const controller = this.running = new AbortController()
    const cancel = ()=>controller.abort()
    signal?.addEventListener('abort',cancel,{once:true})
    let canvas:HTMLCanvasElement|undefined
    try {
      const [{recognizePage},size] = await Promise.all([import('./ocr'),this.pageInfo(index)])
      canvas = canvasFor(await this.render(index,2200,controller.signal))
      const layer = await recognizePage(canvas,size,assets()+'ocr/',language,controller.signal)
      controller.signal.throwIfAborted()
      if(this.bookId) {
        const fingerprint = await this.channel.request('fingerprint',{},controller.signal)
        if(fingerprint) await writeOcr({bookId:this.bookId,index,fingerprint,language,layer},controller.signal)
          .then(()=>this.saved=undefined)
          .catch(()=>{/* storage quota: still provide the result in this session */})
      }
      controller.signal.throwIfAborted()
      this.rememberOcr(index,layer)
      return pageSection(index,layer)
    } finally {
      signal?.removeEventListener('abort',cancel)
      if(canvas) canvas.width=canvas.height=0
      if(this.running===controller) this.running=undefined
    }
  }

  async destroy() {
    if(this.lifetime.signal.aborted) return
    this.lifetime.abort()
    this.running?.abort()
    this.channel.close()
    this.layers.clear()
    this.quick.clear()
    this.scanned.clear()
    this.candidates.clear()
    this.sizes.clear()
  }
}

export async function openDjvu(file:Blob,bookId?:string,signal?:AbortSignal):Promise<DjvuDoc> {
  signal?.throwIfAborted()
  if(file.size > maxDocumentBytes) throw Error('tooLarge')
  if(file.size < 28) throw Error('DJVU_INVALID')
  const channel = new Channel()
  try {
    const header = await channel.request('open',{file,preview:!bookId && !!signal},signal)
    signal?.throwIfAborted()
    return new DjvuDoc(channel,header,bookId)
  } catch (error) {
    channel.close()
    throw error
  }
}
