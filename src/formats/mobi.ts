import { check, limit } from './limits'
import type { Meta } from '../core/model'
import { Pictures } from './images'
import { attr } from './markup'
import { readHtml } from './html'

/** PalmDOC byte stream, bounded both to the record and declared document length. */
function expand(input: Uint8Array, max: number) {
  let written = 0
  const result = new Uint8Array(max)
  function put(b: number) {
    check(written < max)
    result[written++] = b
  }
  for (let i = 0; i < input.length;) {
    const c = input[i++]
    if (c === 0 || (c >= 9 && c < 128)) put(c)
    else if (c < 9) {
      check(i + c <= input.length)
      for (let n = 0; n < c; n++) put(input[i++])
    } else if (c < 192) {
      check(i < input.length)
      const pair = ((c & 63) << 8) | input[i++]
      const back = pair >>> 3
      check(back > 0 && back <= written)
      for (let n = 0; n < 3 + (pair & 7); n++) put(result[written - back])
    } else { put(32); put(c ^ 128) }
  }
  return result.subarray(0,written)
}

function stripTrailing(bytes: Uint8Array, flags: number) {
  let end = bytes.length
  for (let bit = 2; bit <= 0x8000; bit *= 2) {
    if ((bit & flags) === 0) continue
    let count = 0, size = 0, stop = false
    while (count < 4 && count < end) {
      const part = bytes[end - 1 - count]
      size += (part & 127) * 128 ** count++
      if (part & 128) { stop = true; break }
    }
    check(stop && size >= count && size <= end)
    end -= size
  }
  if (flags & 1) end -= (bytes[end - 1] & 3) + 1
  check(end >= 0)
  return bytes.subarray(0,end)
}

export function readMobi(bytes: Uint8Array) {
  const f = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  check(bytes.length > 80 && f.getUint32(60) === 0x424f4f4b && f.getUint32(64) === 0x4d4f4249)
  const count = f.getUint16(76)
  check(count > 1 && 78 + count * 8 <= bytes.length)
  const offsets = Array.from({length:count}, (_, i) => f.getUint32(78 + 8 * i))
  offsets.push(bytes.length)
  check(offsets[0] >= 78 + count * 8)
  for (let i = 0; i < count; i++) check(offsets[i] <= offsets[i + 1])
  const record = (i: number) => bytes.subarray(offsets[i],offsets[i + 1])
  const hdr = record(0)
  const header = new DataView(hdr.buffer,hdr.byteOffset,hdr.byteLength)
  check(header.getUint16(12) === 0, 'protected')
  check(header.getUint32(16) === 0x4d4f4249)
  const mode = header.getUint16(0), length = header.getUint32(4), n = header.getUint16(8)
  const version = header.getUint32(36), headerSize = header.getUint32(20), encoding = header.getUint32(28)
  check((mode === 1 || mode === 2) && version < 8 && (encoding === 65001 || encoding === 1252), 'unsupported')
  check(headerSize >= 80 && headerSize + 16 <= hdr.length && n > 0 && n < count)
  check(length <= limit.markup, 'tooLarge')
  const flags = headerSize >= 228 ? header.getUint16(242) : 0
  const body = new Uint8Array(length)
  let used = 0
  for (let i = 1; i <= n; i++) {
    const input = stripTrailing(record(i), flags)
    const text = mode === 2 ? expand(input, Math.min(length - used,65536)) : input
    check(used + text.length <= length)
    body.set(text, used); used += text.length
  }
  check(used === length)
  const decoder = new TextDecoder(encoding === 65001 ? 'utf-8' : 'windows-1252')
  const pos = header.getUint32(84), size = header.getUint32(88)
  const meta: Meta = {title:decoder.decode(hdr.subarray(pos,pos + Math.min(size,1024))).trim()}
  const pictures = new Pictures()
  const base = headerSize >= 96 ? header.getUint32(108) : count
  function image(index:number) {
    if (Number.isInteger(index) && index >= 0 && base > n && base + index < count)
      return pictures.add(String(index), () => record(base + index))
  }
  const ext = 16 + headerSize
  if (ext + 12 <= hdr.length && header.getUint32(ext) === 0x45585448) {
    const end = ext + header.getUint32(ext + 4), records = header.getUint32(ext + 8)
    check(end <= hdr.length)
    let p = ext + 12
    const fields = new Map<number,Exclude<keyof Meta,'pageCount'>>([[100,'author'],[101,'publisher'],[103,'description'],[106,'date'],[503,'title'],[524,'language']])
    for (let i = 0; i < records; ++i) {
      const id = header.getUint32(p), length = header.getUint32(p + 4)
      check(length >= 8 && p + length <= end)
      const field = fields.get(id)
      if (field) meta[field] = decoder.decode(hdr.subarray(p + 8, p + Math.min(length,4096))).trim()
      if (id === 201 && length === 12) meta.cover = image(header.getUint32(p + 8))
      p += length
    }
  }
  return readHtml(decoder.decode(body), meta, el => image(Number(attr(el,'recindex')) - 1))
}
