import type {Meta} from '../core/model'
import {isDjvuHeader} from '../core/signatures'
import {annotationBytes} from './metadata-bzz'

export const maxDocumentBytes = 128 * 1024 * 1024
const maxChunkBytes = 256 * 1024
const tags = new Map<string, keyof Pick<Meta,'title'|'author'|'language'|'date'|'publisher'|'description'>>([
  ['title','title'], ['author','author'], ['creator','author'], ['language','language'],
  ['date','date'], ['year','date'], ['publisher','publisher'], ['subject','description'],
])
const decode = new TextDecoder()

/** DjVu quoted strings may contain escaped, octal-encoded UTF-8 bytes. */
function readQuoted(value:string) {
  const raw = new TextEncoder().encode(value.slice(1,-1))
  let p = 0
  for(let i=0; i<raw.length; i++) {
    if(raw[i] !== 92) {raw[p++] = raw[i]; continue}
    const ch = raw[++i]
    if(ch >= 48 && ch <= 55) {
      let code = ch - 48
      for(let j=1; j<3 && raw[i+1]>=48 && raw[i+1]<=55; j++) code = code*8 + raw[++i] - 48
      raw[p++] = code
    } else raw[p++] = ch===110 || ch===114 || ch===116 ? 32 : ch
  }
  return decode.decode(raw.subarray(0,p)).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').trim()
}

/** Only read literal name/value leaves under (metadata ...). No evaluation,
 * link resolution, annotation actions, or HTML in this parser. */
export function metadataFromAnnotation(data:Uint8Array):Meta {
  if(data.length > maxChunkBytes) return {}
  const tokens = decode.decode(data).match(/\(|\)|"(?:[^"\\]|\\.)*"|[^\s()"]+/gs) || []
  const meta:Meta = {}
  let depth = 0, metadata = false
  for(let i=0; i<tokens.length; i++){
    if(tokens[i] === '(') {
      depth++
      if(depth === 1) metadata = tokens[i+1]?.toLowerCase() === 'metadata'
      if(!metadata || depth !== 2) continue
      const key = tags.get(tokens[i+1]?.toLowerCase())
      const value = tokens[i+2]
      if(!key || !value?.startsWith('"') || tokens[i+3] !== ')') continue
      const text = readQuoted(value).slice(0,key==='description'?2500:250)
      if(text && !meta[key]) meta[key] = text
    } else if(tokens[i] === ')') {
      if(--depth < 0) break
    }
  }
  return meta
}

type Read = (position:number,count:number)=>Promise<Uint8Array>
const number = (a:Uint8Array,i=0) => new DataView(a.buffer,a.byteOffset,a.byteLength).getUint32(i)
const four = (a:Uint8Array,i=0) => String.fromCharCode(...a.subarray(i,i+4))

export function localSource(file:Blob):Read {
  if(file.size > maxDocumentBytes) throw Error('tooLarge')
  return async (position,count) => {
    if(!Number.isSafeInteger(position) || !Number.isSafeInteger(count) || position<0 || count<0 ||
       position + count > file.size) throw Error('DJVU_TRUNCATED')
    const bytes = new Uint8Array(await file.slice(position,position+count).arrayBuffer())
    if(bytes.length !== count) throw Error('DJVU_TRUNCATED')
    return bytes
  }
}

/** Read small IFF headers and skip raster payloads, even on large files.
 * Shared dictionary annotations or those on the first page are candidates.
 * Optional corrupt/huge annotations do not block viewing a valid scan. */
export async function inspectContainer(size:number, read:Read):Promise<Meta> {
  if(size > maxDocumentBytes) throw Error('tooLarge')
  if(size < 28) throw Error('DJVU_INVALID')
  const head = await read(0,28)
  const end = number(head,8) + 12
  if(!isDjvuHeader(head) || end > size || end < 28) throw Error('DJVU_INVALID')
  const single = four(head,12) === 'DJVU'
  if(!single) {
    if(four(head,16) !== 'DIRM' || number(head,20)<3 || number(head,20)+24 > end) throw Error('DJVU_INVALID')
    if(!(head[24] & 128)) throw Error('DJVU_INDIRECT')
  }
  const result:Meta = {}
  let budget = 80, annotations = 0, firstPage = true
  async function visit(start:number,stop:number,container:boolean):Promise<void>{
    for(let offset=start; offset+8<=stop && --budget>=0;) {
      const chunk = await read(offset,8)
      const kind = four(chunk), length = number(chunk,4), data = offset+8
      if(data+length > stop) break
      if(container && kind==='FORM' && length>=4) {
        const form = four(await read(data,4))
        if(form==='DJVI' || (firstPage && form==='DJVU')) {
          if(form==='DJVU') firstPage = false
          await visit(data+4,data+length,false)
        } else if(!firstPage && form==='DJVU') break
      } else if((kind==='ANTa'||kind==='ANTz') && length<=maxChunkBytes && annotations++ < 4) {
        const bytes = await read(data,length)
        try {
          const fields = metadataFromAnnotation(kind==='ANTz' ? annotationBytes(bytes) : bytes)
          for(const key of tags.values()) if(fields[key] && !result[key]) result[key] = fields[key]
        } catch { /* optional annotations are independent of page rendering */ }
      }
      offset = data+length+(length&1)
    }
  }
  await visit(16,end,!single)
  return result
}
