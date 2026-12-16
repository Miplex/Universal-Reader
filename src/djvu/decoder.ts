import init, {WasmDocument, WasmLazyDocument, wasmSimd128Supported, type WasmPage} from 'djvu-rs'
import {alignZones, cleanText, maxZones, type Layer} from './layout'
import {inspectContainer, localSource} from './metadata'
import {maxPages, pageDimensions, targetDpi, validateRaster} from './limits'
import type {Header, Pixels} from './protocol'

function grid(page:WasmPage) {
  const dpi = page.dpi()
  return {width:page.width_at(dpi), height:page.height_at(dpi), dpi}
}

function bytesOf(pixels:Uint8ClampedArray, width:number, height:number):Pixels {
  validateRaster(width,height)
  if(pixels.length !== width*height*4) throw Error('DJVU_RENDER')
  const bytes = pixels.buffer instanceof ArrayBuffer && pixels.byteOffset===0 && pixels.byteLength===pixels.buffer.byteLength
    ? pixels as Uint8ClampedArray<ArrayBuffer> : pixels.slice()
  return {width,height,bytes}
}

/** One owner per worker. The range reader sees only the supplied Blob; file
 * names, INCL chunks, annotations and links cannot become network requests. */
export class Decoder {
  private lazy?:WasmLazyDocument
  private full?:WasmDocument
  private pages = 0
  private digest?:string
  constructor(private file:Blob) {}

  async open(preview:boolean):Promise<Header> {
    const read = localSource(this.file)
    const meta = await inspectContainer(this.file.size,read)
    // Production: Vite rewrites the package's relative URLs to hashed,
    // precached files beside the worker. Development dependency prebundling
    // otherwise relocates the JS glue without copying the WASM files.
    if(import.meta.env.DEV) {
      const url = wasmSimd128Supported()
        ? new URL('../../node_modules/djvu-rs/simd128/djvu_rs_bg.wasm',import.meta.url)
        : new URL('../../node_modules/djvu-rs/scalar/djvu_rs_bg.wasm',import.meta.url)
      await init(url)
    } else await init()
    if(preview) {
      // Import does not need the hidden text. Avoid reading or copying a
      // complete large volume just to generate its library thumbnail.
      this.lazy = await WasmLazyDocument.open(this.file.size,read)
      this.pages = this.lazy.page_count()
    } else {
      this.pages = (await this.document()).page_count()
    }
    if(!this.pages || this.pages>maxPages) throw Error('tooLarge')
    const first = await this.info(0)
    return {meta:{...meta,pageCount:this.pages},first,pageCount:this.pages}
  }

  private async document() {
    if(!this.full) {
      this.lazy?.free()
      this.lazy = undefined
      // Only the owned-buffer API exposes TXTz/TXTa and geometry. Bundled
      // pages still materialize on demand. Never retain a JS buffer as well.
      this.full = WasmDocument.from_bytes(new Uint8Array(await this.file.arrayBuffer()))
      if(this.pages && this.full.page_count() !== this.pages) throw Error('DJVU_INVALID')
    }
    return this.full
  }

  private check(index:number) {
    if(!Number.isInteger(index) || index<0 || index>=this.pages) throw Error('DJVU_INDEX')
  }

  async info(index:number) {
    this.check(index)
    if(this.lazy) {
      const [width,height,dpi] = await this.lazy.page_info(index)
      return pageDimensions(width,height,dpi)
    }
    const page = (await this.document()).page(index)
    try {
      const {width,height,dpi} = grid(page)
      return pageDimensions(width,height,dpi)
    } finally {page.free()}
  }

  async render(index:number, edge:number) {
    this.check(index)
    if(this.lazy) {
      const [width,height,dpi] = await this.lazy.page_info(index)
      const pixmap = await this.lazy.render_page(index,targetDpi(width,height,dpi,edge))
      try {return bytesOf(pixmap.to_bytes(),pixmap.width(),pixmap.height())}
      finally {pixmap.free()}
    }
    const page = (await this.document()).page(index)
    try {
      const {width,height,dpi} = grid(page)
      const target = targetDpi(width,height,dpi,edge)
      const w = page.width_at(target), h = page.height_at(target)
      validateRaster(w,h)
      return bytesOf(page.render(target),w,h)
    } finally {page.free()}
  }

  async layer(index:number, withZones:boolean):Promise<Layer> {
    this.check(index)
    const page = (await this.document()).page(index)
    try {
      const size = grid(page)
      const dimensions = pageDimensions(size.width,size.height,size.dpi)
      let source = ''
      try {source = cleanText(page.text() || '')}
      catch { /* a damaged hidden layer does not make the scan unusable */ }
      if(withZones && source) {
        try {
          const json = page.text_zones_json(size.dpi)
          if(json && json.length<=2_000_000) {
            const records = JSON.parse(json)
            if(Array.isArray(records) && records.length<=maxZones) {
              const zones = records.map(({x,y,w,h,t})=>({x,y,width:w,height:h,text:t}))
              return {source,zones:alignZones(source,zones,dimensions)}
            }
          }
        } catch { /* usable text without usable coordinates is still searchable */ }
      }
      return {source,zones:[]}
    } finally {page.free()}
  }

  /** Computed only for a cache hit or after an explicit scan. Fixed-size
   * chunks bound WebCrypto's temporary memory even on a large document. */
  async fingerprint() {
    if(this.digest) return this.digest
    if(!globalThis.crypto?.subtle) return ''
    const step = 1024 * 1024
    const leaves = new Uint8Array(Math.ceil(this.file.size/step)*32)
    for(let i=0; i<this.file.size; i+=step) {
      const bytes = await this.file.slice(i,i+step).arrayBuffer()
      leaves.set(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),i/step*32)
    }
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',leaves))
    return this.digest = Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('')
  }

  free() {
    this.lazy?.free()
    this.full?.free()
    this.lazy = undefined
    this.full = undefined
  }
}
