import { inflateSync } from 'fflate'
import { check, fail, limit, MiB } from './limits'
import { decode } from './encoding'

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  return crc >>> 0
})

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 0xff]
  return (~crc) >>> 0
}

interface Entry {
  method: number
  compressed: number
  size: number
  crc: number
  start: number
}

/**
 * Bounded ZIP subset for EPUB, FB2.ZIP and DOCX. Never expands a whole archive.
 * No filename is used as a filesystem path, URL, or object property.
 */
export class Archive {
  private index = new Map<string, Entry>()
  private spent = 0
  private constructor(private bytes: Uint8Array) {
    const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const u16 = (at: number) => file.getUint16(at, true)
    const u32 = (at: number) => file.getUint32(at, true)
    const utf8 = new TextDecoder('utf-8', { fatal: true })

    const decodeName = (name: Uint8Array, flags: number) => {
      try { return utf8.decode(name) }
      catch {
        // Many older Russian FB2.ZIP tools wrote DOS code-page names.
        check(!(flags & 0x800))
        return new TextDecoder('ibm866').decode(name)
      }
    }

    // Search back over the ZIP comment for the exact terminal directory record.
    let end = bytes.length - 22
    const earliest = Math.max(0, end - 65535)
    while (end >= earliest && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--
    check(end >= earliest && u16(end + 4) === 0 && u16(end + 6) === 0)
    const count = u16(end + 10)
    check(count > 0 && count === u16(end + 8))
    check(count <= limit.entries, 'tooLarge')
    const directory = u32(end + 16)
    check(directory + u32(end + 12) === end)
    let cursor = directory, total = 0
    const ranges: [number, number][] = []
    for (let i = 0; i < count; i++) {
      check(cursor + 46 <= end && u32(cursor) === 0x02014b50)
      const flags = u16(cursor + 8)
      const method = u16(cursor + 10)
      check(!(flags & 0x41), 'protected')
      check((method === 0 || method === 8) && !u16(cursor + 34), 'unsupported')
      const compressed = u32(cursor + 20), size = u32(cursor + 24), crc = u32(cursor + 16)
      total += size
      check(total <= limit.archive && size <= Math.max(MiB, compressed * 300), 'tooLarge')
      if (!method) check(compressed === size)
      const nameSize = u16(cursor + 28)
      check(nameSize > 0 && nameSize <= 2048)
      const next = cursor + 46 + nameSize + u16(cursor + 30) + u16(cursor + 32)
      check(next <= end)
      const name = decodeName(bytes.subarray(cursor + 46, cursor + 46 + nameSize), flags)
      check(!this.index.has(name) && !/^[\/\\]|[\\:\x00-\x1f]|\/\//.test(name))
      check(!name.split('/').some(p => p === '..' || p === '.'))
      const local = u32(cursor + 42)
      check(local + 30 <= directory && u32(local) === 0x04034b50)
      check(u16(local + 6) === flags && u16(local + 8) === method && u16(local + 26) === nameSize)
      if (!(flags & 8)) check(u32(local + 14) === crc && u32(local + 18) === compressed && u32(local + 22) === size)
      const start = local + 30 + nameSize + u16(local + 28)
      check(start + compressed <= directory && decodeName(bytes.subarray(local + 30, local + 30 + nameSize), flags) === name)
      ranges.push([local, start + compressed])
      this.index.set(name, { start, method, compressed, size, crc })
      cursor = next
    }
    check(cursor === end)
    ranges.sort((a, b) => a[0] - b[0])
    for (let i = 1; i < ranges.length; ++i) check(ranges[i][0] >= ranges[i - 1][1])
  }

  static async open(file: Blob) {
    check(file.size <= limit.source, 'tooLarge')
    return new Archive(new Uint8Array(await file.arrayBuffer()))
  }
  names() { return [...this.index.keys()] }
  has(name: string) { return this.index.has(name) }
  size(name: string) { return this.index.get(name)?.size }
  read(name: string, cap = limit.markup) {
    const e = this.index.get(name)
    if (!e) fail('invalid')
    // Reused data must also be accounted for, not just unique archive entries.
    this.spent += e.size + e.compressed
    check(e.size <= cap && this.spent <= 3 * limit.archive, 'tooLarge')
    const source = this.bytes.subarray(e.start, e.start + e.compressed)
    const data = e.method === 0 ? source : inflateSync(source, { out: new Uint8Array(e.size + 1) })
    check(data.byteLength === e.size && crc32(data) === e.crc)
    return data
  }
  text(name: string, cap = limit.markup) { return decode(this.read(name, cap), true) }
}

// OCF/OPC paths are relative to the referring file. Never resolve external URLs.
export function pathFrom(base: string, ref: string): string | undefined {
  let raw: string
  try { raw = decodeURIComponent(ref.split(/[?#]/, 1)[0]) } catch { return }
  if (!raw) return base || undefined
  if (raw.length > 2048 || /^\/\/|[\\:\u0000-\u001f]/.test(raw)) return
  const parts = raw.startsWith('/') ? [] : base.split('/').slice(0, -1)
  for (const part of raw.split('/')) {
    if (part === '..') { if (!parts.length) return; parts.pop() }
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/') || undefined
}
