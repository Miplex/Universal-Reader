import { limit } from './limits'

function header(data: Uint8Array): [string, number, number] | null {
  if (data.length < 24) return null
  const v = new DataView(data.buffer, data.byteOffset, data.length)
  if (v.getUint32(0) === 0x89504e47 && v.getUint32(4) === 0x0d0a1a0a && v.getUint32(12) === 0x49484452)
    return ['png', v.getUint32(16), v.getUint32(20)]
  const head = String.fromCharCode(...data.subarray(0, 16))
  if (/^GIF8[79]a/.test(head)) return ['gif', v.getUint16(6, true), v.getUint16(8, true)]
  if (head.startsWith('RIFF') && head.startsWith('WEBP', 8) && data.length >= 30) {
    if (head.endsWith('VP8X')) return ['webp', (v.getUint32(24, true) & 0xffffff) + 1, (v.getUint32(26, true) >>> 8) + 1]
    if (head.endsWith('VP8L')) return ['webp', (v.getUint32(21, true) & 0x3fff) + 1, ((v.getUint32(21, true) >>> 14) & 0x3fff) + 1]
    if (head.endsWith('VP8 ')) return ['webp', v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff]
  }
  if (v.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 9 < data.length && data[i] === 0xff;) {
      const type = data[i + 1]
      if (type === 0xff) { i++; continue }
      if (type === 0xda) break
      if (type >= 0xc0 && type <= 0xcf && type !== 0xc4 && type !== 0xc8 && type !== 0xcc)
        return ['jpeg', v.getUint16(i + 7), v.getUint16(i + 5)]
      const len = v.getUint16(i + 2)
      if (len < 2) break
      i += 2 + len
    }
  }
  return null
}

export function dimensions(data: Uint8Array): [string, number, number] | null {
  if (data.length > limit.image) return null
  const dim = header(data)
  if (!dim) return null
  const [, w, h] = dim
  if (!w || !h || w > 10000 || h > 10000 || w * h > 18_000_000) return null
  return dim
}

function base64(data: Uint8Array) {
  const parts = []
  for (let i = 0; i < data.length; i += 16384) parts.push(String.fromCharCode(...data.subarray(i, i + 16384)))
  return btoa(parts.join(''))
}

/** Permit only verified rasters within pixel and byte budgets; never pass through URLs. */
export class Pictures {
  private pool = new Map<string, string | undefined>()
  private spent = 0

  add(key: string, load: () => Uint8Array | undefined): string | undefined {
    if (this.spent >= limit.images) return
    if (!this.pool.has(key)) {
      this.pool.set(key, undefined)
      const data = load()
      if (!data || data.length > limit.image) return
      const dim = dimensions(data)
      if (!dim) return
      const [type] = dim
      this.pool.set(key, 'data:image/' + type + ';base64,' + base64(data))
    }
    const result = this.pool.get(key)
    this.spent += result?.length || 0
    if (this.spent <= limit.images) return result
  }
  fromBase64(key: string, value: string) {
    return this.add(key, () => {
      if (value.length > limit.image * 1.6) return
      try { return Uint8Array.from(atob(value), c => c.charCodeAt(0)) } catch { return }
    })
  }
  inline(url: string) {
    const match = /^data:image\/(?:png|jpeg|gif|webp);base64,/i.exec(url)
    if (match) return this.fromBase64(url, url.slice(match[0].length))
  }
}
