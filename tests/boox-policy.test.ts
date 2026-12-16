import 'fake-indexeddb/auto'
import {beforeEach,describe,expect,it,vi} from 'vitest'
import {legacyAndroidImport} from '../src/platform/importPolicy'
import {probableFormat} from '../src/core/load'
import {ImportQueue} from '../src/storage/ImportQueue'
import {getFile,listBooks,replaceLibrary} from '../src/storage'
const empty={books:[],files:[],covers:[],collections:[],annotations:[],visits:[]}
beforeEach(async()=>{await replaceLibrary(empty)})
describe('Android compatibility import',()=>{
 it('prefers SAF on Android 11 and preserves the modern default',()=>{
   expect(legacyAndroidImport(30,'')).toBe(true)
   expect(legacyAndroidImport(31,'Android 10; low-information UA')).toBe(false)
   expect(legacyAndroidImport(undefined,'Mozilla/5.0 (Linux; Android 11; BOOX)')).toBe(true)
   expect(legacyAndroidImport(undefined,'Mozilla/5.0 (X11; Linux x86_64)')).toBe(false)
 })
 it('identifies PDFs by signature even with a generic picker MIME type',async()=>{
   const actual=new File(['%PDF-1.7\ntext'],'book.bin',{type:'application/octet-stream'})
   expect(await probableFormat(actual)).toBe('pdf')
   await expect(probableFormat(new File(['not a PDF'],'book.pdf'))).rejects.toThrow('invalid')
 })
 it('distinguishes denied and unreadable provider bytes before storing',async()=>{
   for(const [name,code] of [['NotAllowedError','accessDenied'],['NotReadableError','unreadable']]){
    const file=new File(['%PDF-1.7\nx'],'document.pdf')
    vi.spyOn(file,'slice').mockImplementation(()=>({arrayBuffer:()=>Promise.reject(new DOMException('redacted',name))}) as Blob)
    await expect(probableFormat(file)).rejects.toThrow(code)
   }
   expect(await listBooks()).toHaveLength(0)
 })
 it('requires reselection after an uncommitted native failure instead of retaining the File',async()=>{
   const q=new ImportQueue({probable:async()=>{throw Error('unreadable')}})
   await q.addNative(new File(['%PDF-1.7\nexample'],'document.pdf'),'44'.repeat(16))
   expect(q.getSnapshot()[0]).toMatchObject({stage:'failed',error:'unreadable',reselect:true})
   q.retry(q.getSnapshot()[0].id)
   expect(q.getSnapshot()[0]?.stage).toBe('failed')
   expect(await listBooks()).toHaveLength(0)
 })
 it('releases each SAF transfer after durable storage, not after PDF processing',async()=>{
   let release!:()=>void
   const pending=new Promise<void>(resolve=>{release=resolve})
   const inspect=vi.fn(async(_f:File,_s?:AbortSignal,_cb?:(bytes:number)=>void,opts?:{deferPdfCover?:boolean})=>{
    expect(opts?.deferPdfCover).toBe(true)
    await pending
    return {format:'pdf' as const,meta:{pageCount:1}}
   })
   const file=new File(['%PDF-1.7\nexample'],'document.pdf')
   const queue=new ImportQueue({inspect})
   try{
    await queue.addNative(file,'55'.repeat(16))
    const [saved]=await listBooks()
    expect(saved.importStatus).toBe('processing')
    expect(await (await getFile(saved.id))?.text()).toBe('%PDF-1.7\nexample')
   }finally{release()}
   await vi.waitFor(()=>expect(queue.getSnapshot()[0]?.stage).toBe('ready'))
 })
})
