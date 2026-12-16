import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest'
import {canPickNative,nativeEnvironment,pickNativeFiles} from '../src/platform/nativeImport'
import {clearImportLog,importReport} from '../src/platform/importDiagnostics'

const mock = vi.hoisted(()=>({
  source:{pick:vi.fn(),stage:vi.fn(),discard:vi.fn(),close:vi.fn(),chunk:vi.fn(),getEnvironment:vi.fn()},
  convert:vi.fn(),fetch:vi.fn(),
}))
vi.mock('@capacitor/core',()=>({
  registerPlugin:()=>mock.source, Capacitor:{convertFileSrc:mock.convert}
}))
const path='/data/user/0/app.universalreader.reader.preview111/cache/reader-import/4db01725-b892-4e1d-aba9-c962d6f321c2.bin'
const origin='https://localhost'
const body='%PDF-1.5\n'
const meta={name:'Книга.pdf',size:body.length,path,mime:'application/octet-stream'}
const batch={cancelled:false,session:'a-local-handle',count:1}

describe('simulated Android SAF to WebView transfer',()=>{
  beforeEach(()=>{
    clearImportLog()
    vi.stubGlobal('window',Object.assign(new EventTarget(),{
      Capacitor:{getPlatform:()=> 'android', isPluginAvailable:(name:string)=>name==='ReaderImport'}
    }))
    vi.stubGlobal('location',{origin})
    vi.stubGlobal('fetch',mock.fetch)
    mock.source.pick.mockResolvedValue(batch)
    mock.source.stage.mockResolvedValue(meta)
    mock.source.discard.mockResolvedValue(undefined)
    mock.source.close.mockResolvedValue(undefined)
    mock.convert.mockImplementation((p:string)=>origin+'/_capacitor_file_'+p)
    mock.fetch.mockImplementation(()=>new Response(body))
  })
  afterEach(()=>{ clearImportLog();vi.unstubAllGlobals();vi.resetAllMocks() })

  it('does not require or initialize a native bridge on the web', async()=>{
    vi.stubGlobal('window',Object.freeze({Capacitor:Object.freeze({getPlatform:()=> 'web'})}))
    expect(canPickNative()).toBe(false)
    expect(await nativeEnvironment()).toBeNull()
    expect(mock.source.getEnvironment).not.toHaveBeenCalled()
  })

  it('exposes available native facts, degrades gracefully if unavailable',async()=>{
    const facts={sdk:30,release:'11',manufacturer:'ONYX',model:'fixture',webViewPackage:'test',webViewVersion:'98.1'}
    mock.source.getEnvironment.mockResolvedValueOnce(facts).mockRejectedValueOnce(Error('unavailable'))
    expect(canPickNative()).toBe(true)
    expect(await nativeEnvironment()).toEqual(facts)
    expect(await nativeEnvironment()).toBeNull()
  })

  it('consumes and unlinks each staged copy before handing off and waits for durable registration',async()=>{
    mock.source.pick.mockResolvedValue({...batch,count:2})
    const actions:string[]=[], ids=new Set<string>()
    mock.source.stage.mockImplementation(async({index})=>{ actions.push('stage'+index);return meta })
    mock.source.discard.mockImplementation(async()=>{actions.push('discard')})
    const result=await pickNativeFiles(async(file,id)=>{
      ids.add(id)
      actions.push('hand off')
      expect(file.name).toBe(meta.name)
      expect(file.type).toBe(meta.mime)
      expect(await file.text()).toBe(body)
      await new Promise(resolve=>setTimeout(resolve,5))
      actions.push('registered')
    })
    expect(result).toEqual({cancelled:false,imported:2,errors:[]})
    expect([...ids]).toHaveLength(2)
    expect(actions).toEqual(['stage0','discard','hand off','registered','stage1','discard','hand off','registered'])
    expect(mock.fetch).toHaveBeenCalledWith(origin+'/_capacitor_file_'+path,
      expect.objectContaining({mode:'same-origin',cache:'no-store',credentials:'omit',redirect:'error'}))
    expect(mock.source.close).toHaveBeenCalledTimes(1)
    expect(mock.source.chunk).not.toHaveBeenCalled()
  })

  it('tracks safely classified errors and still processes other files',async()=>{
    mock.source.pick.mockResolvedValue({...batch,count:3})
    mock.source.stage.mockRejectedValueOnce({message:'content://private/test',code:'access',data:{
      exception:'SecurityException',mime:'application/pdf',size:12000,
      frames:'    at app.universalreader.reader.ImportStream.stage(ImportStream.java:67)\n'
    }}).mockRejectedValueOnce({code:'quota'}).mockResolvedValueOnce(meta)
    const seen=vi.fn()
    expect(await pickNativeFiles(seen)).toEqual({cancelled:false,imported:1,errors:['access','quota']})
    expect(seen).toHaveBeenCalledTimes(1)
    const report=importReport()
    expect(JSON.stringify(report)).not.toMatch(/Книга|private|%PDF-|reader-import|local-handle/)
    expect(report.operations[0]).toMatchObject({size:12000,mime:'application/pdf',scheme:'content'})
    expect(report.operations[0].stages.at(-1)).toMatchObject({stage:'failed',code:'accessDenied',
      exception:{name:'SecurityException',message:'access',stack:['ImportStream:67']}})
  })

  it('returns cancellation, not an import error, when the picker is dismissed',async()=>{
    mock.source.pick.mockResolvedValueOnce({cancelled:true})
    expect(await pickNativeFiles(vi.fn())).toEqual({cancelled:true,imported:0,errors:[]})
    expect(mock.source.stage).not.toHaveBeenCalled()
    expect(mock.source.close).not.toHaveBeenCalled()
  })

  it('aborts the native selection and prevents partial ingestion',async()=>{
    const controller=new AbortController()
    const seen=vi.fn()
    mock.source.stage.mockImplementationOnce(async()=>{controller.abort();return meta})
    expect(await pickNativeFiles(seen,{signal:controller.signal})).toEqual({cancelled:true,imported:0,errors:[]})
    expect(mock.fetch).not.toHaveBeenCalled()
    expect(mock.source.chunk).not.toHaveBeenCalled()
    expect(seen).not.toHaveBeenCalled()
    expect(mock.source.close).toHaveBeenCalledTimes(1)
  })

  it('rejects arbitrary source paths, invalid metadata and excessive sizes before transfer',async()=>{
    const invalid=[{path:'content://example/document/1'},{path:path.replace('reader-import','other')},
      {path:path.replace('/user/','/user/../')},{name:'../book.pdf'},{size:0},{size:256*1024*1024+1}]
    for (const override of invalid) {
      mock.source.stage.mockResolvedValueOnce({...meta,...override})
      const outcome=await pickNativeFiles(vi.fn())
      expect(outcome.errors).toHaveLength(1)
      expect(outcome.imported).toBe(0)
    }
    expect(mock.source.discard).toHaveBeenCalledTimes(invalid.length)
    expect(mock.source.close).toHaveBeenCalledTimes(invalid.length)
    expect(mock.convert).not.toHaveBeenCalled()
    expect(mock.fetch).not.toHaveBeenCalled()
    expect(mock.source.chunk).not.toHaveBeenCalled()
  })

  it('never fetches an unexpected URL, falls back to exact bounded chunks with no provider re-read',async()=>{
    mock.convert.mockReturnValueOnce('https://not-the-app.invalid/other')
    const bytes=Buffer.alloc(402123)
    for (let i=0;i<bytes.length;i++) bytes[i]=i%251
    mock.source.stage.mockResolvedValueOnce({...meta,size:bytes.length})
    mock.source.chunk.mockImplementation(async({offset})=>({data:bytes.subarray(offset,offset+192*1024).toString('base64')}))
    const result=await pickNativeFiles(async file=>{
      expect(Buffer.from(await file.arrayBuffer()).equals(bytes)).toBe(true)
    })
    expect(result).toEqual({cancelled:false,imported:1,errors:[]})
    expect(mock.fetch).not.toHaveBeenCalled()
    expect(mock.source.chunk.mock.calls.map(([{offset}])=>offset)).toEqual([0,196608,393216])
    expect(mock.source.stage).toHaveBeenCalledTimes(1)
    expect(mock.source.discard).toHaveBeenCalledTimes(1)
  })

  it('rejects both a partial direct response and truncated fallback data',async()=>{
    mock.fetch.mockResolvedValueOnce(new Response('short'))
    mock.source.chunk.mockResolvedValueOnce({data:btoa('short')})
    const seen=vi.fn()
    const result=await pickNativeFiles(seen)
    expect(result.imported).toBe(0)
    expect(result.errors).toHaveLength(1)
    expect(seen).not.toHaveBeenCalled()
    expect(mock.source.discard).toHaveBeenCalledTimes(1)
    expect(mock.source.close).toHaveBeenCalledTimes(1)
  })

  it('prevents duplicate open dialogs and releases the lock on failure',async()=>{
    const queued=vi.fn()
    mock.source.pick.mockImplementationOnce(async()=>{
      queued(await pickNativeFiles(vi.fn()))
      throw Error('picker')
    })
    expect((await pickNativeFiles(vi.fn())).errors).toEqual(['picker'])
    expect(queued).toHaveBeenCalledWith({errors:['busy'],imported:0,cancelled:false})
    expect((await pickNativeFiles(vi.fn())).imported).toBe(1)
  })
})
