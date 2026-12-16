import {inspect,probableFormat} from '../core/load'
import type {Format} from '../core/model'
import {limit,MiB} from '../formats/limits'
import {
  cancelImport, finalizeImport, getFile, newRecordId, registerImports,
  setImportError, type Book, type ImportError
} from '.'
import {newImportId,traceImport,importErrorCode} from '../platform/importDiagnostics'
import {legacyAndroidImport} from '../platform/importPolicy'

export type Stage = 'waiting'|'validating'|'importing'|'processing'|'duplicate'|'ready'|'failed'|'cancelled'|'skipped'
export interface ImportView {
  id:string; name:string; size:number; format?:Format; stage:Stage
  error?:ImportError; locked?:boolean; existingTitle?:string; bytesRead?:number; reselect?:boolean
}
interface Job extends ImportView {
  file?:File; collection?:string; book?:Book; duplicate?:Book
  replace?:Book; keep?:boolean; retry?:boolean; controller:AbortController
  operationId:string; picker:'web'|'saf'|'resume'; sourceMime?:string; deferPdfCover?:boolean
  backend?:'idb-blob'|'idb-chunks'; sentStage?:string; settleRegistration?:()=>void
}
type Services = {inspect:typeof inspect; probable:typeof probableFormat; parallel:number}
export function processingSlots(device?: {userAgent?:string;maxTouchPoints?:number;hardwareConcurrency?:number;deviceMemory?:number}) {
  if (!device || (device.maxTouchPoints??0)>0 || /android|ipad|iphone|mobile/i.test(device.userAgent??'') ||
    (device.hardwareConcurrency??1)<6 || (device.deviceMemory??8)<=4) return 1
  return 2
}
export const terminal = (stage:Stage)=>stage==='ready'||stage==='skipped'||stage==='cancelled'||stage==='failed'
const large = (job:Job)=>job.size>=8*MiB || job.format==='pdf' || job.format==='djvu'
const pause = ()=>new Promise<void>(resolve=>setTimeout(resolve,0))
const code = (err:unknown): ImportError=>{
  return importErrorCode(err,'invalid')
}

/**
 * Owned by the app, not by the Library route. A serial registration lane
 * batches small writes while a separate, resource-limited pool parses committed
 * Blobs. A card can be opened before that pool has even been scheduled.
 */
export class ImportQueue {
  private jobs:Job[] = []
  private work: Job[] = []
  private running = new Set<Job>()
  private writing = false
  private listeners = new Set<()=>void>()
  private snapshot: ImportView[] = []
  private recovered = false
  private notifyTimer?:ReturnType<typeof setTimeout>
  private services:Services

  constructor(services:Partial<Services>={}) {
    this.services = {inspect,probable:probableFormat,parallel:processingSlots(globalThis.navigator),...services}
  }
  subscribe = (fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}}
  getSnapshot = ()=>this.snapshot
  busy = ()=>this.snapshot.some(j=>!terminal(j.stage) || j.locked)
  private emit(refresh=false) {
    for(const job of this.jobs){
      const next=job.stage+':'+(job.error??'')
      if(job.sentStage!==next){
        job.sentStage=next
        traceImport(job.operationId,job.stage,{picker:job.picker,
          scheme:job.picker==='saf'?'content':job.picker==='web'?'file':'none',
          mime:job.sourceMime,size:job.size,backend:job.backend,code:job.error})
      }
      // Native transfer is serialized until this file is committed, skipped
      // or failed. Pending duplicate decisions retain the one local file.
      if(job.stage==='failed'&&job.picker==='saf'&&!job.book&&job.file){
        job.file=undefined
        job.reselect=true
      }
      if(!job.file || terminal(job.stage)){
        job.settleRegistration?.()
        job.settleRegistration=undefined
      }
    }
    this.snapshot = this.jobs.map(({id,name,size,format,stage,error,locked,existingTitle,bytesRead,reselect})=>
      ({id,name,size,format,stage,error,locked,existingTitle,bytesRead,reselect}))
    this.listeners.forEach(listener=>listener())
    // One library refetch per burst. Do not read file or cover stores on refresh.
    if (refresh && !this.notifyTimer && typeof window!=='undefined') {
      this.notifyTimer = setTimeout(()=>{
        this.notifyTimer = undefined
        window.dispatchEvent(new Event('ur:library-changed'))
      },16)
    }
  }
  private job(file:File,collection?:string,picker:'web'|'saf'='web',operationId=newImportId()):Job {
    return {id:newRecordId(),operationId,picker,name:file.name.slice(0,1024),size:file.size,
      sourceMime:file.type,file,collection,stage:'waiting',controller:new AbortController(),
      deferPdfCover:picker==='saf'}
  }
  add(files:File[],collection?:string,operationId?:string) {
    for (const file of files) this.jobs.push(this.job(file,collection,'web',files.length===1?operationId:undefined))
    this.emit()
    void this.register()
  }
  addNative(file:File,operationId:string,collection?:string,signal?:AbortSignal) {
    if(signal?.aborted)return Promise.resolve()
    const job=this.job(file,collection,'saf',operationId)
    return new Promise<void>(resolve=>{
      const stop=()=>{if(job.file)this.cancel(job.id)}
      job.settleRegistration=()=>{signal?.removeEventListener('abort',stop);resolve()}
      this.jobs.push(job)
      signal?.addEventListener('abort',stop,{once:true})
      this.emit()
      void this.register()
    })
  }
  private recoveredJob(book:Book):Job {
    return {id:newRecordId(),operationId:newImportId(),picker:'resume',name:book.name,size:book.size,book,format:book.format,controller:new AbortController(),
      stage:book.importStatus==='failed'?'failed':'processing',error:book.importError}
  }
  /** Called on the first successful shelf read, and again after restore. */
  recover(books:Book[],restored=false) {
    if (restored && !this.busy()) {this.recovered=false;this.jobs=[]}
    if (!this.recovered) {
      this.recovered = true
      for (const book of books) {
        if (!book.importStatus || this.jobs.some(j=>j.book?.id===book.id)) continue
        const job = this.recoveredJob(book)
        this.jobs.push(job)
        if (job.stage==='processing') this.work.push(job)
      }
      this.emit()
      this.pump()
    } else {
      const visible = new Set(books.filter(b=>b.importStatus).map(b=>b.fileRevision))
      // External delete, successful replacement, or removal from the details panel.
      const remaining = this.jobs.filter(j=>j.stage!=='failed'||!j.book||visible.has(j.book.fileRevision))
      if (remaining.length!==this.jobs.length) { this.jobs=remaining; this.emit() }
    }
  }
  dismiss() {
    this.jobs = this.jobs.filter(job=>!terminal(job.stage))
    this.emit()
  }
  decide(id:string,choice:'keep'|'skip'|'replace') {
    const job = this.jobs.find(j=>j.id===id)
    if (!job || job.stage!=='duplicate' || !job.duplicate) return
    if (choice==='skip') {job.file=undefined;job.stage='skipped'}
    if (choice==='replace') {
      job.replace = job.duplicate
      job.stage = 'processing'
      this.work.push(job)
      this.pump()
    }
    if (choice==='keep') {job.keep=true;job.stage='waiting';void this.register()}
    this.emit()
  }
  retryBook(book:Book) {
    if (book.importStatus!=='failed') return
    let job = this.jobs.find(j=>j.book?.id===book.id && (j.stage==='failed'||!terminal(j.stage)))
    if (!job) {job=this.recoveredJob(book);this.jobs.push(job)}
    this.retry(job.id)
  }
  retry(id:string) {
    const job = this.jobs.find(j=>j.id===id)
    if (!job || job.stage!=='failed' || job.locked || job.reselect) return
    job.operationId = newImportId()
    job.sentStage=undefined
    traceImport(job.operationId,'retry',{picker:job.picker,size:job.size})
    job.error = undefined
    job.bytesRead = undefined
    job.controller = new AbortController()
    job.retry = !!job.book
    if (job.book || job.replace) {
      job.stage='processing'
      this.work.push(job)
      this.pump()
    } else {
      job.stage='waiting'
      void this.register()
    }
    this.emit()
  }
  cancel(id?:string) {
    for (const job of this.jobs) {
      if ((id && job.id!==id) || terminal(job.stage) || job.locked) continue
      job.controller.abort()
      if (job.stage==='validating' || job.stage==='importing' || this.running.has(job)) {
        // In-flight transactions are atomic. Their completion path checks
        // the signal and cleans up; UI must not offer retry until then.
        job.locked=true
      } else {
        this.work=this.work.filter(item=>item!==job)
        void this.cleanup(job)
      }
    }
    this.emit()
  }
  private async cleanup(job:Job) {
    job.locked=true
    try {
      if (job.book && !job.retry) await cancelImport(job.book)
      else if (job.book && job.book.importStatus==='processing') await setImportError(job.book,'cancelled')
      job.stage='cancelled'
      job.file=undefined
    } catch (err) {job.stage='failed';job.error=code(err);traceImport(job.operationId,'storage',{error:err,code:job.error})}
    finally {job.locked=false;this.emit(!!job.book)}
  }
  private async register() {
    if (this.writing) return
    this.writing=true
    try {
      // Up to eight tiny files in a transaction. Larger writes are isolated;
      // no eager FileReader/arrayBuffer copy of the source is needed.
      for (;;) {
        const batch:Job[]=[]
        let bytes=0
        for (const job of this.jobs) {
          if (job.stage!=='waiting') continue
          if (batch.length && (batch.length>=8 || bytes+job.size>2*MiB)) break
          batch.push(job)
          bytes+=job.size
        }
        if (!batch.length) break
        batch.forEach(j=>{j.stage='validating'})
        this.emit()
        await Promise.all(batch.map(async job=>{
          try {
            if (!job.size || !job.name.trim()) throw Error('invalid')
            job.format=await this.services.probable(job.file!)
            const max = job.format==='pdf'?256*MiB:job.format==='djvu'?128*MiB:limit.source
            if (job.size>max) throw Error('tooLarge')
            job.stage='importing'
          } catch (err) {job.stage='failed';job.error=code(err);traceImport(job.operationId,'validating',{error:err,code:job.error})}
          if (job.controller.signal.aborted) await this.cleanup(job)
        }))
        this.emit()
        const valid=batch.filter(j=>j.stage==='importing')
        if (valid.length) await this.store(valid)
        this.emit(true)
        this.pump()
        await pause()
      }
    } finally {this.writing=false}
  }
  private async store(batch:Job[]) {
    try {
      const result = await registerImports(batch.map(j=>({
        file:j.file!, format:j.format!, keepBoth:!!j.keep, collection:j.collection,signal:j.controller.signal,operationId:j.operationId
      })))
      for (const [index,{book,duplicate,backend}] of result.entries()) {
        const job=batch[index]
        if (duplicate) {
          job.stage='duplicate'
          job.duplicate=book
          job.existingTitle=book.meta.title||book.name
        } else {
          job.stage='processing'
          job.book=book
          job.backend=backend
          // The only durable copy is now the Blob in IndexedDB. Release the
          // picker handle; re-open by ID when an inspection slot is available.
          job.file=undefined
        }
        if (job.controller.signal.aborted) await this.cleanup(job)
        else if (!duplicate) this.work.push(job)
      }
    } catch(err) {
      // No partial commit. Isolate a quota / unavailable source failure.
      if (batch.length>1) {
        for (const job of batch) {
          if (job.controller.signal.aborted) await this.cleanup(job)
          else await this.store([job])
        }
      } else {
        const job=batch[0]
        if (job.controller.signal.aborted) await this.cleanup(job)
        else {job.stage='failed';job.error=importErrorCode(err,'storageUnavailable');traceImport(job.operationId,'storage',{error:err,code:job.error})}
      }
    }
  }
  private pump() {
    while (this.work.length && this.running.size<this.services.parallel) {
      if (this.running.size && (large(this.work[0]) || [...this.running].some(large))) return
      const job = this.work.shift()!
      this.running.add(job)
      void this.process(job).finally(()=>{this.running.delete(job);this.pump()})
    }
  }
  private async process(job:Job) {
    const {signal} = job.controller
    try {
      // Do not synchronously parse or draw in the registration completion task.
      await pause()
      signal.throwIfAborted()
      if (job.retry && job.book?.importStatus==='failed') {
        const resumed=await setImportError(job.book)
        if (!resumed) {job.stage='cancelled';return}
        job.book=resumed
        this.emit(true)
      }
      const blob=job.file ?? await getFile(job.book!.id,job.operationId)
      signal.throwIfAborted()
      if (!blob) throw Error('invalid')
      const file=job.file ?? new File([blob],job.name,{type:blob.type})
      const result=await this.services.inspect(file,signal,bytes=>{
        if (signal.aborted || bytes<0 || bytes>job.size || job.size<MiB) return
        job.bytesRead=bytes
        this.emit()
      },{deferPdfCover:job.deferPdfCover||legacyAndroidImport(undefined,globalThis.navigator?.userAgent??''),operationId:job.operationId})
      signal.throwIfAborted()
      // Closing a transaction isn't cancellable, so only acknowledge ready
      // after the compare-and-set commit and never promise cancellation here.
      job.locked=true
      this.emit()
      const book=await finalizeImport(job.replace??job.book!,result,job.replace?file:undefined)
      job.stage=book?'ready':'cancelled'
      if (book) job.format=book.format
      job.file=undefined
    } catch(err) {
      if (signal.aborted) return await this.cleanup(job)
      job.locked=true
      job.error=code(err)
      traceImport(job.operationId,'processing',{error:err,code:job.error})
      let stale=false
      if (job.book) {
        try {
          const failed=await setImportError(job.book,job.error)
          if (failed) job.book=failed
          else stale=true
        } catch { job.error='failed' }
      }
      job.stage=stale?'cancelled':'failed'
    } finally {job.locked=false;this.emit(true)}
  }
}
export const imports = new ImportQueue()
