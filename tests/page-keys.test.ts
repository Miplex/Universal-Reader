import {afterEach, describe, expect, it, vi} from 'vitest'
import {allowDomPageKey, bindPageKey, defaultPageKeys, listenPageKeys, normalizePageKeys,
  pageKeyLabel, pageKeysFacade, readPageKeys, type PageKeysBridge} from '../src/platform/pageKeys'

const sample = (keyCode:number, scanCode=0) => ({keyCode,scanCode,name:'KEYCODE_TEST'})
afterEach(()=>vi.unstubAllGlobals())

describe('physical key assignment',()=>{
  it('rejects malformed settings, unsafe assignments and implicit volume opt-ins',()=>{
    expect(normalizePageKeys(undefined)).toEqual(defaultPageKeys)
    expect(normalizePageKeys({sideButtons:0, volumeButtons:'true', previousKey:24, nextKey:4})).toEqual(defaultPageKeys)
    expect(normalizePageKeys({sideButtons:false, volumeButtons:true, previousKey:-111, nextKey:399}))
      .toEqual({sideButtons:false, volumeButtons:true, previousKey:-111, nextKey:399})
    expect(normalizePageKeys({previousKey:99_000, nextKey:1.5})).toEqual(defaultPageKeys)
    expect(normalizePageKeys({previousKey:92, nextKey:92})).toMatchObject({previousKey:92,nextKey:null})
    vi.stubGlobal('localStorage',{getItem(){throw new Error('denied')}})
    expect(readPageKeys()).toEqual(defaultPageKeys)
  })

  it('cannot bind a reserved key by falling back to its scan',()=>{
    for (const code of [3,4,26,29,62,66,82,164,187,-54,555599]) {
      expect(bindPageKey(defaultPageKeys,'next',sample(code,277))).toEqual({error:'unsupported'})
    }
    for (const code of [24,25]) {
      expect(bindPageKey(defaultPageKeys,'previous',sample(code,277))).toEqual({error:'volume'})
    }
    expect(bindPageKey(defaultPageKeys,'next',sample(0))).toEqual({error:'unsupported'})
  })

  it('can learn an unknown local scan, a vendor code, D-pad and a function key',()=>{
    for (const [code,scan,expected] of [[0,123,-123],[512,654,512],[21,94,21],[137,0,137]]) {
      expect(bindPageKey(defaultPageKeys,'previous',sample(code,scan))).toEqual({
        settings:{...defaultPageKeys,previousKey:expected},
      })
    }
    expect(pageKeyLabel(-123)).toBe('Scan #123')
    expect(pageKeyLabel(512)).toBe('Key #512')
    expect(pageKeyLabel(21)).toContain('←')
    expect(pageKeyLabel(137)).toBe('F7')
  })

  it('reverses automatic pairs and exchanges explicitly occupied slots',()=>{
    expect(bindPageKey(defaultPageKeys,'next',sample(92))).toEqual({
      settings:{...defaultPageKeys,previousKey:93,nextKey:92},
    })
    expect(bindPageKey({...defaultPageKeys,previousKey:-147,nextKey:413},'previous',sample(413)))
      .toMatchObject({settings:{previousKey:413,nextKey:-147}})
  })

  it('leaves desktop and unlearned D-pad keyboard shortcuts alone, but blocks duplicate Android page turns',()=>{
    const key = (key:string)=>allowDomPageKey({key} as KeyboardEvent)
    expect(key('PageDown')).toBe(true)
    vi.stubGlobal('window',{Capacitor:{getPlatform:()=>'android',PluginHeaders:[{name:'ReaderPageKeys'}]}})
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({...defaultPageKeys,previousKey:21})})
    expect(key('PageDown')).toBe(false)
    expect(key('ArrowLeft')).toBe(false)
    expect(key('ArrowRight')).toBe(true)
    expect(key('ArrowUp')).toBe(true)
    expect(key(']')).toBe(true)
  })
})

type Handler = Parameters<PageKeysBridge['addListener']>[1]
const setup = () => {
  const remove = vi.fn(async()=>{})
  let callback:Handler = ()=>{}
  let session = -1
  const bridge:PageKeysBridge = {
    addListener:vi.fn(async(_event, cb)=>{callback=cb; return {remove}}),
    activate:vi.fn(async(options)=>{session=options.session}),
    deactivate:vi.fn(async()=>{}),
  }
  return {bridge,remove,emit:(data:Parameters<Handler>[0])=>callback(data),id:()=>session}
}

describe('Capacitor subscription lifetime',()=>{
  it('does not resolve an Android proxy as a thenable',async()=>{
    const {bridge} = setup()
    const then = vi.fn(()=>{throw Error('unexpected plugin method')})
    const proxy = new Proxy(bridge,{get:(obj,key)=>key==='then'?then:Reflect.get(obj,key)})
    const safe = await Promise.resolve(pageKeysFacade(proxy))
    await safe.deactivate({session:1})
    expect(bridge.deactivate).toHaveBeenCalledWith({session:1})
    expect(then).not.toHaveBeenCalled()
  })

  it('accepts fresh sequential events only within the active document',async()=>{
    const {bridge,emit,id,remove} = setup()
    const turn = vi.fn()
    const stop = listenPageKeys({learn:false,settings:defaultPageKeys,turn}, async()=>bridge)
    await vi.waitFor(()=>expect(id()).toBeGreaterThan(0))
    const session = id()
    emit({session:session-1,sequence:1,step:1})
    emit({session,sequence:2,step:1})
    emit({session,sequence:2,step:1})
    emit({session,sequence:1,step:1})
    emit({session,sequence:3,step:-1})
    stop()
    stop()
    emit({session,sequence:4,step:1})
    expect(turn.mock.calls).toEqual([[1],[-1]])
    expect(remove).toHaveBeenCalledTimes(1)
    expect(bridge.deactivate).toHaveBeenCalledTimes(1)
    expect(bridge.deactivate).toHaveBeenCalledWith({session})
  })

  it('ends a learning session after the first detection without navigating',async()=>{
    const {bridge,emit,id,remove} = setup()
    const turn = vi.fn(), capture = vi.fn()
    const stop = listenPageKeys({learn:true,settings:defaultPageKeys,turn,capture},async()=>bridge)
    await vi.waitFor(()=>expect(id()).toBeGreaterThan(0))
    emit({session:id(),sequence:1,step:1})
    emit({session:id(),sequence:2,...sample(0,166)})
    emit({session:id(),sequence:3,...sample(93)})
    stop()
    expect(capture.mock.calls).toEqual([[sample(0,166)]])
    expect(turn).not.toHaveBeenCalled()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('removes a listener that resolves after cancellation without activating',async()=>{
    const {bridge,remove} = setup()
    let resolve!:(listener:{remove:typeof remove})=>void
    bridge.addListener = vi.fn(()=>new Promise(done=>{resolve=done}))
    const stop = listenPageKeys({learn:false,settings:defaultPageKeys},async()=>bridge)
    await vi.waitFor(()=>expect(resolve).toBeTypeOf('function'))
    stop()
    resolve({remove})
    await vi.waitFor(()=>expect(remove).toHaveBeenCalledOnce())
    expect(bridge.activate).not.toHaveBeenCalled()
    expect(bridge.deactivate).not.toHaveBeenCalled()
  })

  it('fails closed if activation rejects and releases the listener',async()=>{
    const {bridge,remove} = setup()
    bridge.activate = async()=>{throw Error('unavailable')}
    const unavailable = vi.fn()
    const stop = listenPageKeys({learn:true,settings:defaultPageKeys,unavailable},async()=>bridge)
    await vi.waitFor(()=>expect(unavailable).toHaveBeenCalledOnce())
    expect(remove).toHaveBeenCalledOnce()
    stop()
  })
})
