import type { BookFont } from '../core/model'
import { limit, MiB } from './limits'
import { pathFrom, type Archive } from './zip'

// Only this vocabulary crosses the parser/UI boundary: the alias is generated,
// never the family name, path, descriptor source or @font-face rule from EPUB.
function familyName(raw: string) {
  return raw.split(',', 1)[0].trim().replace(/^['"]|['"]$/g, '').trim().toLowerCase().slice(0,96)
}

function validFont(bytes: Uint8Array) {
  if (bytes.length < 44) return false
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const signature = v.getUint32(0)
  if (signature === 0x774f4646 || signature === 0x774f4632) {
    return v.getUint32(8) === bytes.length && v.getUint32(16) <= 12 * MiB
  }
  if (signature !== 0x00010000 && signature !== 0x4f54544f) return false
  const tables = v.getUint16(4)
  if (!tables || tables > 128 || 12 + 16 * tables > bytes.length) return false
  for (let i = 0; i < tables; i++) {
    const start = 12 + 16 * i
    if (v.getUint32(start+8) + v.getUint32(start+12) > bytes.length) return false
  }
  return true
}

export class EmbeddedFonts {
  readonly fonts: BookFont[] = []
  private names = new Map<string, string>()
  private seen = new Set<string>()
  private spent = 0
  constructor(private zip: Archive) {}

  load(css: string, base: string) {
    if (css.length > limit.css || this.fonts.length >= 8) return
    for (const block of css.matchAll(/@font-face\s*\{([^{}]*)\}/gi)) {
      const body = block[1]
      const family = familyName(body.match(/(?:^|;)\s*font-family\s*:\s*([^;]+)/i)?.[1] ?? '')
      if (!family) continue
      for (const url of body.matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi)) {
        const path = pathFrom(base, url[1])
        if (!path || !/\.(?:ttf|otf|woff2?)$/i.test(path) || this.seen.has(path)) continue
        this.seen.add(path)
        const size = this.zip.size(path)
        if (!size || size > 3 * MiB || this.spent + size > 8 * MiB) continue
        this.spent += size
        const bytes = this.zip.read(path, 3 * MiB)
        if (!validFont(bytes)) continue
        const alias = this.names.get(family) || 'URBook' + (this.names.size + 1)
        this.names.set(family, alias)
        this.fonts.push({
          alias, bytes: bytes.slice(),
          weight: /(?:^|;)\s*font-weight\s*:\s*(?:bold|[6-9]00)\b/i.test(body) ? 'bold' : 'normal',
          style: /(?:^|;)\s*font-style\s*:\s*(?:italic|oblique)\b/i.test(body) ? 'italic' : 'normal'
        })
        if (this.fonts.length >= 8) return
        break
      }
    }
  }

  resolve(family: string) { return this.names.get(familyName(family)) }
}
