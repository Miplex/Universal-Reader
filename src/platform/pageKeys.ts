import type {PluginListenerHandle} from '@capacitor/core'
import {useLayoutEffect, useRef, useState} from 'react'
import {useBackLayer} from './back'

export type PageKeySettings = {
  sideButtons:boolean
  volumeButtons:boolean
  /** null = automatic. Negative tokens stand for device-local scans of KEYCODE_UNKNOWN only. */
  previousKey:number|null
  nextKey:number|null
}
export type KeyDetection = {keyCode:number; scanCode:number; name:string}
type Direction = 'previous'|'next'
type KeyError = 'unsupported'|'volume'|'timeout'|'unavailable'|'storage'
type Step = 1|-1

export const defaultPageKeys: Readonly<PageKeySettings> = {
  sideButtons:true, volumeButtons:false, previousKey:null, nextKey:null,
}
const storageKey = 'ur.page-keys.v1'
const pairs = [[92,93], [260,261]]
const labels:Record<number,string> = {
  92:'Page Up',93:'Page Down',21:'D-pad ←',22:'D-pad →',19:'D-pad ↑',20:'D-pad ↓',
  260:'NAVIGATE_PREVIOUS',261:'NAVIGATE_NEXT',
}
export function pageKeyLabel(code:number) {
  if (code < 0) return 'Scan #' + (-code)
  if (code >= 131 && code <= 142) return 'F' + (code - 130)
  return labels[code] ? labels[code] + ' · ' + code : 'Key #' + code
}

// Match PageKeyRouter. A stored mapping cannot convert Back, volume, ordinary
// characters or other Android system controls to side keys.
function sideBinding(value:unknown):number|null {
  if (typeof value !== 'number' || !Number.isInteger(value) || Math.abs(value) > 65535) return null
  return value < 0 || value > 337 || (value >= 131 && value <= 142) || labels[value] ? value : null
}

export function normalizePageKeys(value:unknown):PageKeySettings {
  const item = value && typeof value === 'object' ? value as Partial<PageKeySettings> : {}
  const previousKey = sideBinding(item.previousKey)
  const nextKey = sideBinding(item.nextKey)
  return {
    sideButtons:item.sideButtons !== false, volumeButtons:item.volumeButtons === true,
    previousKey, nextKey:nextKey === previousKey ? null : nextKey,
  }
}

let sessionSettings:PageKeySettings|undefined
export function readPageKeys():PageKeySettings {
  if (sessionSettings) return sessionSettings
  try { return normalizePageKeys(JSON.parse(localStorage.getItem(storageKey) || '{}')) }
  catch { return {...defaultPageKeys} }
}

export function bindPageKey(current:PageKeySettings, direction:Direction, detected:KeyDetection):
  {settings:PageKeySettings} | {error:'volume'|'unsupported'} {
  const {keyCode,scanCode} = detected
  if (keyCode === 24 || keyCode === 25) return {error:'volume'}
  if (!Number.isInteger(keyCode) || keyCode < 0) return {error:'unsupported'}
  const binding = sideBinding(keyCode || (scanCode > 0 ? -scanCode : 0))
  if (binding == null) return {error:'unsupported'}
  const target = direction === 'previous' ? 'previousKey' : 'nextKey'
  const other = direction === 'previous' ? 'nextKey' : 'previousKey'
  const result = {...current, [target]:binding}
  // Learning the opposite automatic key should reverse the pair rather than
  // disable one direction. Explicit collisions swap the previous assignment.
  const pair = pairs.find(pair => pair.includes(binding))
  if (current[other] === binding) {
    result[other] = current[target] ?? pair?.find(code=>code !== binding) ?? null
  } else if (current[other] == null && pair?.[direction === 'previous' ? 1 : 0] === binding) {
    result[other] = pair[direction === 'previous' ? 0 : 1]
  }
  return {settings:normalizePageKeys(result)}
}

const plugin = 'ReaderPageKeys'
export function hasPageKeys():boolean {
  try {
    const cap = (window as Window & {Capacitor?:{
      getPlatform?():string; isPluginAvailable?(name:string):boolean; PluginHeaders?:{name:string}[]
    }}).Capacitor
    return cap?.getPlatform?.() === 'android' &&
      !!(cap.isPluginAvailable?.(plugin) || cap.PluginHeaders?.some(p=>p.name===plugin))
  } catch { return false }
}

/** Android's activity handles the matching codes before WebView. Any that
 * fall through were not mapped (or are repeats of an out-of-reader press).
 * Desktop/PWA shortcuts and other keyboard commands are left intact.
 */
export function allowDomPageKey(e:KeyboardEvent) {
  if (!hasPageKeys()) return true
  if (e.key === 'PageUp' || e.key === 'PageDown') return false
  const arrow = e.key === 'ArrowLeft' ? 21 : e.key === 'ArrowRight' ? 22 : 0
  if (!arrow) return true
  // Unassigned D-pad arrows remain ordinary RTL-aware keyboard shortcuts.
  const {previousKey,nextKey} = readPageKeys()
  return arrow !== previousKey && arrow !== nextKey
}

type KeySignal = {session:number;sequence:number} & ({step:Step}|KeyDetection)
type Session = {session:number;learn:boolean} & PageKeySettings
export interface PageKeysBridge {
  addListener(name:'pageKey', callback:(signal:KeySignal)=>void):Promise<PluginListenerHandle>
  activate(options:Session):Promise<void>
  deactivate(options:{session:number}):Promise<void>
}
let registered:PageKeysBridge|undefined
export function pageKeysFacade(proxy:PageKeysBridge):PageKeysBridge {
  // A Capacitor Proxy exposes arbitrary method names, including "then".
  // Resolving a Promise with that proxy would invoke a nonexistent plugin
  // method and leave activation pending. Only return a plain object here.
  return {
    addListener:(name, callback)=>proxy.addListener(name, callback),
    activate:options=>proxy.activate(options),
    deactivate:options=>proxy.deactivate(options),
  }
}
async function bridge() {
  const {registerPlugin} = await import('@capacitor/core')
  return registered ??= pageKeysFacade(registerPlugin<PageKeysBridge>(plugin))
}

let nextSession = 0
type Subscription = {
  learn:boolean; settings:PageKeySettings
  turn?:(step:Step)=>void; capture?:(key:KeyDetection)=>void; unavailable?:()=>void
}

/** No retained events or shared document identity. During a quick close /
 * reopen, a late remove may retire only its own native session. */
export function listenPageKeys(options:Subscription, load:()=>Promise<PageKeysBridge> = bridge) {
  const session = ++nextSession
  let live = true, sequence = 0
  let native:PageKeysBridge|undefined, listener:PluginListenerHandle|undefined
  const stop = () => {
    live = false
    if (native) void native.deactivate({session}).catch(()=>{})
    if (listener) void listener.remove().catch(()=>{})
    native = undefined
    listener = undefined
  }
  void (async()=>{
    const source = await load()
    if (!live) return
    const attached = await source.addListener('pageKey', signal=>{
      if (!live || !signal || signal.session !== session ||
          !Number.isSafeInteger(signal.sequence) || signal.sequence <= sequence) return
      sequence = signal.sequence
      if ('step' in signal) {
        if (!options.learn && (signal.step===1 || signal.step===-1)) options.turn?.(signal.step)
      } else if (options.learn && Number.isSafeInteger(signal.keyCode) &&
                 Number.isSafeInteger(signal.scanCode) && typeof signal.name === 'string') {
        stop()
        options.capture?.({keyCode:signal.keyCode, scanCode:signal.scanCode, name:signal.name.slice(0,80)})
      }
    })
    if (!live) return attached.remove()
    listener = attached
    native = source
    await source.activate({...options.settings, session, learn:options.learn})
  })().catch(()=>{
    if (!live) return
    stop()
    options.unavailable?.()
  })
  return stop
}

export function readingWindow() {
  return !document.hidden && document.hasFocus() &&
    !document.activeElement?.closest('input,textarea,select,[contenteditable]:not([contenteditable=false]),[role=textbox],[role=slider]') &&
    !document.querySelector('dialog[open],[aria-modal=true]') &&
    document.getSelection()?.isCollapsed !== false
}

export function usePageKeys(active:boolean, turn:(step:Step)=>boolean) {
  const latest = useRef(turn)
  useLayoutEffect(()=>{ latest.current = turn })
  useLayoutEffect(()=>{
    if (!active || !hasPageKeys()) return
    let release:(()=>void)|undefined
    const pause = ()=>{ release?.(); release = undefined }
    const sync = ()=>{
      if (!readingWindow()) return pause()
      release ??= listenPageKeys({
        learn:false, settings:readPageKeys(),
        turn:step=>{ if (readingWindow()) latest.current(step) },
      })
    }
    sync()
    document.addEventListener('visibilitychange',sync)
    document.addEventListener('focusin',sync)
    document.addEventListener('focusout',sync)
    document.addEventListener('selectionchange',sync)
    window.addEventListener('blur',pause)
    window.addEventListener('focus',sync)
    window.addEventListener('pagehide',pause)
    window.addEventListener('pageshow',sync)
    return ()=>{
      pause()
      document.removeEventListener('visibilitychange',sync)
      document.removeEventListener('focusin',sync)
      document.removeEventListener('focusout',sync)
      document.removeEventListener('selectionchange',sync)
      window.removeEventListener('blur',pause)
      window.removeEventListener('focus',sync)
      window.removeEventListener('pagehide',pause)
      window.removeEventListener('pageshow',sync)
    }
  },[active])
}

export function usePageKeySettings() {
  const native = hasPageKeys()
  const [settings,setSettings] = useState(readPageKeys)
  const [learning,setLearning] = useState<Direction|null>(null)
  const [detected,setDetected] = useState<KeyDetection|null>(null)
  const [error,setError] = useState<KeyError|null>(null)
  const cancel = ()=>setLearning(null)
  useBackLayer(!!learning,cancel,130)
  function update(patch:Partial<PageKeySettings>) {
    cancel()
    const value = normalizePageKeys({...settings,...patch})
    try {
      localStorage.setItem(storageKey,JSON.stringify(value))
      sessionSettings = undefined
      setError(null)
    } catch { sessionSettings = value; setError('storage') }
    setSettings(value)
  }
  function reset() {
    setDetected(null)
    update(defaultPageKeys)
  }
  function learn(direction:Direction) {
    setError(null)
    setDetected(null)
    if (!native) return setError('unavailable')
    setLearning(direction)
  }
  useLayoutEffect(()=>{
    if (!learning) return
    const stop = listenPageKeys({
      learn:true, settings,
      capture:key=>{
        setDetected(key)
        cancel()
        const result = bindPageKey(settings,learning,key)
        if ('error' in result) setError(result.error)
        else update(result.settings)
      },
      unavailable:()=>{ cancel(); setError('unavailable') },
    })
    const timeout = window.setTimeout(()=>{ cancel(); setError('timeout') },15_000)
    const dismiss = ()=>{ stop(); cancel() }
    window.addEventListener('blur', dismiss)
    document.addEventListener('visibilitychange', dismiss)
    return ()=>{
      stop()
      window.clearTimeout(timeout)
      window.removeEventListener('blur', dismiss)
      document.removeEventListener('visibilitychange', dismiss)
    }
  },[learning,settings])
  return {native,settings,update,reset,learning,learn,cancel,detected,error}
}
