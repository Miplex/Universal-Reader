import {read,run,type Store} from './database'
import type {Media} from '.'

/**
 * Keep the original database, version, six stores and public string IDs.
 * Array keys sort after string keys in IDB. These private records are not
 * library entities and are never included in .uread backups.
 *
 * Ordinary devices store the original Blob. On a Blob-specific failure only,
 * write bounded ArrayBuffers under a fresh random generation. A final single
 * transaction publishes the manifest and the book, and retires the marker.
 * No Blob I/O or external promise is awaited inside any IDB transaction.
 */
const CHUNK = 512 * 1024
const RETENTION = 60 * 60 * 1000
const publicKeys = () => IDBKeyRange.upperBound([],true)
const parts = (token:string) => IDBKeyRange.bound(['part',token],['part',token,[]])
const marker = (token:string) => ['stage',token]
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
type Ref = {token:string; size:number; type:string; chunkSize:number}
type Row = Media | {id:string; chunks:Ref}
type Source = {data:Blob; signal?:AbortSignal}
type MediaStore = 'files'|'covers'
type Stores = (name:Store)=>IDBObjectStore
type Writer = (name:MediaStore,id:string,entry:Source)=>Promise<MediaBackend>
export type MediaBackend = 'idb-blob'|'idb-chunks'
const abort = () => new DOMException('interrupted','AbortError')
const unreadable = () => new DOMException('unreadable','NotReadableError')
const nameOf = (error:unknown) => (error as DOMException)?.name

// Generic abort, quota, schema/constraint and permission errors are NOT an
// invitation to rewrite data. Some WebViews use UnknownError for Blob I/O.
function blobError(error:unknown) {
  const name = nameOf(error)
  return name==='DataCloneError' || name==='NotReadableError' ||
    (name==='UnknownError' && /blob|serializ|clon(e|ing)/i.test((error as Error)?.message))
}

function drop(files:IDBObjectStore,generation:string) {
  files.delete(parts(generation))
  files.delete(marker(generation))
}

let swept = 0
export function sweepOnce() {
  if (swept && Date.now()-swept<RETENTION) return
  swept = Date.now()
  // Killing the WebView can interrupt both an import and its finally block.
  // Active copies heartbeat per part. Published generations have no marker.
  void run(['files'],'readwrite',async s=>{
    const files = s('files')
    const stale = await read(files.getAll(IDBKeyRange.bound(['stage'],['stage',[]])))
    for (const row of stale) {
      if (Date.now()-row.at>RETENTION) drop(files,row.id[1])
    }
  }).catch(()=>{swept=0})
}

async function stage({data,signal}:Source,ref:Ref) {
  for (let start=0;start<data.size;start+=CHUNK) {
    if (signal?.aborted) throw abort()
    const end = Math.min(start+CHUNK,data.size)
    const bytes = await data.slice(start,end).arrayBuffer()
    if (bytes.byteLength!==end-start) throw unreadable()
    if (signal?.aborted) throw abort()
    await run(['files'],'readwrite', async s=>{
      const files = s('files')
      const id = marker(ref.token)
      if (!start) files.add({id,at:Date.now()})
      else {
        if (!await read(files.count(id))) throw abort()
        files.put({id,at:Date.now()})
      }
      const key = ['part',ref.token,start/CHUNK]
      await read(files.add({id:key,data:bytes}))
      const saved = await read(files.get(key))
      if (!(saved?.data instanceof ArrayBuffer) || saved.data.byteLength!==bytes.byteLength) {
        throw new DOMException('storageUnavailable','DataCloneError')
      }
    })
  }
}

let blobProbeError:unknown
export async function mediaTransaction<T>(
  stores:Store[], sources:Source[],
  task:(s:Stores,add:Writer)=>Promise<T>,
  onFallback?:(error:unknown)=>void
):Promise<T> {
  let writingBlob = false
  const attempt = (staged?:Map<Source,Ref>) => run(stores,'readwrite',async s=>{
    const attached = new Set<Source>()
    const result = await task(s,async(name,id,source)=>{
      if (source.signal?.aborted) throw abort()
      const store = s(name)
      if (staged) {
        const ref = staged.get(source)
        if (!ref || attached.has(source)) throw abort()
        const files = s('files')
        if (!await read(files.count(marker(ref.token))) ||
            await read(files.count(parts(ref.token))) !== Math.ceil(ref.size/ref.chunkSize)) throw abort()
        if (source.signal?.aborted) throw abort()
        store.add({id,chunks:ref})
        files.delete(marker(ref.token))
        attached.add(source)
        return 'idb-chunks'
      }
      writingBlob = true
      if (blobProbeError) throw blobProbeError
      const data = source.data.slice(0,source.data.size,source.data.type)
      if (data.size!==source.data.size) throw unreadable()
      await read(store.add({id,data}))
      // Reading a Blob handle does not decode or duplicate its bytes. Do not
      // commit a book if the IDB implementation silently dropped the payload.
      const row = await read(store.get(id))
      if (!(row?.data instanceof Blob) || row.data.size!==data.size) {
        throw new DOMException('storageUnavailable','DataCloneError')
      }
      return 'idb-blob'
    })
    // Duplicates, cancellations and CAS misses can leave some entries unused.
    if (staged) for (const [entry,ref] of staged) {
      if (!attached.has(entry)) drop(s('files'),ref.token)
    }
    return result
  })
  try {
    return await attempt()
  } catch(error) {
    if (!writingBlob || !blobError(error)) throw error
    onFallback?.(error)
  }
  // The first transaction rolled back. Copy outside of any transaction, one
  // bounded source slice per short transaction. Recheck all CAS/dedup logic.
  const staged = new Map<Source,Ref>()
  try {
    for (const entry of sources) {
      if (staged.has(entry)) throw new Error('invalid')
      const ref = {token:token(),size:entry.data.size,type:entry.data.type,chunkSize:CHUNK}
      staged.set(entry,ref)
      await stage(entry,ref)
    }
    return await attempt(staged)
  } catch(error) {
    await run(['files'],'readwrite',async s=>{
      const files = s('files')
      for (const ref of staged.values()) {
        // Delete only a stage we still own; never a published payload.
        if (await read(files.count(marker(ref.token)))) drop(files,ref.token)
      }
    }).catch(()=>{swept=0})
    throw error
  }
}

export async function deleteMedia(s:Stores,name:MediaStore,id:string) {
  const store = s(name)
  const row:Row|undefined = await read(store.get(id))
  if (row && 'chunks' in row) s('files').delete(parts(row.chunks.token))
  store.delete(id)
}

export async function clearMedia(s:Stores) {
  // Preserve staging owned by another tab (and this restore's own chunks).
  for (const name of ['files','covers'] as const) {
    const store = s(name)
    const rows:Row[] = await read(store.getAll(publicKeys()))
    for (const row of rows) if ('chunks' in row) s('files').delete(parts(row.chunks.token))
    store.delete(publicKeys())
  }
}

async function materialize(s:Stores,row:Row):Promise<Blob> {
  if ('data' in row && row.data instanceof Blob) return row.data
  if (!('chunks' in row)) throw unreadable()
  const {token,size,type,chunkSize} = row.chunks
  if (!Number.isSafeInteger(size) || size<=0 || size>2**31 ||
    !Number.isSafeInteger(chunkSize) || chunkSize<=0 || chunkSize>CHUNK) throw unreadable()
  // Convert each ArrayBuffer into an immutable Blob handle immediately. Avoid
  // one giant getAll() or a second contiguous full-file JS allocation.
  const handles:Blob[] = []
  for (let i=0;i*chunkSize<size;i++) {
    const part = await read(s('files').get(['part',token,i]))
    if (!(part?.data instanceof ArrayBuffer) || part.data.byteLength!==Math.min(chunkSize,size-i*chunkSize)) {
      throw unreadable()
    }
    handles.push(new Blob([part.data]))
  }
  return new Blob(handles,{type})
}

export async function fetchMedia(name:MediaStore,id:string,backend?:(kind:MediaBackend)=>void) {
  return run(name==='files'?['files']:['files','covers'],'readonly',async s=>{
    const row:Row|undefined = await read(s(name).get(id))
    if (!row) return
    backend?.('chunks' in row?'idb-chunks':'idb-blob')
    return materialize(s,row)
  })
}

export async function snapshotMedia(s:Stores,name:MediaStore):Promise<Media[]> {
  const result:Media[] = []
  const rows:Row[] = await read(s(name).getAll(publicKeys()))
  for (const row of rows) result.push({id:row.id,data:await materialize(s,row)})
  return result
}

export interface StorageCapabilities {
  indexedDB:boolean; blob:boolean; arrayBuffer:boolean; opfs:boolean; persisted:boolean|null
  backend:MediaBackend|'unavailable'; error?:string
}
async function probe(blob:boolean) {
  const original = new Uint8Array([85,82,0,255])
  const id = ['probe',token()]
  const payload = await run(['files'],'readwrite',async s=>{
    const files = s('files')
    files.add({id,data:blob?new Blob([original]):original.buffer})
    const result = await read(files.get(id))
    files.delete(id)
    return result?.data
  })
  if (blob ? !(payload instanceof Blob) : !(payload instanceof ArrayBuffer)) {
    throw new DOMException('storageUnavailable','DataCloneError')
  }
  const bytes = new Uint8Array(blob?await payload.arrayBuffer():payload)
  if (bytes.length!==original.length || !bytes.every((v,i)=>v===original[i])) {
    throw new DOMException('storageUnavailable','DataCloneError')
  }
}

/** Diagnostics only; no permissions requested. OPFS is never a requirement. */
export async function inspectStorage():Promise<StorageCapabilities> {
  const report:StorageCapabilities = {indexedDB:false,blob:false,arrayBuffer:false,opfs:false,persisted:null,backend:'unavailable'}
  const record = (error:unknown)=>{
    const name = nameOf(error)
    // Do not include provider-specific details, URIs or document names.
    report.error ??= ['QuotaExceededError','AbortError','DataCloneError','InvalidStateError','SecurityError',
      'NotSupportedError','NotReadableError','UnknownError'].includes(name)?name:'UnknownError'
  }
  try {
    await run(['books'],'readonly',s=>read(s('books').count()))
    report.indexedDB = true
    try {
      await probe(true)
      blobProbeError = undefined
      report.blob = true
    } catch(error) {
      blobProbeError = blobError(error) ? error : undefined
      record(error)
    }
    try { await probe(false); report.arrayBuffer = true } catch(error) { record(error) }
    if (report.blob) report.backend='idb-blob'
    else if (report.arrayBuffer && blobProbeError) report.backend='idb-chunks'
  } catch(error) { record(error) }
  try { report.persisted = await globalThis.navigator?.storage?.persisted?.() ?? null } catch { /* unknown */ }
  try { report.opfs = !!await globalThis.navigator?.storage?.getDirectory?.() } catch { /* unavailable */ }
  return report
}
