import type { Format, FlowDoc, Meta } from '../core/model'
import type { FlowFormat } from './engine'

// One worker per job: its document tree, buffers and decoder state can be
// reclaimed at termination. The time limit applies even to synchronous parsers.
async function process<T>(file: Blob & {name?:string}, format?: FlowFormat, metaOnly = false,signal?:AbortSignal,onBytes?:(read:number)=>void): Promise<T> {
  signal?.throwIfAborted()
  const name = file.name ?? ''
  if (typeof Worker === 'undefined') {
    // Unit test/Node adapter. All supported browsers use the worker path.
    const parser = await import('./engine')
    if (!format) return await parser.detectDocument(file, name) as T
    const doc = await parser.readDocument(file, format, metaOnly,onBytes)
    return (metaOnly ? doc.meta : doc) as T
  }
  const worker = new Worker(new URL('./worker.ts',import.meta.url),{type:'module'})
  let timeout: ReturnType<typeof setTimeout> | undefined
  let stop:(()=>void)|undefined
  try {
    return await new Promise<T>((resolve,reject) => {
      stop=()=>reject(signal?.reason??new DOMException('Cancelled','AbortError'))
      signal?.addEventListener('abort',stop,{once:true})
      if(signal?.aborted){stop();return}
      timeout = setTimeout(() => reject(new Error('tooLarge')), 45000)
      worker.onerror = worker.onmessageerror = () => reject(new Error('invalid'))
      worker.onmessage = ({data}) => {
        if (typeof data.bytes==='number') {onBytes?.(data.bytes);return}
        if (data.error) reject(new Error(data.error))
        else resolve(data.result)
      }
      worker.postMessage({file, name, format, metaOnly})
    })
  } finally {
    if(stop)signal?.removeEventListener('abort',stop)
    clearTimeout(timeout)
    worker.terminate()
  }
}
export const detect = (file:Blob & {name?:string},signal?:AbortSignal) => process<Format>(file,undefined,false,signal)
export const openFlow = (file:Blob, format:FlowFormat,signal?:AbortSignal) => process<FlowDoc>(file,format,false,signal)
export const inspectFlow = (file:Blob, format:FlowFormat,signal?:AbortSignal,onBytes?:(read:number)=>void) => process<Meta>(file,format,true,signal,onBytes)
