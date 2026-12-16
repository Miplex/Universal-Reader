import { exportAppearance, importAppearance, validateAppearance, validateBookTypography } from '../appearance/model'
import type { Appearance } from '../appearance/model'
import { dimensions } from '../formats/images'
import type { Lang } from '../core/model'
import { formats, importErrors, imageTypes, maxCoverSize, replaceLibrary, snapshot } from '.'
import type { Media, Snapshot } from '.'

/**
 * .uread v1: magic | uint32 LE | SHA256(JSON) | UTF-8 JSON | concatenated media.
 * A flat container avoids unbounded decompression. The manifest, metadata and
 * each 2 MiB chunk are checked before starting the single replacement transaction.
 * Hashes detect damage; a backup is neither encrypted nor authenticated.
 */
const magic = new TextEncoder().encode('UREAD01\n')
const prefix = magic.length + 4 + 32
const languages:Lang[] = ['en','ru','tr','ar']
const MAX_BYTES = 2 * 1024 * 1024 * 1024
const MAX_JSON = 16 * 1024 * 1024
const CHUNK = 2 * 1024 * 1024
type Descriptor = {id:string;type:string;size:number;sums:string[]}
interface Manifest extends Omit<Snapshot,'files'|'covers'> {
  version:1
  language: Lang
  appearance: Appearance
  files: Descriptor[]
  covers: Descriptor[]
}
interface Staged {library:Snapshot;lang:Lang;appearance:Appearance}
function assert(ok:unknown): asserts ok {
  if (!ok) throw new Error('corrupt')
}
function limit(size:number,max:number) {
  if (size > max) throw new Error('tooLarge')
}
async function digest(data:ArrayBuffer) {
  if (!globalThis.crypto?.subtle) throw new Error('secure')
  return new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', data))
}
async function hashes(blob:Blob) {
  const sums:string[] = []
  for (let pos = 0; pos < blob.size; pos += CHUNK) {
    const bytes = await blob.slice(pos,pos+CHUNK).arrayBuffer()
    sums.push(Array.from(await digest(bytes),v=>v.toString(16).padStart(2,'0')).join(''))
  }
  return sums
}

const obj = (v:unknown): v is Record<string,unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const integer = (v:unknown) => Number.isSafeInteger(v) && (v as number) >= 0
const timestamp = (v:unknown) => integer(v) && (v as number) <= 8640000000000000
const text = (v:unknown,max=1024) => typeof v === 'string' && v.length <= max
function exact(data:unknown, keys:string[]) {
  return obj(data) && Object.keys(data).every(k=>keys.includes(k))
}
function locator(value:unknown) {
  return obj(value) && exact(value,['section','ratio','anchor']) && integer(value.section)
    && typeof value.ratio === 'number' && value.ratio >= 0 && value.ratio <= 1
    && (value.anchor === undefined || text(value.anchor,4096))
}
function ids(rows:Array<{id:string}>) {
  assert(Array.isArray(rows))
  const set = new Set<string>()
  for (const row of rows) {
    assert(obj(row) && typeof row.id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(row.id) && !set.has(row.id))
    set.add(row.id)
  }
  return set
}
function validate(m: Manifest, total:number) {
  assert(exact(m,['version','language','appearance','books','collections','annotations','visits','files','covers'])
    && m.version === 1 && languages.includes(m.language) && validateAppearance(m.appearance))
  const collections = ids(m.collections)
  const books = ids(m.books)
  ids(m.annotations)
  ids(m.visits)
  const files = ids(m.files)
  const covers = ids(m.covers)
  assert(files.size === books.size)
  let size = 0
  for (const media of [...m.files,...m.covers]) {
    assert(exact(media,['id','type','size','sums']) && books.has(media.id)
      && text(media.type,255) && /^[\x20-\x7e]*$/.test(media.type)
      && integer(media.size) && media.size > 0 && media.size <= total
      && Array.isArray(media.sums) && media.sums.length === Math.ceil(media.size/CHUNK)
      && media.sums.every(h=>typeof h==='string' && /^[a-f0-9]{64}$/.test(h)))
    size += media.size
  }
  assert(size === total)
  for (const cover of m.covers) assert(imageTypes.includes(cover.type) && cover.size <= maxCoverSize)
  for (const item of m.collections) assert(exact(item,['id','name']) && text(item.name,120) && item.name.trim())
  const sizes = new Map(m.files.map(f=>[f.id,f.size]))
  for (const book of m.books) {
    assert(exact(book,['id','name','size','format','meta','added','updated','lastOpened','favorite','collection','typography','progress','percent','hasCover','fileRevision','importStatus','importError'])
      && (book.fileRevision === undefined || typeof book.fileRevision==='string' && /^[a-f0-9]{32}$/.test(book.fileRevision))
      && (book.importStatus === undefined || !!book.fileRevision && ['processing','failed'].includes(book.importStatus))
      && (book.importStatus === 'failed' ? !!book.importError && importErrors.includes(book.importError) : book.importError === undefined)
      && text(book.name) && book.name && sizes.get(book.id) === book.size && formats.includes(book.format)
      && timestamp(book.added) && timestamp(book.updated) && (book.lastOpened === undefined || timestamp(book.lastOpened))
      && typeof book.favorite === 'boolean' && (book.collection === undefined || collections.has(book.collection))
      && (book.typography === undefined || validateBookTypography(book.typography))
      && (book.progress === undefined || locator(book.progress))
      && (book.percent === undefined || typeof book.percent === 'number' && book.percent >= 0 && book.percent <= 100)
      && (book.hasCover ?? false) === covers.has(book.id)
      && exact(book.meta,['title','author','publisher','language','date','description','pageCount'])
      && Object.entries(book.meta).every(([key,value])=>key==='pageCount' ? typeof value==='number' && integer(value) && value>0 : text(value,key==='description'?16384:1024)))
  }
  for (const a of m.annotations) assert(exact(a,['id','bookId','locator','kind','quote','note','created'])
    && books.has(a.bookId) && timestamp(a.created) && locator(a.locator)
    && ['note','highlight','bookmark'].includes(a.kind)
    && (a.quote === undefined || text(a.quote,100000)) && (a.note === undefined || text(a.note,100000)))
  for (const v of m.visits) assert(exact(v,['id','bookId','created']) && books.has(v.bookId) && timestamp(v.created))
}

export async function exportBackup():Promise<Blob> {
  const {files,covers,...rows} = await snapshot()
  const media = [...files,...covers].map(item=>item.data)
  const total = media.reduce((n,b)=>n+b.size,0)
  limit(total,MAX_BYTES)
  async function describe(items:Media[]) {
    const result:Descriptor[] = []
    for (const {id,data} of items) result.push({id,type:data.type,size:data.size,sums:await hashes(data)})
    return result
  }
  let language:Lang = 'en'
  try {
    const value = localStorage.getItem('ur.language') as Lang
    if (languages.includes(value)) language = value
  } catch { /* unavailable storage */ }
  const manifest:Manifest = {
    version:1,language,appearance:exportAppearance(),...rows,
    files:await describe(files),covers:await describe(covers)
  }
  // Validate the on-disk form, omitting optional properties set to undefined.
  const encoded = JSON.stringify(manifest)
  const json = new TextEncoder().encode(encoded)
  limit(json.byteLength,MAX_JSON)
  limit(prefix+json.byteLength+total,MAX_BYTES)
  validate(JSON.parse(encoded),total)
  const header = new Uint8Array(prefix)
  header.set(magic)
  new DataView(header.buffer).setUint32(magic.length,json.byteLength,true)
  header.set(await digest(json.buffer),magic.length+4)
  return new Blob([header,json,...media],{type:'application/octet-stream'})
}

export async function stageBackup(blob:Blob):Promise<Staged> {
  limit(blob.size,MAX_BYTES)
  assert(blob.size >= prefix)
  const head = new Uint8Array(await blob.slice(0,prefix).arrayBuffer())
  assert(magic.every((n,i)=>head[i]===n))
  const length = new DataView(head.buffer).getUint32(magic.length,true)
  limit(length,MAX_JSON)
  assert(length > 0 && length <= blob.size-prefix)
  let offset = prefix + length
  const raw = await blob.slice(prefix,offset).arrayBuffer()
  assert((await digest(raw)).every((n,i)=>head[magic.length+4+i]===n))
  let manifest:Manifest
  try { manifest = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw)) }
  catch { throw new Error('corrupt') }
  validate(manifest,blob.size-offset)
  async function unpack(items:Descriptor[]) {
    const result:Media[] = []
    for (const item of items) {
      const data = blob.slice(offset,offset+item.size,item.type)
      offset += item.size
      const sums = await hashes(data)
      assert(sums.length === item.sums.length && sums.every((h,i)=>h===item.sums[i]))
      result.push({id:item.id,data})
    }
    return result
  }
  const {books,annotations,collections,visits,appearance,language} = manifest
  const files = await unpack(manifest.files)
  const covers = await unpack(manifest.covers)
  // A checksum proves integrity, not provenance. Apply the same raster type
  // and pixel budget as on import before any cover reaches the browser.
  for (const {data} of covers) {
    const detected = dimensions(new Uint8Array(await data.arrayBuffer()))
    assert(detected && data.type==='image/'+detected[0])
  }
  return {library:{books,annotations,collections,visits,files,covers},appearance,lang:language}
}

export async function applyBackup(staged:Staged):Promise<boolean> {
  await replaceLibrary(staged.library)
  // Separate browser storage domains cannot share a transaction. A failed
  // preference write must not be confused with a failed library restore.
  if (!importAppearance(staged.appearance)) return false
  try { localStorage.setItem('ur.language', staged.lang); return true }
  catch { return false }
}
export async function restoreBackup(blob:Blob) {
  return applyBackup(await stageBackup(blob))
}
