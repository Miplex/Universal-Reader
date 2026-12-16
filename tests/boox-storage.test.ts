import 'fake-indexeddb/auto'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

type Storage = typeof import('../src/storage')
let db:Storage
const KiB = 1024
const cover = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
// Synthetic payload: these tests exercise bytes and transactions, not PDF.js.
const file = (name='book.pdf',size=100,fill=71)=>new File(['%PDF-',new Uint8Array(size-5).fill(fill)],name,{type:'application/pdf'})
const candidate = (source=file())=>({file:source,format:'pdf' as const,keepBoth:false})
const fault = (name:string)=>new DOMException('provider://private-book.pdf',name)
const written = (fn:(this:IDBObjectStore,row:any)=>void)=>{
  const original=IDBObjectStore.prototype.add
  return vi.spyOn(IDBObjectStore.prototype,'add').mockImplementation(function(this:IDBObjectStore,row,key?) {
    fn.call(this,row)
    return original.call(this,row,key)
  })
}
const noBlob = (extra?:(row:any)=>void)=>written(row=>{
  if (row.data instanceof Blob) throw fault('DataCloneError')
  extra?.(row)
})
const raw = async ()=>{
  const {read,run}=await import('../src/storage/database')
  return run(['files'],'readonly',s=>read(s('files').getAll()))
}
const bytes = async (value:Blob|undefined)=>Buffer.from(await value!.arrayBuffer())

beforeEach(async()=>{
  vi.resetModules()
  vi.stubGlobal('indexedDB',new IDBFactory())
  const pref = new Map<string,string>()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>pref.get(k)??null,setItem:(k:string,v:string)=>pref.set(k,v)})
  db=await import('../src/storage')
})
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals()})

describe('IndexedDB capability and transaction behavior',()=>{
  it('probes real round trips and leaves no sentinel; OPFS and persistence are optional',async()=>{
    vi.stubGlobal('navigator',{storage:{
      persisted:async()=>false, getDirectory:async()=>{throw fault('SecurityError')},
      persist:vi.fn(()=>{throw Error('must not request a grant')})
    }})
    expect(await db.inspectStorage()).toEqual({indexedDB:true,blob:true,arrayBuffer:true,opfs:false,persisted:false,backend:'idb-blob'})
    expect(navigator.storage.persist).not.toHaveBeenCalled()
    vi.stubGlobal('navigator',{storage:{persisted:async()=>true,getDirectory:async()=>({kind:'directory'})}})
    expect(await db.inspectStorage()).toMatchObject({persisted:true,opfs:true,backend:'idb-blob'})
    expect(await raw()).toEqual([])
    const [receipt]=await db.registerImports([candidate()])
    expect(receipt.backend).toBe('idb-blob')
    expect((await raw())[0].data).toBeInstanceOf(Blob)
    vi.resetModules()
    const reopened=await import('../src/storage')
    expect((await reopened.getFile(receipt.book.id))?.size).toBe(100)
  })
  it('does not fabricate a volatile library when IDB is disabled and recovers after re-enabling',async()=>{
    vi.stubGlobal('indexedDB',undefined)
    expect(await db.inspectStorage()).toMatchObject({indexedDB:false,backend:'unavailable',error:'NotSupportedError'})
    await expect(db.registerImports([candidate()])).rejects.toMatchObject({name:'NotSupportedError'})
    vi.stubGlobal('indexedDB',new IDBFactory())
    const [receipt]=await db.registerImports([candidate()])
    expect(receipt.backend).toBe('idb-blob')
    expect(await db.listBooks()).toHaveLength(1)
  })
  it('reopens a stale closed connection without replaying an existing transaction',async()=>{
    const original = IDBDatabase.prototype.transaction
    const tx = vi.spyOn(IDBDatabase.prototype,'transaction').mockImplementationOnce(function(this:IDBDatabase) {
      this.close()
      throw fault('InvalidStateError')
    }).mockImplementation(original)
    const [first]=await db.registerImports([candidate()])
    expect(tx).toHaveBeenCalledTimes(2)
    expect(await db.listBooks()).toEqual([first.book])
  })
  it.each(['QuotaExceededError','InvalidStateError','AbortError','UnknownError','SecurityError'])(
    'propagates %s without a second copy, leaves nothing, permits retry',async name=>{
      let attempts=0
      const intercept=written(function(row) {
        if (this.name==='files') {attempts++;if (row.data instanceof Blob) throw fault(name)}
      })
      await expect(db.registerImports([candidate()])).rejects.toMatchObject({name})
      expect(attempts).toBe(1)
      expect(await raw()).toEqual([])
      expect(await db.listBooks()).toEqual([])
      intercept.mockRestore()
      expect((await db.registerImports([candidate()]))[0].backend).toBe('idb-blob')
    })
  it('does not report success after the final request succeeds but the transaction aborts', async()=>{
    const original = IDBObjectStore.prototype.get
    vi.spyOn(IDBObjectStore.prototype,'get').mockImplementation(function(this:IDBObjectStore,id) {
      const req = original.call(this,id)
      if (this.name==='files') req.addEventListener('success',()=>this.transaction.abort())
      return req
    })
    await expect(db.registerImports([candidate()])).rejects.toMatchObject({name:'AbortError'})
    expect(await raw()).toEqual([])
    expect(await db.listBooks()).toEqual([])
  })
  it('does not expose exception messages or private names when both storage probes fail',async()=>{
    written(function(){if (this.name==='files') throw fault('QuotaExceededError')})
    const report = await db.inspectStorage()
    expect(report).toMatchObject({indexedDB:true,blob:false,arrayBuffer:false,backend:'unavailable',error:'QuotaExceededError'})
    expect(JSON.stringify(report)).not.toContain('private')
    expect(await raw()).toHaveLength(0)
  })
})

describe('bounded compatibility fallback preserving the v1 library',()=>{
  it('uses 512 KiB slices on DataCloneError and reads an exact multi-part file after reconnect',async()=>{
    const source=file('multi.pdf',1024*KiB+37)
    const expected=await bytes(source)
    const spy=vi.spyOn(source,'arrayBuffer')
    noBlob()
    const [receipt]=await db.registerImports([candidate(source)])
    expect(receipt.backend).toBe('idb-chunks')
    expect(spy).not.toHaveBeenCalled()
    const rows=await raw()
    expect(rows.filter(row=>row.id[0]==='part').map(row=>row.data.byteLength)).toEqual([512*KiB,512*KiB,37])
    expect(rows.some(row=>row.id[0]==='stage')).toBe(false)
    const {book}=receipt
    vi.resetModules()
    const reopened=await import('../src/storage')
    const restored=await reopened.getFile(book.id)
    expect(restored?.type).toBe('application/pdf')
    expect((await bytes(restored)).equals(expected)).toBe(true)
    expect((await reopened.snapshot()).files.map(f=>f.id)).toEqual([book.id])
    expect((await reopened.inspectStorage())).toMatchObject({blob:false,arrayBuffer:true,backend:'idb-chunks',error:'DataCloneError'})
    await reopened.cancelImport(book)
    expect(await raw()).toEqual([])
    expect(await reopened.listBooks()).toEqual([])
  })
  it('rolls back a silently malformed Blob clone, never publishes an unreadable handle',async()=>{
    const original=IDBObjectStore.prototype.add
    vi.spyOn(IDBObjectStore.prototype,'add').mockImplementation(function(this:IDBObjectStore,row,key?) {
      return original.call(this,row.data instanceof Blob?{...row,data:{}}:row,key)
    })
    const [r]=await db.registerImports([candidate()])
    expect(r.backend).toBe('idb-chunks')
    expect((await db.getFile(r.book.id))?.size).toBe(100)
    expect(await db.listBooks()).toHaveLength(1)
    vi.restoreAllMocks()
    // Detect a WebView that silently truncates its byte-store fallback too.
    vi.spyOn(IDBObjectStore.prototype,'add').mockImplementation(function(this:IDBObjectStore,row,key?) {
      if (row.data instanceof Blob) throw fault('DataCloneError')
      const altered=row.data instanceof ArrayBuffer ? {...row,data:row.data.slice(0,-1)} : row
      return original.call(this,altered,key)
    })
    await expect(db.registerImports([candidate(file('other.pdf'))])).rejects.toMatchObject({name:'DataCloneError'})
    expect(await db.listBooks()).toHaveLength(1)
    expect(await raw()).toHaveLength(2)
  })
  it('reserializes on provider-specific Blob I/O failure but not arbitrary unknown errors',async()=>{
    written(row=>{if (row.data instanceof Blob) throw new DOMException('Unable to serialize Blob','UnknownError')})
    expect((await db.registerImports([candidate()]))[0].backend).toBe('idb-chunks')
    expect(await db.listBooks()).toHaveLength(1)
    const interrupted=file('provider.pdf',650*KiB)
    const slice=interrupted.slice.bind(interrupted)
    vi.spyOn(interrupted,'slice').mockImplementation((start,end,type)=>{
      const part=slice(start,end,type)
      if (start) vi.spyOn(part,'arrayBuffer').mockRejectedValue(fault('NotReadableError'))
      return part
    })
    await expect(db.registerImports([candidate(interrupted)])).rejects.toMatchObject({name:'NotReadableError'})
    expect(await db.listBooks()).toHaveLength(1)
    expect(await raw()).toHaveLength(2)
  })
  it('deduplicates concurrent fallback registrations and discards unused chunks',async()=>{
    noBlob()
    const receipts=(await Promise.all([db.registerImports([candidate()]),db.registerImports([candidate()])])).flat()
    expect(receipts.filter(r=>r.duplicate)).toHaveLength(1)
    expect(receipts.every(r=>r.backend==='idb-chunks')).toBe(true)
    expect(await db.listBooks()).toHaveLength(1)
    expect(await raw()).toHaveLength(2)
    await db.removeBook(receipts[0].book.id)
    expect(await raw()).toEqual([])
  })
  it('rolls back prior parts on a quota failure, preserving the old document and progress',async()=>{
    const old=await db.addBook(file(),{format:'pdf',meta:{title:'Original'}})
    await db.updateBook(old.id,{percent:57,favorite:true})
    noBlob(row=>{if (row.id[0]==='part' && row.id[2]===1) throw fault('QuotaExceededError')})
    await expect(db.finalizeImport(old,{format:'pdf',meta:{}},file('revision.pdf',600*KiB))).rejects.toMatchObject({name:'QuotaExceededError'})
    expect(await raw()).toHaveLength(1)
    expect((await db.getFile(old.id))?.size).toBe(100)
    expect(await db.getBook(old.id)).toMatchObject({favorite:true,percent:57,meta:{title:'Original'}})
  })
  it('aborts between copy transactions, cleans all staging, and publishes no phantom book',async()=>{
    const c=new AbortController()
    noBlob(row=>{if (row.id[0]==='part') c.abort()})
    await expect(db.registerImports([{...candidate(file('big.pdf',700*KiB)),signal:c.signal}])).rejects.toMatchObject({name:'AbortError'})
    expect(await raw()).toEqual([])
    expect(await db.listBooks()).toEqual([])
  })
  it('rolls back all staged bytes if the final manifest write fails',async()=>{
    noBlob(row=>{if (row.chunks) throw fault('QuotaExceededError')})
    await expect(db.registerImports([candidate()])).rejects.toMatchObject({name:'QuotaExceededError'})
    expect(await raw()).toEqual([])
    expect(await db.listBooks()).toEqual([])
  })
  it('uses a revision guard for deferred covers and removes old chunk generations atomically',async()=>{
    noBlob()
    const [{book}]=await db.registerImports([candidate()])
    expect(await db.saveBookCover(book.id,book.fileRevision,'data:text/plain,bad')).toBe(false)
    expect(await db.saveBookCover(book.id,book.fileRevision,cover)).toBe(true)
    expect(await db.saveBookCover(book.id,book.fileRevision,cover)).toBe(false)
    const ready=await db.finalizeImport(book,{format:'pdf',meta:{pageCount:3}})
    expect(ready?.hasCover).toBe(true)
    expect((await db.getCover(book.id))?.size).toBe(68)
    const replaced=await db.finalizeImport(ready!,{format:'pdf',meta:{}},file('revision.pdf',151))
    expect(replaced?.fileRevision).not.toBe(book.fileRevision)
    expect(await db.saveBookCover(book.id,book.fileRevision,cover)).toBe(false)
    expect(await db.getCover(book.id)).toBeUndefined()
    expect((await db.getFile(book.id))?.size).toBe(151)
    expect(await raw()).toHaveLength(2)
    await db.removeBook(book.id)
    expect(await raw()).toHaveLength(0)
    expect(await db.saveBookCover(book.id,replaced?.fileRevision,cover)).toBe(false)
  })
  it('keeps legacy and chunked media in .uread and restores on a Blob-incompatible WebView',async()=>{
    const {exportBackup,restoreBackup}=await import('../src/storage/backup')
    const legacy=await db.addBook(file('old.pdf'),{format:'pdf',meta:{cover}})
    await db.updateBook(legacy.id,{percent:32,favorite:true})
    await db.markOpened(legacy.id)
    await db.saveAnnotation({id:'note',kind:'note',bookId:legacy.id,note:'kept',locator:{section:0,ratio:.3},created:5})
    const unsupported=noBlob()
    const other=await db.addBook(file('new.pdf',513*KiB,15),{format:'pdf',meta:{cover}})
    const backup=await exportBackup()
    await db.removeBook(legacy.id)
    await db.removeBook(other.id)
    expect(await raw()).toEqual([])
    expect(await restoreBackup(backup)).toBe(true)
    expect((await db.snapshot()).files).toHaveLength(2)
    expect((await db.getBook(legacy.id))).toMatchObject({percent:32,favorite:true})
    expect((await db.listVisits())).toHaveLength(1)
    expect((await db.listAnnotations())[0].note).toBe('kept')
    expect((await db.getCover(other.id))?.size).toBe(68)
    expect((await bytes(await db.getFile(other.id))).equals(await bytes(file('new.pdf',513*KiB,15)))).toBe(true)
    unsupported.mockRestore()
    const corrupted=await db.snapshot()
    corrupted.visits.push(corrupted.visits[0])
    await expect(db.replaceLibrary(corrupted)).rejects.toThrow()
    expect(await db.listBooks()).toHaveLength(2)
    expect((await db.getFile(other.id))?.size).toBe(513*KiB)
    await db.removeBook(legacy.id)
    await db.removeBook(other.id)
    expect(await raw()).toEqual([])
  })
  it('rejects a missing part instead of returning a truncated PDF or exporting it',async()=>{
    noBlob()
    const [{book}]=await db.registerImports([candidate(file('damaged.pdf',650*KiB))])
    const {run}=await import('../src/storage/database')
    const row=(await raw()).find(item=>item.id[0]==='part')
    await run(['files'],'readwrite',s=>{s('files').delete(row.id)})
    await expect(db.getFile(book.id)).rejects.toMatchObject({name:'NotReadableError'})
    await expect(db.snapshot()).rejects.toMatchObject({name:'NotReadableError'})
  })
  it('sweeps only expired private stages, protecting in-flight stages and published documents',async()=>{
    const {run}=await import('../src/storage/database')
    await run(['files'],'readwrite',s=>{
      for (const [id,at] of [['old',0],['active',Date.now()]] as const) {
        s('files').add({id:['stage',id],at})
        s('files').add({id:['part',id,0],data:new ArrayBuffer(8)})
      }
    })
    noBlob()
    const [{book}]=await db.registerImports([candidate()])
    expect((await db.snapshot()).files.map(row=>row.id)).toEqual([book.id])
    expect(await db.listBooks()).toEqual([book])
    const records=await raw()
    expect(records.some(row=>row.id[1]==='old')).toBe(false)
    expect(records.filter(row=>row.id[1]==='active')).toHaveLength(2)
    expect((await db.getFile(book.id))?.size).toBe(100)
  })
})
