import {newImportId, traceImport} from './importDiagnostics'
import {nativeError} from './importCopy'

export interface NativeEnvironment {
  manufacturer: string; model: string; sdk: number; release: string
  webViewPackage: string; webViewVersion: string
}

type Batch = {session:string}
type Selection = {cancelled:true} | (Batch & {cancelled:false; count:number; schemes?:string[]})
type Staged = {name:string; size:number; mime:string; path:string}
interface ReaderImport {
  getEnvironment(): Promise<NativeEnvironment>
  pick(): Promise<Selection>
  stage(options: Batch & {index:number}): Promise<Staged>
  chunk(options: Batch & {offset:number}): Promise<{data:string}>
  discard(options: Batch): Promise<void>
  close(options: Batch): Promise<void>
}
export interface NativeImportProgress {
  stage:'picker'|'copy'|'transfer'
  /** One-based once selected. The picker has no count yet (0/0). */
  index:number
  total:number
}
type Options = {signal?:AbortSignal; onProgress?:(state:NativeImportProgress)=>void}
const errorCodes = ['picker','access','empty','incomplete','tooLarge','quota','read','transfer','busy'] as const
export type NativeImportCode = typeof errorCodes[number]
type Result = {cancelled:boolean; imported:number; errors:NativeImportCode[]}
const maxFile = 256*1024*1024
const chunkSize = 192*1024

/** Avoid initializing Capacitor on the browser/PWA host. */
export function canPickNative() {
  try {
    const cap = (window as Window & {Capacitor?: {
      getPlatform?():string; isPluginAvailable?(name:string):boolean; PluginHeaders?:{name:string}[]
    }}).Capacitor
    return cap?.getPlatform?.()==='android' &&
      !!(cap.isPluginAvailable?.('ReaderImport') || cap.PluginHeaders?.some(p=>p.name==='ReaderImport'))
  } catch { return false }
}

let registered: ReaderImport|undefined
async function bridge() {
  if (!canPickNative()) throw Error('picker')
  const {Capacitor,registerPlugin} = await import('@capacitor/core')
  registered ??= registerPlugin<ReaderImport>('ReaderImport')
  return {source:registered,convert:Capacitor.convertFileSrc}
}
export async function nativeEnvironment():Promise<NativeEnvironment|null> {
  try { return await (await bridge()).source.getEnvironment() }
  catch { return null }
}

function check(signal?:AbortSignal) {
  if (signal?.aborted) throw Error('incomplete')
}

/** Only private UUID copies returned by this plugin can use the Capacitor
 * 8.7.1 _capacitor_file_ subresource route. Never convert the provider URI,
 * a display name, a raw external path or a URL supplied by document markup. */
function checkPath(path:string) {
  if (!/^\/(?:[\w.-]+\/)*app\.universalreader\.reader(?:\.preview\d*)?\/cache\/reader-import\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.bin$/.test(path)
    || /\/\.{1,2}\//.test(path)) throw Error('transfer')
}
function localRoute(path:string, convert:(path:string)=>string) {
  const url = new URL(convert(path))
  if (url.origin!==location.origin || !['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    || !['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash
    || url.pathname!=='/_capacitor_file_'+path) throw Error('transfer')
  return url.href
}

/** Fallback only. Await each bounded bridge response and hand decoded bytes
 * directly to the WebView's Blob consumer; no document-sized JS string/array. */
async function readChunks(source: ReaderImport, session:string, size:number, signal?:AbortSignal) {
  let offset=0
  const body = new ReadableStream<Uint8Array>({
    async pull(stream) {
      check(signal)
      const {data} = await source.chunk({session,offset})
      check(signal)
      const n=Math.min(chunkSize,size-offset)
      if (typeof data!=='string' || data.length!==4*Math.ceil(n/3)) throw Error('incomplete')
      const raw=atob(data)
      if (raw.length!==n) throw Error('incomplete')
      const bytes=new Uint8Array(n)
      for (let i=0;i<n;i++) bytes[i]=raw.charCodeAt(i)
      stream.enqueue(bytes)
      offset+=n
      if (offset===size) stream.close()
    }
  }, {highWaterMark:0})
  return new Response(body).blob()
}

async function transfer(source:ReaderImport, convert:(path:string)=>string, session:string, meta:Staged,
                        id:string, signal?:AbortSignal) {
  check(signal)
  if (!Number.isSafeInteger(meta.size) || meta.size<1) throw Error('empty')
  if (meta.size>maxFile) throw Error('tooLarge')
  if (!meta.name?.trim() || meta.name.length>1024 || /[\\/\u0000-\u001f]/.test(meta.name)) throw Error('read')
  checkPath(meta.path)
  let blob:Blob
  try {
    const route=localRoute(meta.path,convert)
    const response=await fetch(route, {cache:'no-store',redirect:'error',mode:'same-origin',credentials:'omit',signal})
    if (response.status!==200 || response.redirected) throw Error('transfer')
    blob = await response.blob()
    if (blob.size!==meta.size) throw Error('incomplete')
  } catch (error) {
    check(signal)
    traceImport(id,'reading',{backend:'cache',error})
    blob=await readChunks(source,session,meta.size,signal)
  }
  check(signal)
  if (blob.size!==meta.size) throw Error('incomplete')
  // The response body has been consumed, so the File does not depend on URI
  // permission or the native cache. Format validation is shared with Web/PWA.
  return new File([blob], meta.name, {type:meta.mime})
}

function failure(id:string, error:unknown, fallback:NativeImportCode):NativeImportCode {
  const e=error as {code?:string;message?:string;data?:{exception?:string;frames?:string;mime?:string;size?:number}}|null
  const code = errorCodes.find(k=>k===e?.code || k===e?.message) ?? fallback
  // No raw provider messages, file names, URLs or bridge parameters in reports.
  const safe=Error(code)
  safe.name=e?.data?.exception??'NativeImportError'
  if (e?.data?.frames) safe.stack=safe.name+'\n'+e.data.frames.slice(0,1024)
  traceImport(id,'failed',{picker:'saf',code:nativeError(code),error:safe,mime:e?.data?.mime,size:e?.data?.size})
  return code
}

let active=false
/** One URI -> one complete File -> release cache -> await durable handoff.
 * Backpressure applies even for multi-select and user-mediated duplicates. */
export async function pickNativeFiles(onFile:(file:File,id:string)=>void|Promise<void>,options:Options={}):Promise<Result> {
  const result:Result={cancelled:false,imported:0,errors:[]}
  const {signal,onProgress}=options
  let id=newImportId()
  traceImport(id,'picker',{picker:'saf',backend:'none',scheme:'none'})
  if (active) {result.errors.push(failure(id,Error('busy'),'busy'));return result}
  active=true
  let close:(()=>Promise<void>)|undefined
  try {
    check(signal)
    onProgress?.({stage:'picker',index:0,total:0})
    const {source,convert}=await bridge()
    check(signal)
    const picked=await source.pick()
    if (picked.cancelled) {
      result.cancelled=true
      traceImport(id,'cancelled')
      return result
    }
    const {session,count}=picked
    let closing:Promise<void>|undefined
    close=()=>closing??=source.close({session}).catch(error=>{result.errors.push(failure(id,error,'read'))})
    signal?.addEventListener('abort',close,{once:true})
    window.addEventListener('pagehide',close,{once:true})
    check(signal)
    if (!session || !Number.isInteger(count) || count<1 || count>128) throw Error('read')
    for(let index=0;index<count;index++) {
      if (index) id=newImportId()
      traceImport(id,'selected',{picker:'saf',scheme:picked.schemes?.[index]??'content'})
      let fallback:NativeImportCode='read'
      try {
        check(signal)
        onProgress?.({stage:'copy',index:index+1,total:count})
        traceImport(id,'copying',{backend:'cache'})
        const meta=await source.stage({session,index})
        let file:File
        try {
          fallback='transfer'
          traceImport(id,'reading',{backend:'cache',mime:meta.mime,size:meta.size})
          onProgress?.({stage:'transfer',index:index+1,total:count})
          file=await transfer(source,convert,session,meta,id,signal)
        } finally {
          if (!closing) await source.discard({session})
        }
        check(signal)
        await onFile(file,id)
        result.imported++
        if (signal?.aborted || closing) {result.cancelled=true;break}
      } catch (error) {
        if (signal?.aborted || closing) {
          result.cancelled=true
          traceImport(id,'cancelled')
          break
        }
        result.errors.push(failure(id,error,fallback))
      }
    }
  } catch (error) {
    if (signal?.aborted) {result.cancelled=true;traceImport(id,'cancelled')}
    else result.errors.push(failure(id,error,'picker'))
  } finally {
    if (close) {
      signal?.removeEventListener('abort',close)
      window.removeEventListener('pagehide',close)
      await close()
    }
    active=false
  }
  return result
}
