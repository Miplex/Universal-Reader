export const schema = ['books','files','covers','collections','annotations','visits'] as const
export type Store = typeof schema[number]
export const databaseName = 'universal-reader-library-v1'

let connection: Promise<IDBDatabase> | undefined
function open(): Promise<IDBDatabase> {
  if (connection) return connection
  const result = new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) throw new DOMException('storageUnavailable','NotSupportedError')
    let blocked = false
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      schema.forEach(name => {
        const store = db.createObjectStore(name, { keyPath:'id' })
        if (name === 'visits' || name === 'annotations') store.createIndex('bookId','bookId')
        if (name === 'books') store.createIndex('collection','collection')
      })
    }
    request.onblocked = () => {
      blocked = true
      reject(new DOMException('storageUnavailable','InvalidStateError'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      if (blocked) { db.close(); return }
      const forget = () => { if (connection === result) connection = undefined }
      db.onversionchange = () => { db.close(); forget() }
      db.onclose = forget
      resolve(db)
    }
  })
  connection = result
  result.catch(() => { if (connection === result) connection = undefined })
  return result
}

export function read<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve,reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

// Only await IndexedDB requests inside "task". Completion means a committed
// transaction, not merely the success of any individual write request.
export async function run<T>(
  stores: Store[], mode: IDBTransactionMode,
  task: (get: (s:Store)=>IDBObjectStore)=>T|Promise<T>
): Promise<T> {
  const db = await open()
  let tx:IDBTransaction
  try {
    tx = db.transaction(stores, mode)
  } catch (error) {
    // A WebView can close a cached connection while suspended. Retry only
    // transaction creation: never replay writes after an uncertain commit.
    if ((error as DOMException)?.name !== 'InvalidStateError') throw error
    db.close()
    connection = undefined
    tx = (await open()).transaction(stores, mode)
  }
  const committed = new Promise<void>((resolve,reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new DOMException('interrupted','AbortError'))
  })
  // The abort event may arrive before the awaited request rejects.
  void committed.catch(()=>{})
  try {
    const result = await task(name => tx.objectStore(name))
    await committed
    return result
  } catch (e) {
    try { tx.abort() } catch { /* already rolled back */ }
    await committed.catch(()=>{})
    throw e
  }
}
