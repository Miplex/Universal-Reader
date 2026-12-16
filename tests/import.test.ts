import 'fake-indexeddb/auto'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {
  addBook,cancelImport,finalizeImport,getBook,getCover,getFile,listAnnotations,listBooks,
  listVisits,markOpened,registerImports,removeBook,replaceLibrary,saveAnnotation,saveCollection,
  snapshot,updateBook
} from '../src/storage'
import {ImportQueue,processingSlots,terminal,type Stage} from '../src/storage/ImportQueue'
import {exportBackup,stageBackup} from '../src/storage/backup'
import {probableFormat} from '../src/core/load'
import {shelfIndex} from '../src/storage/searchIndex'
import {MiB} from '../src/formats/limits'

const empty = {books:[],files:[],covers:[],collections:[],annotations:[],visits:[]}
const textFile = (name='chapter.txt',content='First line.\n')=>new File([content],name,{type:'text/plain'})
const result = {format:'txt' as const, meta:{title:'A journey',author:'Reader Lab'}}
const cover='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const loc={section:0,ratio:.37,anchor:'A'}
const text = async (id:string)=>(await getFile(id))?.text()
const candidate = (file=textFile())=>({file,format:'txt' as const,keepBoth:false})
const wait = async(check:()=>boolean)=>vi.waitFor(()=>expect(check()).toBe(true),{timeout:3000,interval:5})
const states = (queue:ImportQueue)=>queue.getSnapshot().map(j=>j.stage)
const until = (queue:ImportQueue,stage:Stage)=>wait(()=>states(queue).includes(stage))
const done = (queue:ImportQueue)=>wait(()=>!queue.busy())
const gate=()=>{
  let release!:()=>void
  const promise=new Promise<void>(r=>{release=r})
  return {release,promise}
}

beforeEach(async()=>{
  const pref=new Map<string,string>()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>pref.get(k)??null,setItem:(k:string,v:string)=>pref.set(k,v)})
  await replaceLibrary(empty)
})

describe('staged local imports',()=>{
  it('commits a usable blob and provisional card before metadata, independently of reader edits',async()=>{
    const hold=gate()
    const queue=new ImportQueue({inspect:async()=>{await hold.promise;return result}})
    const stages=new Set<Stage>()
    const unsubscribe=queue.subscribe(()=>states(queue).forEach(s=>stages.add(s)))
    const shelf=await saveCollection('Personal')
    queue.add([textFile()],shelf)
    await until(queue,'processing')
    const [pending]=await listBooks()
    expect(pending).toMatchObject({format:'txt',importStatus:'processing',collection:shelf,meta:{}})
    expect(await text(pending.id)).toBe('First line.\n')
    await updateBook(pending.id,{favorite:true,progress:loc,percent:37,meta:{title:'My title'}})
    await markOpened(pending.id)
    hold.release()
    await done(queue)
    unsubscribe()
    const final=await getBook(pending.id)
    expect(final).toMatchObject({favorite:true,meta:{title:'My title',author:'Reader Lab'},percent:37,progress:loc,collection:shelf})
    expect(final?.importStatus).toBeUndefined()
    expect(stages).toEqual(new Set(['waiting','validating','importing','processing','ready']))
  })

  it('reopens interrupted imports and failed tasks after restart, without a second file selection',async()=>{
    const [a,b]=await registerImports([candidate(),candidate(textFile('broken.txt'))])
    const inspect=vi.fn(async(file:File)=>{
      if(file.name==='broken.txt') throw Error('invalid')
      return result
    })
    const queue=new ImportQueue({inspect,parallel:1})
    const books=await listBooks()
    queue.recover(books)
    queue.recover(books)
    await done(queue)
    expect(inspect).toHaveBeenCalledTimes(2)
    expect(await getBook(a.book.id)).toMatchObject({meta:result.meta})
    expect(await getBook(b.book.id)).toMatchObject({importStatus:'failed',importError:'invalid'})
    const app=new ImportQueue({inspect:async()=>result})
    app.recover(await listBooks())
    expect(states(app)).toEqual(['failed'])
    app.retry(app.getSnapshot()[0].id)
    await done(app)
    expect(states(app)).toEqual(['ready'])
    expect((await getBook(b.book.id))?.importStatus).toBeUndefined()
    expect((await snapshot()).files).toHaveLength(2)
  })

  it('isolates validation and parse errors, then retries the failed file and retains a single durable copy',async()=>{
    let attempts=0
    const q=new ImportQueue({inspect:async file=>{
      if (file.name==='retry.txt' && !attempts++) throw Error('unsupported')
      return result
    }})
    q.add([new File([],'empty.txt'),textFile('retry.txt'),textFile('other.txt')])
    await done(q)
    expect(states(q)).toEqual(['failed','failed','ready'])
    const [emptyJob,retry]=q.getSnapshot()
    expect(emptyJob.error).toBe('invalid')
    expect(retry.error).toBe('unsupported')
    q.retry(retry.id)
    await done(q)
    expect(states(q)).toEqual(['failed','ready','ready'])
    expect((await snapshot()).files).toHaveLength(2)
  })

  it('detects normalized name + size even within one input batch; explicit skip and keep are distinct',async()=>{
    const q=new ImportQueue({inspect:async()=>result})
    q.add([textFile('Été.txt'),textFile('E\u0301TE\u0301.TXT'),textFile('été.txt')])
    await until(q,'duplicate')
    expect(states(q).filter(s=>s==='duplicate')).toHaveLength(2)
    const [,a,b]=q.getSnapshot()
    q.decide(a.id,'skip')
    q.decide(b.id,'keep')
    await done(q)
    expect(states(q)).toEqual(['ready','skipped','ready'])
    expect(new Set((await listBooks()).map(b=>b.id)).size).toBe(2)
  })

  it('uses atomic replacement; a failed replacement leaves all original bytes and reading data untouched',async()=>{
    const old=await addBook(textFile('book.txt','old'),{format:'txt',meta:{title:'Renamed',cover}})
    const shelf=await saveCollection('Read')
    await updateBook(old.id,{collection:shelf,favorite:true,progress:loc,percent:37})
    await saveAnnotation({id:'n',bookId:old.id,kind:'note',created:1,locator:loc,note:'My note'})
    await markOpened(old.id)
    let reject=true
    const q=new ImportQueue({inspect:async()=>{if(reject)throw Error('protected');return result}})
    q.add([textFile('book.txt','new')])
    await until(q,'duplicate')
    const id=q.getSnapshot()[0].id
    q.decide(id,'replace')
    await done(q)
    expect(states(q)).toEqual(['failed'])
    expect(await text(old.id)).toBe('old')
    expect((await getCover(old.id))?.size).toBe(68)
    reject=false
    q.retry(id)
    await done(q)
    expect(await text(old.id)).toBe('new')
    expect(await getCover(old.id)).toBeUndefined()
    expect(await listBooks()).toMatchObject([{id:old.id,collection:shelf,favorite:true,progress:loc,percent:37,meta:{title:'Renamed'}}])
    expect(await listAnnotations(old.id)).toHaveLength(1)
    expect(await listVisits()).toHaveLength(1)
    expect(await finalizeImport(old,result,textFile('book.txt','bad'))).toBeUndefined()
    expect(await text(old.id)).toBe('new')
  })

  it('cancels waiting, active and newly selected work; obsolete new cards and bytes disappear together',async()=>{
    const hold=gate()
    let started=false
    const q=new ImportQueue({parallel:1,inspect:async(_file,signal)=>{
      started=true
      await hold.promise
      signal?.throwIfAborted()
      return result
    }})
    q.add([textFile('a.txt'),textFile('b.txt')])
    await wait(()=>started)
    q.cancel(q.getSnapshot()[1].id)
    await until(q,'cancelled')
    expect((await snapshot()).files).toHaveLength(1)
    q.add([textFile('c.txt')])
    q.cancel()
    hold.release()
    await done(q)
    expect(states(q)).toEqual(['cancelled','cancelled','cancelled'])
    expect(await snapshot()).toEqual(empty)
  })

  it('never deletes already opened/edited work on cancel and never resurrects a removed card',async()=>{
    const [a,b]=await registerImports([candidate(),candidate(textFile('other.txt'))])
    await markOpened(a.book.id)
    await cancelImport(a.book)
    expect(await getBook(a.book.id)).toMatchObject({importError:'cancelled'})
    expect(await text(a.book.id)).toBe('First line.\n')
    await removeBook(b.book.id)
    expect(await finalizeImport(b.book,result)).toBeUndefined()
    expect(await getFile(b.book.id)).toBeUndefined()
    expect(await listBooks()).toHaveLength(1)
  })

  it('bounds concurrency by platform, handles a large file exclusively, never reads full file for registration',async()=>{
    expect(processingSlots({hardwareConcurrency:8,deviceMemory:8})).toBe(2)
    expect(processingSlots({hardwareConcurrency:12,maxTouchPoints:5})).toBe(1)
    expect(processingSlots({hardwareConcurrency:16,userAgent:'Android 15'})).toBe(1)
    expect(processingSlots({hardwareConcurrency:6,deviceMemory:4})).toBe(1)
    const large=new File([new Uint8Array(9*MiB)],'large.txt')
    const bytes=vi.spyOn(large,'arrayBuffer')
    let active=0,peak=0,largePeak=0
    const q=new ImportQueue({parallel:2,inspect:async file=>{
      active++
      peak=Math.max(active,peak)
      if(file.size>8*MiB) largePeak=active
      await new Promise(resolve=>setTimeout(resolve,15))
      active--
      return result
    }})
    q.add([textFile('a.txt'),textFile('b.txt'),large,textFile('c.txt')])
    await done(q)
    expect(peak).toBe(2)
    expect(largePeak).toBe(1)
    expect(bytes).not.toHaveBeenCalled()
    expect((await snapshot()).files.some(f=>f.data.size===large.size)).toBe(true)
    expect(states(q).every(terminal)).toBe(true)
  })

  it('restores legacy, pending, failed and DJVU records with page counts from a verified backup',async()=>{
    await addBook(textFile(),result)
    const [pending]=await registerImports([candidate(textFile('new.txt'))])
    const q=new ImportQueue({inspect:async()=>{throw Error('invalid')}})
    q.add([textFile('broken.txt')])
    await done(q)
    await addBook(textFile('art.djvu'),{format:'djvu',meta:{pageCount:10,cover}})
    const staged=await stageBackup(await exportBackup())
    expect(staged.library.books).toHaveLength(4)
    expect(staged.library.books.find(b=>b.format==='djvu')?.meta.pageCount).toBe(10)
    expect(staged.library.books.find(b=>b.id===pending.book.id)?.importStatus).toBe('processing')
    expect(staged.library.books.find(b=>b.name==='broken.txt')?.importStatus).toBe('failed')
    expect(staged.library.books.find(b=>b.name==='chapter.txt')?.fileRevision).toBeUndefined()
  })

  it('reports real consumed TXT bytes, distinct from opaque storage or finalization',async()=>{
    const file=textFile('stream.txt','First paragraph of the chapter.\n'.repeat(65000))
    const q=new ImportQueue()
    const observed:number[]=[]
    q.subscribe(()=>{
      const item=q.getSnapshot()[0]
      if (item.stage==='processing' && item.bytesRead!==undefined) observed.push(item.bytesRead)
    })
    q.add([file])
    await done(q)
    expect(states(q)).toEqual(['ready'])
    expect(observed.at(-1)).toBe(file.size)
    expect(observed.every((n,i)=>n>0 && n<=file.size && n>=(observed[i-1]??0))).toBe(true)
  })

  it('searches locale-specific metadata both before and after background indexing',async()=>{
    const book=await addBook(textFile(),{format:'txt',meta:{title:'IŞIK',publisher:'Editions',author:'سامي'}})
    const index=shelfIndex('tr')
    expect(index.matches(book,'ışık')).toBe(true)
    const dispose=index.warm([book])
    await new Promise(r=>setTimeout(r,25))
    expect(index.matches(book,'سامي')).toBe(true)
    expect(index.matches({...book,meta:{title:'Other'}},'ışık')).toBe(false)
    dispose()
  })

  it('falls back to content detection when a provisional suffix was wrong',async()=>{
    const file=textFile('chapter.txt','{\\rtf1\\ansi A good sentence.}')
    expect(await probableFormat(file)).toBe('rtf')
    const q=new ImportQueue()
    q.add([file,textFile('fake.pdf','not a PDF')])
    await done(q)
    expect(states(q)).toEqual(['ready','failed'])
    expect((await listBooks()).find(b=>b.name==='chapter.txt')?.format).toBe('rtf')
  })
})
