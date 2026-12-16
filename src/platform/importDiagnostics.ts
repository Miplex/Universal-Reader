import {version, dependencies} from '../../package.json'
import type {ImportError} from '../storage'

// No raw errors, file objects, arbitrary URI/MIME strings or user agent in the log.
// A diagnostic failure must never fail an import (notably on a full/blocked store).
const codes = [
  'invalid','unsupported','tooLarge','protected','quota','failed','cancelled',
  'accessDenied','unreadable','storageUnavailable','interrupted','pdfFailed'
] as const satisfies readonly ImportError[]
const byName = new Map<string,ImportError>([
  ['QuotaExceededError','quota'],['NotReadableError','unreadable'],['NotFoundError','unreadable'],
  ['NotAllowedError','accessDenied'],['SecurityError','accessDenied'],['AbortError','interrupted'],
  ['InvalidStateError','storageUnavailable'],['DataCloneError','storageUnavailable'],
  ['NotSupportedError','storageUnavailable'],['VersionError','storageUnavailable']
])
const stages = ['picker','selected','copying','reading','storage','opening','retry','cover',
  'waiting','validating','importing','processing','duplicate','ready','failed','cancelled','skipped'] as const
const backends = ['indexedDB','idb-blob','idb-chunks','unavailable','cache','memory','none'] as const
const pickers = ['web','saf','resume','drop'] as const
const schemes = ['content','file','blob','none'] as const
const mimeTypes = [
  'application/pdf','application/x-pdf','text/pdf','application/octet-stream','application/epub+zip',
  'application/zip','application/x-zip-compressed','application/x-fictionbook+xml','application/fb2+xml',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/x-mobipocket-ebook',
  'application/rtf','image/vnd.djvu','image/x-djvu','application/x-djvu','application/djvu',
  'text/plain','text/html','text/markdown','text/rtf','application/xml','text/xml','other'
] as const
const names = ['Error','TypeError','RangeError','SyntaxError','ReferenceError','DOMException',
  'Failure','TransactionInactiveError','UnknownError','DataError','ConstraintError','TimeoutError','NetworkError',
  'InvalidPDFException','PasswordException','MissingPDFException','NativeImportError',
  'IOException','FileNotFoundException','SecurityException','ActivityNotFoundException','OperationCanceledException',
  'IllegalStateException','IllegalArgumentException','ErrnoException',...byName.keys()]
const messages = [...codes,'picker','access','empty','incomplete','read','transfer','busy','redacted']
const allowable = <T extends string>(values:readonly T[],value:unknown)=>values.find(x=>x===value)
const nonnegative = (x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0 ? x : undefined
function fields(error:unknown) {
  try {
    if (typeof error==='string') return {message:error}
    if (error&&typeof error==='object') {
      const {name,message,stack,code}=error as Record<string,unknown>
      return {name,message,stack,code}
    }
  } catch { /* A provider's exception getter may throw. */ }
  return {}
}
export function importErrorCode(error:unknown,fallback:ImportError='failed'):ImportError {
  const {name,message,code}=fields(error)
  if (name==='SecurityError'&&fallback==='storageUnavailable') return fallback
  return (typeof name==='string'&&byName.get(name))||allowable(codes,code)||allowable(codes,message)||fallback
}

const key='ur.import-diagnostics.v1'
const maxOps=24, maxStages=16
type Stage=typeof stages[number]
type Backend=typeof backends[number]
type Picker=typeof pickers[number]
type Scheme=typeof schemes[number]
type Fault={name:string;message:string;stack:string[]}
type Step={stage:Stage;elapsedMs:number;backend?:Backend;code?:ImportError;exception?:Fault}
interface Operation {
  id:string; picker?:Picker; scheme?:Scheme; mime?:string; size?:number
  backend?:Backend; durationMs:number; stages:Step[]
}
export interface ImportFacts {
  picker?:Picker; scheme?:string; mime?:string|null; size?:number|null
  backend?:Backend; error?:unknown; code?:ImportError
}
type Device={manufacturer?:string;model?:string;android?:string;sdk?:number;webview?:string;chromium?:string}
type StorageInfo={indexedDB?:boolean;blob?:boolean;arrayBuffer?:boolean;opfs?:boolean;persisted?:boolean|null;backend?:Backend;error?:string}

function safeMime(value:unknown) {
  if (typeof value!=='string' || !value.trim()) return undefined
  return allowable(mimeTypes,value.slice(0,128).split(';',1)[0].trim().toLowerCase())??'other'
}
// Retain source coordinates and only known local module labels. Release chunks
// are grouped as "bundle", never copy dynamic names, hosts, paths or queries.
const coordinate=/^(?:(?:ImportStream|ReaderImportPlugin):\d{1,8}|(?:ImportQueue|Library|nativeImport|load|index|bundle|worker|importDiagnostics):\d{1,8}:\d{1,8})$/
function stackFrames(stack:unknown) {
  if (typeof stack!=='string') return []
  const frames:string[]=[]
  for (const row of stack.slice(0,8192).split('\n').slice(1,17)) {
    const match=row.match(/\/(ImportQueue|Library|nativeImport|load|index|importDiagnostics)\.tsx?(?:\?[^\s:]*)?:(\d{1,8}:\d{1,8})\)?\s*$/)
    const compiled=row.match(/\/assets\/[\w.-]+\.(?:m?js):([0-9]{1,8}:[0-9]{1,8})\)?\s*$/)
    const native=row.match(/^\s*at app\.universalreader\.reader\.(ImportStream|ReaderImportPlugin)(?:\$Session)?\.[\w$]+\(\1\.java:(\d{1,8})\)\s*$/)
    if (native) frames.push(native[1]+':'+native[2])
    else if (match) frames.push(match[1]+':'+match[2])
    else if (compiled) frames.push('bundle:'+compiled[1])
    if (frames.length===6) break
  }
  return frames
}
function fault(error:unknown,code?:ImportError):Fault {
  const e=fields(error)
  return {name:allowable(names,e.name)??'Error',
    message:allowable(messages,e.message)??allowable(messages,e.code)??code??'redacted',
    stack:stackFrames(e.stack)}
}

// Reject corrupted or injected entries on reload; never spread persisted data.
function decode(value:unknown):Operation|undefined {
  if (!value || typeof value!=='object') return
  const o=value as Operation
  if (typeof o.id!=='string'||!/^[0-9a-f]{32}$/.test(o.id)||!Array.isArray(o.stages)) return
  const clean:Step[]=[]
  for (const s of o.stages.slice(-maxStages)) {
    const stage=allowable(stages,s?.stage)
    if (!stage) continue
    const ex=s.exception
    clean.push({stage,elapsedMs:nonnegative(s.elapsedMs)??0,backend:allowable(backends,s.backend),code:allowable(codes,s.code),
      exception:ex?{name:allowable(names,ex.name)??'Error',message:allowable(messages,ex.message)??'redacted',
        stack:Array.isArray(ex.stack)?ex.stack.slice(0,6).filter(x=>typeof x==='string'&&coordinate.test(x)):[]}:undefined})
  }
  if (!clean.length) return
  return {id:o.id,picker:allowable(pickers,o.picker),scheme:allowable(schemes,o.scheme),
    mime:safeMime(o.mime),size:nonnegative(o.size),backend:allowable(backends,o.backend),
    durationMs:nonnegative(o.durationMs)??0,stages:clean}
}
const log=new Map<string,Operation>()
const starts=new Map<string,number>()
const listeners=new Set<()=>void>()
let revision=0
let loaded=false
let pending:ReturnType<typeof setTimeout>|undefined
function load() {
  if (loaded) return
  loaded=true
  try {
    const text=globalThis.localStorage?.getItem(key)
    if (!text || text.length>192*1024) return
    const entries:unknown=JSON.parse(text)
    if (Array.isArray(entries)) for (const entry of entries.slice(-maxOps)) {
      const o=decode(entry)
      if (o) log.set(o.id,o)
    }
  } catch { /* denied, corrupt or missing localStorage: use memory */ }
}
function changed() {
  revision++
  for (const fn of listeners) fn()
}
export function subscribeImports(fn:()=>void) {
  listeners.add(fn)
  return ()=>{listeners.delete(fn)}
}
export const diagnosticsRevision=()=>revision
export function flushImportLog() {
  if (pending===undefined) return
  clearTimeout(pending)
  pending=undefined
  try { globalThis.localStorage?.setItem(key,JSON.stringify([...log.values()])) } catch { /* memory only */ }
  changed()
}
if (typeof window!=='undefined') {
  window.addEventListener('pagehide',flushImportLog)
  if (typeof document!=='undefined') document.addEventListener('visibilitychange',()=>{if(document.hidden) flushImportLog()})
}
export function clearImportLog() {
  loaded=true
  clearTimeout(pending);pending=undefined
  starts.clear();log.clear()
  try { globalThis.localStorage?.removeItem(key) } catch { /* memory only */ }
  changed()
}
let counter=0
export function newImportId() {
  try { return Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join('') }
  catch {
    // Correlation token only, not an authentication credential.
    return [Date.now(),++counter,Math.floor(Math.random()*2**32)].map((x,i)=>x.toString(16).padStart(i?8:16,'0')).join('')
  }
}
export function traceImport(id:string,stage:Stage,facts:ImportFacts={}) {
  try {
    if (typeof id!=='string'||!/^[0-9a-f]{32}$/.test(id)||!allowable(stages,stage)) return
    load()
    const now=performance.now()
    if (!starts.has(id)) starts.set(id,now)
    const durationMs=Math.max(0,Math.round(now-starts.get(id)!))
    const op:Operation=log.get(id)??{id,durationMs,stages:[]}
    op.durationMs=durationMs
    op.picker=allowable(pickers,facts.picker)??op.picker
    op.scheme=allowable(schemes,facts.scheme)??op.scheme
    op.mime=safeMime(facts.mime)??op.mime
    op.size=nonnegative(facts.size)??op.size
    op.backend=allowable(backends,facts.backend)??op.backend
    const code=allowable(codes,facts.code)
    const step:Step={stage,elapsedMs:durationMs,backend:op.backend,code}
    if (facts.error!=null) step.exception=fault(facts.error,code)
    const last=op.stages[op.stages.length-1]
    if (last?.stage===stage&&!last.exception&&!last.code&&!step.exception&&!step.code&&last.backend===step.backend) {
      // Repeat notifications must not change the measured start of a stage.
      step.elapsedMs=last.elapsedMs
      op.stages.pop()
    }
    op.stages.push(step)
    if (op.stages.length>maxStages) op.stages.shift()
    log.delete(id);log.set(id,op)
    while (log.size>maxOps) {
      const first=log.keys().next().value!
      log.delete(first);starts.delete(first)
    }
    // Coalesce a burst of small files; never write per byte/chunk.
    pending??=setTimeout(flushImportLog,80)
  } catch { /* Logging is optional, importing is not. */ }
}
let device:Device={}
export function setImportDevice(info:Device) {
  const model=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9 _()+-]{0,62}$/.test(s)?s:undefined
  const number=(s:unknown)=>typeof s==='string'&&/^\d{1,6}(?:\.\d{1,6}){0,4}$/.test(s)?s:undefined
  device={manufacturer:model(info.manufacturer),model:model(info.model),android:number(info.android),
    sdk:nonnegative(info.sdk),webview:number(info.webview),chromium:number(info.chromium)}
}
export function importReport(storage:StorageInfo={}) {
  load()
  const ua=globalThis.navigator?.userAgent?.slice(0,512)??''
  const chromium=ua.match(/\b(?:Chrome|Chromium|HeadlessChrome)\/(\d{1,6}(?:\.\d{1,6}){0,4})\b/)?.[1]
  const bool=(x:unknown)=>typeof x==='boolean'?x:null
  return {
    schema:1,version,
    device:{manufacturer:device.manufacturer??null,model:device.model??null,android:device.android??null,
      sdk:device.sdk??null,webview:device.webview??null,chromium:device.chromium??chromium??null,
      capacitor:dependencies['@capacitor/core']},
    storage:{indexedDB:bool(storage.indexedDB),blob:bool(storage.blob),arrayBuffer:bool(storage.arrayBuffer),
      opfs:bool(storage.opfs),persisted:bool(storage.persisted),backend:allowable(backends,storage.backend)??null,
      error:allowable(names,storage.error)??null},
    operations:[...log.values()].map(entry=>{
      const op=decode(entry)!
      const start=op.stages.find(s=>s.stage==='processing')
      // Time since file processing started excludes the user's picker dwell time.
      return {...op,processingMs:start?Math.max(0,op.durationMs-start.elapsedMs):null}
    })
  }
}
