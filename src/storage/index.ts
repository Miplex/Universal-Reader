import {mergeBookTypography,type BookTypography,type TypographyPatch} from '../appearance/model'
import {read, run, schema, type Store} from './database'
import {traceImport} from '../platform/importDiagnostics'
import {
  mediaTransaction, fetchMedia, clearMedia, deleteMedia, snapshotMedia, sweepOnce,
  type MediaBackend
} from './media'
export {schema, databaseName} from './database'
export {inspectStorage} from './media'
import { dimensions } from '../formats/images'
import type { Format, Locator, Meta } from '../core/model'

export const importErrors = ['invalid','unsupported','tooLarge','protected','quota','failed','cancelled',
  'accessDenied','unreadable','storageUnavailable','interrupted','pdfFailed'] as const
export type ImportError = typeof importErrors[number]

export interface Book {
  id: string
  name: string
  size: number
  format: Format
  meta: Meta
  added: number
  updated: number
  lastOpened?: number
  favorite: boolean
  collection?: string
  typography?: BookTypography
  progress?: Locator
  percent?: number
  hasCover?: boolean
  // Optional fields keep the v1 stores and pre-1.1 records readable.
  fileRevision?: string
  importStatus?: 'processing'|'failed'
  importError?: ImportError
}
export interface Collection { id: string; name: string }
export interface Annotation {
  id: string
  bookId: string
  locator: Locator
  kind: 'bookmark' | 'highlight' | 'note'
  quote?: string
  note?: string
  created: number
}
export type Visit = { id:string; bookId:string; created:number }
export type Media = { id:string; data:Blob }
export type Snapshot = {
  books: Book[]
  files: Media[]
  covers: Media[]
  collections: Collection[]
  annotations: Annotation[]
  visits: Visit[]
}
export const formats: Format[] = ['pdf','djvu','epub','txt','fb2','fb2zip','html','md','rtf','docx','mobi']
export const displayFormat = (value: Format) => value === 'fb2zip' ? 'FB2.ZIP' : value.toUpperCase()
export const titleOf = (b:Book) => b.meta.title?.trim() || b.name
const get = <T>(name:Store,id:string): Promise<T|undefined> => run([name],'readonly',s => read(s(name).get(id)))
const all = <T>(name:Store,bookId?:string):Promise<T[]> => run([name],'readonly',s =>
  read(bookId === undefined ? s(name).getAll() : s(name).index('bookId').getAll(bookId)))

export const listBooks = () => {
  sweepOnce()
  return all<Book>('books')
}
export const listCollections = () => all<Collection>('collections')
export const listAnnotations = (bookId?:string) => all<Annotation>('annotations',bookId)
export const listVisits = () => all<Visit>('visits')
export const getBook = (id:string) => get<Book>('books',id)
export const getFile = (id:string,operationId?:string) => fetchMedia('files',id,backend=>{
  if (operationId) traceImport(operationId,'reading',{backend})
})
export const getCover = (id:string) => fetchMedia('covers',id)

export const maxCoverSize = 5 * 1024 * 1024
export const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
export function readCover(url?: string) {
  if (!url || url.length > Math.ceil(maxCoverSize / 3) * 4 + 32) return
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,/.exec(url)
  if (!match) return
  try {
    const bytes = Uint8Array.from(atob(url.slice(match[0].length)), ch => ch.charCodeAt(0))
    const info = dimensions(bytes)
    if (info && 'image/'+info[0]===match[1]) return new Blob([bytes],{type:match[1]})
  } catch { /* bad cover should not prevent importing the document */ }
}

function boundedMeta(details: Meta) {
  const bounded:Meta = {}
  if (Number.isSafeInteger(details.pageCount) && details.pageCount! > 0) bounded.pageCount = details.pageCount
  for (const key of ['title','author','publisher','language','description','date'] as const) {
    const value = details[key]?.trim()
    if (value) bounded[key] = value.slice(0, key === 'description' ? 16384 : 1024)
  }
  return bounded
}

export async function addBook(file:File,{format,meta}:{format:Format; meta:Meta}) {
  if (!file.size || !formats.includes(format)) throw new Error('invalid')
  const id = newRecordId()
  const data = readCover(meta.cover)
  const now = Date.now()
  const book:Book = {
    id, name:file.name.slice(0,1024) || id, size:file.size, format,
    meta:boundedMeta(meta), added:now, updated:now, favorite:false, hasCover:!!data
  }
  const bytes = {data:file}
  const cover = data ? {data} : undefined
  await mediaTransaction(['books','files','covers'],cover?[bytes,cover]:[bytes],async(s,add)=>{
    s('books').add(book)
    await add('files',id,bytes)
    if (cover) await add('covers',id,cover)
  })
  return book
}

export async function updateBook(id:string, patch:Partial<Book>) {
  return run(['books','collections'],'readwrite',async s => {
    const store = s('books')
    const old:Book|undefined = await read(store.get(id))
    if (!old) return // a late reader save must not resurrect a deleted book
    if (patch.collection && !(await read(s('collections').get(patch.collection)))) throw new Error('invalid')
    // A stale tab may only change a named subset of fields; never replace identity or original file data.
    const next:Book = {...old,updated:patch.updated ?? Date.now()}
    if (patch.meta) next.meta = {...old.meta,...patch.meta}
    if ('collection' in patch) next.collection = patch.collection
    if ('favorite' in patch) next.favorite = !!patch.favorite
    if (patch.progress) next.progress = patch.progress
    if (typeof patch.percent === 'number' && Number.isFinite(patch.percent)) next.percent = Math.min(100,Math.max(0,patch.percent))
    store.put(next)
  })
}

/** Merge a single edit transactionally so reading progress and edits in other tabs survive. */
export function updateBookTypography(id:string,patch:TypographyPatch|null) {
  return run(['books'],'readwrite',async s=>{
    const store=s('books')
    const book=await read<Book|undefined>(store.get(id))
    if(!book)return
    const typography=mergeBookTypography(book.typography,patch)
    if(Object.keys(typography).length)book.typography=typography
    else delete book.typography
    store.put(book)
  })
}

export async function markOpened(id:string) {
  return run(['books','visits'],'readwrite',async s => {
    const book:Book|undefined = await read(s('books').get(id))
    if (!book) return
    const created = Date.now()
    s('books').put({...book,updated:created,lastOpened:created})
    s('visits').add({id:newRecordId(),bookId:id,created})
  })
}

export async function saveAnnotation(record:Annotation) {
  return run(['books','annotations'],'readwrite',async s => {
    if (!(await read(s('books').get(record.bookId)))) throw new Error('invalid')
    s('annotations').put(record)
  })
}
export async function deleteAnnotation(id:string) {
  return run(['annotations'],'readwrite',s => { s('annotations').delete(id) })
}

// OCR is derived data in a separate cache. A failed cache eviction must not
// turn a committed removal or restore into a reported failed operation.
async function clearDerivedData(id?:string) {
  if (typeof window === 'undefined') return
  try { await (await import('../djvu/cache')).clearDjvuOcr(id) } catch { /* cache unavailable */ }
}

export async function removeBook(id:string) {
  await run(['books','files','covers','annotations','visits'],'readwrite',async s => {
    s('books').delete(id)
    await deleteMedia(s,'files',id)
    await deleteMedia(s,'covers',id)
    for (const name of ['annotations','visits'] as const) {
      for (const key of await read(s(name).index('bookId').getAllKeys(id))) s(name).delete(key)
    }
  })
  await clearDerivedData(id)
}
export async function saveCollection(name:string, id:string=newRecordId()) {
  name = name.trim()
  if (!name || name.length > 120) throw new Error('invalid')
  return run(['collections'],'readwrite',async s => {
    const store = s('collections')
    const current:Collection[] = await read(store.getAll())
    if (current.some(c=> c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new Error('duplicate')
    store.put({id,name})
    return id
  })
}

export async function removeCollection(id:string) {
  return run(['collections','books'],'readwrite',async s => {
    s('collections').delete(id)
    const books = s('books')
    for (const book of await read(books.index('collection').getAll(id))) {
      delete book.collection
      books.put(book)
    }
  })
}

export async function snapshot():Promise<Snapshot> {
  // Reconstruct chunked payloads; never publish private staging records.
  return run([...schema],'readonly',async s => {
    const pairs = await Promise.all(schema.map(async key => [
      key,key==='files'||key==='covers' ? await snapshotMedia(s,key) : await read(s(key).getAll())
    ] as const))
    return Object.fromEntries(pairs) as Snapshot
  })
}
export async function replaceLibrary(snapshot: Snapshot) {
  await mediaTransaction([...schema],[...snapshot.files,...snapshot.covers],async(s,add)=>{
    await clearMedia(s)
    for (const key of schema) {
      if (key==='files'||key==='covers') {
        for (const row of snapshot[key]) await add(key,row.id,row)
      } else {
        const store = s(key)
        store.clear()
        for (const row of snapshot[key]) store.add(row)
      }
    }
  })
  await clearDerivedData()
}

export function newRecordId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')
}

type Candidate = {
  file:File; format:Format; keepBoth:boolean; collection?:string
  signal?:AbortSignal; operationId?:string
}
export type Registration = {book:Book; duplicate:boolean; backend:MediaBackend}
const possibleDuplicate = (name:string,size:number)=>size + ':' + name.normalize('NFC').trim().toLowerCase()

/** Serialized IndexedDB writes make duplicate checks atomic across two tabs
 * and within one selection. Read summaries once per batch, never file bytes. */
export async function registerImports(items:Candidate[]):Promise<Registration[]> {
  const sources = items.map(item=>({data:item.file,signal:item.signal}))
  for (const {operationId} of items) {
    if (operationId) traceImport(operationId,'storage',{backend:'indexedDB'})
  }
  return mediaTransaction(['books','files','collections'],sources,async(s,add)=>{
    const books = s('books')
    const current: Book[] = await read(books.getAll())
    const byFile = new Map<string,Book>()
    for (const book of current) {
      const key = possibleDuplicate(book.name,book.size)
      const other = byFile.get(key)
      if (!other || other.added<book.added) byFile.set(key,book)
    }
    const results: Registration[] = []
    for (const [index,{file,format,keepBoth,collection}] of items.entries()) {
      const name = file.name.slice(0,1024)
      if (!name.trim() || !file.size || !formats.includes(format)) throw new Error('invalid')
      const key = possibleDuplicate(name,file.size)
      const existing = byFile.get(key)
      if (existing && !keepBoth) {
        const stored = await read(s('files').get(existing.id))
        if (!stored) throw new DOMException('unreadable','NotReadableError')
        results.push({book:existing,duplicate:true,backend:stored.chunks?'idb-chunks':'idb-blob'})
        continue
      }
      const now = Date.now()
      const book:Book = {
        id:newRecordId(), name, size:file.size, format, meta:{}, added:now,
        updated:now, favorite:false, fileRevision:newRecordId(), importStatus:'processing'
      }
      if (collection && await read(s('collections').get(collection))) book.collection = collection
      books.add(book)
      const backend = await add('files',book.id,sources[index])
      byFile.set(key,book)
      results.push({book,duplicate:false,backend})
    }
    return results
  },error=>{
    for (const {operationId} of items) {
      if (operationId) traceImport(operationId,'storage',{backend:'idb-chunks',error})
    }
  })
}

// Compare file generations, not updated timestamps: a favorite, title change,
// bookmark or newer reader position must survive background completion.
function sameFile(current:Book|undefined,expected:Book):current is Book {
  return !!current && current.fileRevision===expected.fileRevision &&
    current.added===expected.added && current.name===expected.name && current.size===expected.size
}

export async function setImportError(expected:Book,error?:ImportError):Promise<Book|undefined> {
  return run(['books'],'readwrite',async s=>{
    const store = s('books')
    const current:Book|undefined = await read(store.get(expected.id))
    if (!sameFile(current,expected) || current.importStatus!==(error?'processing':'failed')) return
    current.importStatus = error?'failed':'processing'
    if (error) current.importError = error
    else delete current.importError
    store.put(current)
    return current
  })
}

/** When replacing, validation has already completed on the incoming File.
 * File, summary and thumbnail are swapped together; every prior byte survives
 * a parse error, cancelled operation, stale match or aborted transaction. */
export async function finalizeImport(expected:Book, result:{format:Format;meta:Meta}, replace?:File) {
  const data = readCover(result.meta.cover)
  const file = replace ? {data:replace} : undefined
  const cover = data ? {data} : undefined
  const sources = [...(file?[file]:[]),...(cover?[cover]:[])]
  const finished = await mediaTransaction(['books','files','covers'],sources,async(s,add)=>{
    const store = s('books'), id = expected.id
    const current:Book|undefined = await read(store.get(id))
    if (!sameFile(current,expected) || (!replace && current.importStatus!=='processing')) return
    const meta = boundedMeta(result.meta)
    if (current.meta.title) meta.title = current.meta.title
    const next:Book = {...current, meta, format:result.format, updated:Date.now(), hasCover:!!data||(!replace&&!!current.hasCover)}
    delete next.importError
    delete next.importStatus
    if (file && replace) {
      next.name = replace.name.slice(0,1024)
      next.size = replace.size
      next.fileRevision = newRecordId()
      await deleteMedia(s,'files',id)
      await add('files',id,file)
    }
    if (cover || replace) await deleteMedia(s,'covers',id)
    if (cover) await add('covers',id,cover)
    store.put(next)
    return next
  })
  if (finished && replace && expected.format==='djvu') await clearDerivedData(expected.id)
  return finished
}

/** Deferred thumbnail may arrive after a replace, deletion or metadata refresh.
 * Never associate it with another revision or update reading timestamps. */
export async function saveBookCover(id:string,expectedRevision:string|undefined,uri:string):Promise<boolean> {
  const data = readCover(uri)
  if (!data) return false
  const cover = {data}
  return mediaTransaction(['books','files','covers'],[cover],async(s,add)=>{
    const current:Book|undefined = await read(s('books').get(id))
    if (!current || current.format!=='pdf' || current.fileRevision!==expectedRevision || current.hasCover) return false
    await add('covers',id,cover)
    s('books').put({...current,hasCover:true})
    return true
  })
}

/** Remove only a provisional document nobody has used. If already opened or
 * edited, retain the bytes, annotations and user choices for manual retry. */
export async function cancelImport(expected:Book) {
  return run(['books','files','covers','visits','annotations'],'readwrite',async s=>{
    const id = expected.id
    const book:Book|undefined = await read(s('books').get(id))
    if (!sameFile(book,expected) || book.importStatus!=='processing') return
    const inUse = book.lastOpened || book.progress || book.favorite || book.meta.title ||
      book.collection!==expected.collection || await read(s('visits').index('bookId').count(id)) ||
      await read(s('annotations').index('bookId').count(id))
    if (inUse) {
      book.importStatus = 'failed'
      book.importError = 'cancelled'
      s('books').put(book)
      return book
    }
    s('books').delete(id)
    await deleteMedia(s,'files',id)
    await deleteMedia(s,'covers',id)
  })
}
