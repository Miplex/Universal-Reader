import {createWorker, OEM, type Worker} from 'tesseract.js'
import {alignZones, cleanText, maxZones, type Dimensions, type Layer, type Zone} from './layout'
import type {OcrLanguage} from './cache'

/** Recognition runs only after an explicit page request; no language,
 * script or core URL can be derived from the document's metadata. */
export async function recognizePage(canvas:HTMLCanvasElement, size:Dimensions, base:string,
                                   language:OcrLanguage, signal:AbortSignal):Promise<Layer> {
  signal.throwIfAborted()
  if(!['eng','rus','tur','ara'].includes(language)) throw Error('DJVU_OCR_LANGUAGE')
  let worker:Worker|undefined, closed = false
  let fail!:(reason:Error)=>void
  const failure = new Promise<never>((_,reject)=>{fail=reject})
  const cancel = ()=>fail(new DOMException('Scan cancelled','AbortError'))
  const timeout = setTimeout(()=>fail(Error('DJVU_OCR_TIMEOUT')),90_000)
  signal.addEventListener('abort',cancel,{once:true})
  try {
    const start = createWorker(language,OEM.LSTM_ONLY,{
      workerPath:base+'worker.min.js',workerBlobURL:false,
      corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,
      gzip:false,cacheMethod:'none',errorHandler:()=>fail(Error('DJVU_OCR_FAILED')),
    }).then(instance=>{
      if(closed) void instance.terminate()
      return instance
    })
    worker = await Promise.race([start,failure])
    signal.throwIfAborted()
    const {data} = await Promise.race([worker.recognize(canvas,{},{text:true,blocks:true}),failure])
    signal.throwIfAborted()
    const source = cleanText(data.text)
    if(!source || !/[\p{L}\p{N}]/u.test(source)) throw Error('DJVU_OCR_EMPTY')
    const sx = size.width/canvas.width, sy = size.height/canvas.height
    const zones:Zone[] = []
    for(const block of data.blocks ?? []) for(const paragraph of block.paragraphs) {
      for(const line of paragraph.lines) for(const word of line.words) {
        if(zones.length===maxZones) return {source,zones:[]}
        const {x0,y0,x1,y1} = word.bbox
        zones.push({text:word.text,x:x0*sx,y:y0*sy,width:(x1-x0)*sx,height:(y1-y0)*sy})
      }
    }
    return {source,zones:alignZones(source,zones,size)}
  } finally {
    closed = true
    signal.removeEventListener('abort',cancel)
    clearTimeout(timeout)
    await worker?.terminate()
  }
}
