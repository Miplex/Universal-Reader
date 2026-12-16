import { check } from './limits'

function legacy(sample: Uint8Array) {
  const ru = new TextDecoder('windows-1251').decode(sample).toLowerCase()
  const ar = new TextDecoder('windows-1256').decode(sample)
  // Require real word-like runs (not isolated é, ñ and so on). When both
  // encodings look plausible, common letter pairs carry more information.
  const arabic = ar.match(/[\u0621-\u064a]{2,}/g)?.join(' ') || ''
  const cyrillic = ru.match(/[а-яё]{2,}/g)?.join(' ') || ''
  const arScore = arabic.length + 4 * (arabic.match(/ال|لا|لم|من|ما|في|عل|را|يا|ية|مر|حبا|اب|با|ات|نا/g)?.length || 0)
  const ruScore = cyrillic.length + 4 * (cyrillic.match(/ст|ро|пр|ве|ет|ив|ри|ов|ин|но|ко|не|то|ни|ли|ал|ра|та|ми|ир|во|чт|го|ен|ть|де|ий/g)?.length || 0)
  if (arScore >= 4 && arScore > ruScore) return 'windows-1256'
  if (ruScore >= 4) return 'windows-1251'
  return 'windows-1252'
}

/** Orders strong signals first. Single-byte Cyrillic/Arabic fallback is heuristic. */
export function encoding(sample: Uint8Array, markup = false, partial = false): string {
  if (sample[0] === 0xff && sample[1] === 0xfe) return 'utf-16le'
  if (sample[0] === 0xfe && sample[1] === 0xff) return 'utf-16be'
  if (sample[0] === 0xef && sample[1] === 0xbb && sample[2] === 0xbf) return 'utf-8'
  const pairs = Math.min(2048, sample.length >>> 1)
  let le = 0, be = 0, leScript = 0, beScript = 0
  for (let i = 0; i < pairs; i++) {
    // Without a BOM, Cyrillic/Arabic UTF-16 has recurring high bytes
    // 04/06 rather than the zero bytes seen in Latin text.
    const a = sample[2 * i], b = sample[2 * i + 1]
    if (b === 4 || b === 6) leScript++
    if (a === 4 || a === 6) beScript++
    if (sample[2 * i + 1] === 0 && sample[2 * i] > 0) le++
    if (sample[2 * i] === 0 && sample[2 * i + 1] > 0) be++
  }
  if (pairs >= 2 && Math.max(le, be) > pairs * 0.35 && Math.min(le, be) < pairs * 0.05) {
    return le > be ? 'utf-16le' : 'utf-16be'
  }
  if (pairs >= 4 && Math.max(leScript,beScript) >= pairs * 0.50 && Math.min(leScript,beScript) < pairs * 0.12) {
    return leScript > beScript ? 'utf-16le' : 'utf-16be'
  }
  if (markup) {
    const start = new TextDecoder().decode(sample.subarray(0, 1024))
    const declared = start.match(/(?:<\?xml[^>]*?encoding|<meta[^>]*?charset)\s*=\s*["']?([A-Za-z0-9._-]{2,40})/i)?.[1]
    if (declared) {
      try { return new TextDecoder(declared, { fatal: true }).encoding } catch { /* fall through */ }
    }
  }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample, { stream: partial })
    return 'utf-8'
  } catch {
    return legacy(sample)
  }
}

export function decode(bytes: Uint8Array, markup = false) {
  const sample = bytes.subarray(0, 65536)
  return new TextDecoder(encoding(sample, markup, bytes.length > sample.length)).decode(bytes)
}

export function checkText(text: string) {
  let control = 0
  for (let i = 0; i < text.length; ++i) {
    const c = text.charCodeAt(i)
    if (!c) throw new Error('unsupported')
    if ((c < 32 && c !== 9 && c !== 10 && c !== 12 && c !== 13) || c === 127) control++
  }
  check(control <= text.length * 0.003, 'unsupported')
}
