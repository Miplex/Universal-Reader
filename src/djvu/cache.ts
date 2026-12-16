import type {Layer} from './layout'

export type OcrLanguage = 'eng'|'rus'|'tur'|'ara'
export type CachedPage = {
  bookId:string; index:number; fingerprint:string; language:OcrLanguage; layer:Layer
}

// Derived data only. Never place raster bytes, HTML or recognition output
// in the application's HTTP cache, localStorage, telemetry or book backup.
export const maxCachedPages = 256
const database = 'universal-reader-djvu-ocr-v1'
async function operate<T>(write:boolean, job:(store:IDBObjectStore)=>IDBRequest<T>|void,
                          signal?:AbortSignal):Promise<T|undefined> {
  if(!globalThis.indexedDB) return
  signal?.throwIfAborted()
  const db = await new Promise<IDBDatabase>((resolve,reject)=>{
    const request = indexedDB.open(database,1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('pages',{keyPath:['bookId','index']})
      store.createIndex('byBook','bookId')
      store.createIndex('stored','stored')
    }
    request.onerror = ()=>reject(request.error)
    request.onsuccess = ()=>resolve(request.result)
  })
  try {
    signal?.throwIfAborted()
    return await new Promise<T|undefined>((resolve,reject)=>{
      const transaction = db.transaction('pages',write ? 'readwrite' : 'readonly')
      const cancel = ()=>{try{transaction.abort()}catch{/* already complete */}}
      const cleanup = ()=>signal?.removeEventListener('abort',cancel)
      signal?.addEventListener('abort',cancel,{once:true})
      transaction.onabort = ()=>{cleanup();reject(transaction.error ?? Error('DJVU_CACHE'))}
      const request = job(transaction.objectStore('pages'))
      transaction.oncomplete = ()=>{cleanup();resolve(request?.result)}
    })
  } finally { db.close() }
}

export async function cachedPageNumbers(bookId:string) {
  const keys = await operate(false,store=>store.index('byBook').getAllKeys(IDBKeyRange.only(bookId),maxCachedPages))
  const pages = new Set<number>()
  for(const key of keys ?? []) if(Array.isArray(key) && typeof key[1]==='number') pages.add(key[1])
  return pages
}

export function readOcr(bookId:string, index:number) {
  return operate<CachedPage>(false, store=>store.get([bookId,index]))
}

export function writeOcr(page:CachedPage, signal?:AbortSignal) {
  // An extremely dense scan keeps its text but not a huge geometry object.
  // Bound the number of stored results across the entire local library.
  const layer = page.layer.zones.length > 2500 ? {...page.layer,zones:[]} : page.layer
  return operate(true,store=>{
    store.put({...page,layer,stored:Date.now()})
    const count = store.count()
    count.onsuccess = ()=>{
      let excess = count.result - maxCachedPages
      if(excess <= 0) return
      const oldest = store.index('stored').openKeyCursor()
      oldest.onsuccess = ()=>{
        const cursor = oldest.result
        if(!cursor || excess <= 0) return
        store.delete(cursor.primaryKey)
        if(--excess > 0) cursor.continue()
      }
    }
  },signal)
}

/** Called after a committed removal or replacement. A complete backup
 * restore also purges all OCR, not just keys present in the new backup. */
export async function clearDjvuOcr(bookId?:string) {
  await operate(true,store=>{
    if(bookId===undefined) {store.clear(); return}
    const cursor = store.index('byBook').openKeyCursor(IDBKeyRange.only(bookId))
    cursor.onsuccess = ()=>{
      const key = cursor.result
      if(!key) return
      store.delete(key.primaryKey)
      key.continue()
    }
  })
}
