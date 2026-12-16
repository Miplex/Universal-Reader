import {createWorker,OEM,type Worker} from 'tesseract.js'

// All three URLs point into the local installation, never to a model CDN.
// One worker per explicit scan keeps cancellation predictable on mobile.
export async function recognize(canvas:HTMLCanvasElement,base:string,signal:AbortSignal) {
  signal.throwIfAborted()
  let worker:Worker|undefined,closed=false
  let rejectFailure!:(err:Error)=>void
  const failure=new Promise<never>((_,reject)=>{rejectFailure=reject})
  const stop=()=>rejectFailure(new DOMException('Scan cancelled','AbortError'))
  const timer=setTimeout(()=>rejectFailure(Error('PDF_OCR_TIMEOUT')),90000)
  signal.addEventListener('abort',stop,{once:true})
  try {
    const start=createWorker('eng',OEM.LSTM_ONLY,{
      workerPath:base+'worker.min.js',workerBlobURL:false,
      corePath:base+'tesseract-core-lstm.wasm.js',langPath:base,
      cacheMethod:'none',gzip:false,errorHandler:()=>rejectFailure(Error('PDF_OCR_FAILED')),
    }).then(w=>{
      if(closed) void w.terminate()
      return w
    })
    worker=await Promise.race([start,failure])
    signal.throwIfAborted()
    const {data}=await Promise.race([worker.recognize(canvas),failure])
    return data.text
  } finally {
    closed=true
    signal.removeEventListener('abort',stop)
    clearTimeout(timer)
    await worker?.terminate()
  }
}
