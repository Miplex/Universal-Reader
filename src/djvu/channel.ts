import type {Commands, ResponseMessage} from './protocol'

type Pending = {
  start:()=>void; resolve:(result:unknown)=>void; reject:(error:Error)=>void
  cleanup:()=>void; cancelled:boolean
}
const cancelled = ()=>new DOMException('Closed','AbortError')

/** Single-flight channel. Superseded thumbnails/resize jobs are discarded
 * before decoding. Dropping an active result never lets the next message
 * receive the wrong bitmap. Termination also releases WASM linear memory. */
export class Channel {
  private worker = new Worker(new URL('./decoder.worker.ts',import.meta.url),{type:'module'})
  private active?:Pending
  private queue:Pending[] = []
  private timeout?:ReturnType<typeof setTimeout>
  private finished = false

  constructor() {
    this.worker.onerror = this.worker.onmessageerror = ()=>this.close(Error('DJVU_WORKER'))
    this.worker.onmessage = ({data}:MessageEvent<ResponseMessage>)=>{
      const job = this.active
      if(!job) return
      clearTimeout(this.timeout)
      this.active = undefined
      job.cleanup()
      if(!job.cancelled) {
        if('error' in data) job.reject(Error(data.error))
        else job.resolve(data.result)
      }
      this.advance()
    }
  }

  private advance() {
    if(this.active || this.finished) return
    const next = this.queue.shift()
    if(!next) return
    this.active = next
    this.timeout = setTimeout(()=>this.close(Error('DJVU_TIMEOUT')),45_000)
    try { next.start() }
    catch { this.close(Error('DJVU_WORKER')) }
  }

  request<K extends keyof Commands>(op:K, args:Commands[K]['args'], signal?:AbortSignal) {
    return new Promise<Commands[K]['result']>((resolve,reject)=>{
      if(this.finished || signal?.aborted) return reject(cancelled())
      if(this.queue.length >= 64) return reject(Error('DJVU_BUSY'))
      const abort = ()=>{
        job.cancelled = true
        if(this.active !== job) this.queue = this.queue.filter(entry=>entry!==job)
        reject(cancelled())
      }
      const job:Pending = {
        start:()=>this.worker.postMessage({op,args}),
        cleanup:()=>signal?.removeEventListener('abort',abort),
        resolve:value=>resolve(value as Commands[K]['result']), reject, cancelled:false,
      }
      signal?.addEventListener('abort',abort,{once:true})
      this.queue.push(job)
      this.advance()
    })
  }

  close(err:Error = cancelled()) {
    if(this.finished) return
    this.finished = true
    clearTimeout(this.timeout)
    this.worker.terminate()
    for(const job of [this.active,...this.queue]) {
      job?.cleanup()
      job?.reject(err)
    }
    this.active = undefined
    this.queue.length = 0
  }
}
