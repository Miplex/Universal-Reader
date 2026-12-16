import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {dependencies,version} from '../package.json'
import {
  clearImportLog,flushImportLog,importErrorCode,importReport,newImportId,setImportDevice,traceImport
} from '../src/platform/importDiagnostics'
import {explain,localize} from '../src/storage/strings'
import {diagnosticFile,saveFile} from '../src/platform/save'

const {sink}=vi.hoisted(()=>({sink:{begin:vi.fn(),write:vi.fn(),finish:vi.fn(),abort:vi.fn()}}))
vi.mock('@capacitor/core',()=>({
  Capacitor:{getPlatform:()=> 'android'},registerPlugin:()=>sink
}))
const forbidden='secret-doc'
const uri='content://private/secret-doc.pdf'
const local=(initial:string|null=null)=>{
  let data=initial
  return {getItem:()=>data,setItem:(_key:string,value:string)=>{data=value},removeItem:()=>{data=null}}
}
describe('Import troubleshooting without document disclosure',()=>{
  beforeEach(()=>{
    vi.stubGlobal('localStorage',local())
    clearImportLog()
    setImportDevice({})
  })
  afterEach(()=>{
    flushImportLog()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.resetAllMocks()
  })
  it('tracks distinct imports, elapsed time and device facts without a raw UA',()=>{
    vi.stubGlobal('navigator',{userAgent:'Mozilla/5.0 secret-doc HeadlessChrome/119.0.1234.567 mobile'})
    const clock=vi.spyOn(performance,'now').mockReturnValue(30)
    setImportDevice({manufacturer:'ONYX',model:'BOOX Darwin X',android:'11',sdk:30,webview:'118.0.1234.567'})
    const id=newImportId(),second=newImportId()
    expect(id).not.toBe(second)
    traceImport(id,'picker',{picker:'saf'})
    clock.mockReturnValue(50)
    traceImport(id,'selected',{mime:'Application/PDF; name=secret-doc.pdf',size:42042,scheme:'content'})
    traceImport(second,'waiting',{picker:'web',scheme:'file',mime:'text/plain',size:900})
    clock.mockReturnValue(380)
    traceImport(id,'storage',{backend:'idb-chunks'})
    traceImport(id,'processing')
    clock.mockReturnValue(430)
    traceImport(id,'ready')
    const report=importReport({indexedDB:true,blob:false,arrayBuffer:true,opfs:false,backend:'idb-chunks'})
    expect(report).toMatchObject({
      schema:1,version,
      device:{manufacturer:'ONYX',model:'BOOX Darwin X',android:'11',sdk:30,webview:'118.0.1234.567',
        chromium:'119.0.1234.567',capacitor:dependencies['@capacitor/core']},
      storage:{indexedDB:true,blob:false,arrayBuffer:true,opfs:false,backend:'idb-chunks'}
    })
    expect(report.operations[1]).toMatchObject({
      id,picker:'saf',scheme:'content',mime:'application/pdf',size:42042,backend:'idb-chunks',durationMs:400,processingMs:50,
      stages:[{stage:'picker',elapsedMs:0},{stage:'selected',elapsedMs:20},
        {stage:'storage',elapsedMs:350,backend:'idb-chunks'},{stage:'processing',elapsedMs:350},{stage:'ready',elapsedMs:400}]
    })
    expect(JSON.stringify(report)).not.toContain(forbidden)
  })
  it('keeps safe source coordinates and stable error tokens, not paths or arbitrary provider details',()=>{
    const error={name:'IOException',message:uri,code:'read',stack:[
      'Error: '+uri,'    at secret-doc ('+uri+')','    at app.universalreader.reader.ImportStream.stage(ImportStream.java:88)',
      '    at app.universalreader.reader.ReaderImportPlugin.stage(ReaderImportPlugin.java:176)',
      '    at load (https://secret-doc/src/storage/ImportQueue.ts:8:9)',
      '    at secret-doc (https://secret-doc/assets/chunk-XXX.js:34:678)'
    ].join('\n')}
    traceImport(newImportId(),'copying',{error,code:'unreadable',picker:'saf',scheme:'content'})
    const fault=importReport().operations[0].stages[0].exception
    expect(fault).toEqual({name:'IOException',message:'read',
      stack:['ImportStream:88','ReaderImportPlugin:176','ImportQueue:8:9','bundle:34:678']})
    flushImportLog()
    expect(localStorage.getItem('ur.import-diagnostics.v1')).not.toContain(forbidden)
  })
  it('drops unknown metadata and private raw messages even if a JavaScript caller passes extra fields',()=>{
    const unsafe={
      error:{name:forbidden,message:uri,stack:uri},name:forbidden,uri,scheme:uri,
      mime:'application/x-secret-doc',size:-10,backend:uri,code:uri
    }
    setImportDevice({manufacturer:uri,model:uri,webview:uri,android:uri})
    traceImport(newImportId(),'failed',unsafe as never)
    traceImport(uri,'reading')
    traceImport(newImportId(),forbidden as never)
    const report=importReport({error:uri})
    expect(report.operations).toHaveLength(1)
    expect(report.operations[0]).toMatchObject({mime:'other',stages:[{
      exception:{name:'Error',message:'redacted',stack:[]}
    }]})
    expect(JSON.stringify(report)).not.toMatch(/secret-doc|content:|private/)
    expect(()=>traceImport(newImportId(),'failed',{error:{get name(){throw Error(uri)}}})).not.toThrow()
  })
  it('limits stage and operation history, persists across reload and clears pending saves',async()=>{
    for (let i=0;i<42;i++) {
      const id=newImportId()
      for (let k=0;k<30;k++) traceImport(id,k%2?'reading':'copying',{size:i,error:new Error(uri)})
    }
    flushImportLog()
    const report=importReport()
    expect(report.operations).toHaveLength(24)
    expect(report.operations[0].size).toBe(18)
    expect(report.operations.every(o=>o.stages.length===16)).toBe(true)
    expect(JSON.stringify(report).length).toBeLessThan(384*1024)
    vi.resetModules()
    const reloaded=await import('../src/platform/importDiagnostics')
    expect(reloaded.importReport().operations).toEqual(report.operations)
    reloaded.traceImport(reloaded.newImportId(),'picker')
    reloaded.clearImportLog()
    reloaded.flushImportLog()
    expect(reloaded.importReport().operations).toEqual([])
    expect(localStorage.getItem('ur.import-diagnostics.v1')).toBeNull()
  })
  it('revalidates injected localStorage data on reload',async()=>{
    vi.stubGlobal('localStorage',local(JSON.stringify([{id:newImportId(),uri,name:uri,mime:uri,size:0,
      stages:[{stage:'selected',exception:{message:uri,name:uri,stack:[uri]}}]}])))
    vi.resetModules()
    const report=(await import('../src/platform/importDiagnostics')).importReport()
    expect(report.operations).toHaveLength(1)
    expect(JSON.stringify(report)).not.toContain(forbidden)
  })
  it('keeps a usable in-memory trace if all persistence operations throw',async()=>{
    const denied=()=>{throw new DOMException(uri,'SecurityError')}
    vi.stubGlobal('localStorage',{getItem:denied,setItem:denied,removeItem:denied})
    vi.resetModules()
    const diag=await import('../src/platform/importDiagnostics')
    diag.traceImport(newImportId(),'processing',{code:'pdfFailed'})
    diag.flushImportLog()
    expect(diag.importReport().operations).toHaveLength(1)
    diag.clearImportLog()
    expect(diag.importReport().operations).toHaveLength(0)
  })
  it('maps DOM failures and shows local messages for all seven error families in four languages',()=>{
    const expected={
      SecurityError:'accessDenied',NotAllowedError:'accessDenied',NotReadableError:'unreadable',
      QuotaExceededError:'quota',AbortError:'interrupted',InvalidStateError:'storageUnavailable',
      DataCloneError:'storageUnavailable',NotSupportedError:'storageUnavailable'
    }
    for (const [name,code] of Object.entries(expected)) {
      const error=new DOMException(uri,name)
      expect(importErrorCode(error)).toBe(code)
      expect(explain(error)).toBe(code)
    }
    expect(importErrorCode(new DOMException(uri,'SecurityError'),'storageUnavailable')).toBe('storageUnavailable')
    expect(importErrorCode(Error(uri),'invalid')).toBe('invalid')
    for (const code of ['accessDenied','unsupported','unreadable','storageUnavailable','quota','interrupted','pdfFailed'] as const) {
      expect(explain(new Error(code))).toBe(code)
      const labels=(['en','ru','tr','ar'] as const).map(lang=>localize(lang)(code))
      expect(new Set(labels).size).toBe(4)
      for (const label of labels) expect(label.length).toBeGreaterThan(5)
    }
  })
  it('uses the native save dialog for JSON, respects cancellation and rejects other JSON destinations',async()=>{
    const data=new Blob([JSON.stringify(importReport())],{type:'application/json'})
    sink.begin.mockResolvedValue({cancelled:true})
    expect(await saveFile(diagnosticFile,data)).toBe(false)
    expect(sink.begin).toHaveBeenCalledWith({name:'reader-import-diagnostics.json',size:data.size})
    expect(sink.write).not.toHaveBeenCalled()
    await expect(saveFile('other.json',data)).rejects.toThrow('invalidBackup')
    await expect(saveFile(diagnosticFile,new Blob(['x']))).rejects.toThrow('invalidBackup')
    await expect(saveFile(diagnosticFile,new Blob([new Uint8Array(384*1024+1)],{type:'application/json'}))).rejects.toThrow('invalidBackup')
    expect(sink.begin).toHaveBeenCalledTimes(1)
  })
  it('passes exact UTF-8 report bytes through the simulated Android storage bridge',async()=>{
    vi.stubGlobal('FileReader',class {
      result=''
      onload?:()=>void
      async readAsDataURL(blob:Blob) {
        this.result='data:application/json;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64')
        this.onload?.()
      }
    })
    sink.begin.mockResolvedValue({cancelled:false})
    sink.write.mockResolvedValue(undefined);sink.finish.mockResolvedValue(undefined)
    traceImport(newImportId(),'failed',{error:new Error(uri),code:'pdfFailed'})
    const report=JSON.stringify(importReport())
    expect(await saveFile(diagnosticFile,new Blob([report],{type:'application/json'}))).toBe(true)
    expect(sink.finish).toHaveBeenCalledOnce()
    expect(sink.write).toHaveBeenCalledOnce()
    expect(Buffer.from(sink.write.mock.calls[0][0].data,'base64').toString()).toBe(report)
    expect(report).not.toContain(forbidden)
  })
})
