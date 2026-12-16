/** Opaque, canonical sRGB only. Never interpolate arbitrary input into CSS. */
type Triple = [number, number, number]
export const isColor = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x)
const byte = (n: number) => Math.min(255, Math.max(0, Math.round(n)))
export function fromRGB([r, g, b]: Triple) {
  return '#' + [r, g, b].map(v => byte(v).toString(16).padStart(2, '0')).join('')
}
export function toRGB(hex: string): Triple {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Triple
}
export function toHSL(hex: string): Triple {
  const [r, g, b] = toRGB(hex).map(n => n / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  const delta = max - min, l = (max + min) * 0.5
  if (!delta) return [0, 0, Math.round(l * 100)]
  const hue = max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta
  return [Math.round(hue * 60 + 360) % 360, Math.round(100 * delta / (1 - Math.abs(2 * l - 1))), Math.round(100 * l)]
}
export function fromHSL([h, s, l]: Triple) {
  const f = (n: number) => {
    const t = (h / 30 + n) % 12
    return (l - Math.min(l, 100 - l) * s * 0.01 * Math.max(-1, Math.min(t - 3, 9 - t, 1))) * 2.55
  }
  return fromRGB([f(0), f(8), f(4)])
}
export function mix(a: string, b: string, t: number) {
  const end = toRGB(b)
  return fromRGB(toRGB(a).map((v, i) => v + (end[i] - v) * t) as Triple)
}
const BLACK = '#000000', WHITE = '#ffffff'
function luminance(hex: string) {
  const [r, g, b] = toRGB(hex).map(v => {
    v /= 255
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
  })
  return .2126 * r + .7152 * g + .0722 * b
}
export function contrast(a: string, b: string) {
  const l = luminance(a), r = luminance(b)
  return (Math.max(l, r) + .05) / (Math.min(l, r) + .05)
}
export const foreground = (bg: string) => contrast(bg, WHITE) > contrast(bg, BLACK) ? WHITE : BLACK

/** Rotate toward the chosen endpoint only until all pairs pass. */
function legible(color: string, endpoint: string, backgrounds: string[], ratio = 4.5) {
  const ok = (c: string) => backgrounds.every(bg => contrast(c, bg) >= ratio)
  if (ok(color)) return color
  let lo = 0, hi = 1
  for (let i = 0; i < 10; i++) {
    const mid = (lo + hi) * .5
    if (ok(mix(color, endpoint, mid))) hi = mid
    else lo = mid
  }
  return mix(color, endpoint, hi)
}
export const appFields = ['primary','secondary','accent','bg','surface','card','text','muted','border','nav','toolbar','button','onButton','selection'] as const
export const pageFields = ['paper','ink','link','select','highlight'] as const
export type AppField = typeof appFields[number]
export type PageField = typeof pageFields[number]
export type Palette = Record<AppField, string>
export type Paper = Record<PageField, string>
export const surfaceKeys = ['bg','surface','card','nav','toolbar'] as const
export const textKeys = ['text','muted','primary','secondary','accent'] as const
/**
 * A very light and very dark surface cannot share one safe foreground.
 * Keep all surfaces on paper's side of the contrast boundary, then repair
 * each semantic foreground. Explicitly picked button text is its own pair.
 */
export function fixPalette(p: Palette): Palette {
  const result = { ...p }
  const fg = foreground(p.bg), back = fg === BLACK ? WHITE : BLACK
  for (const key of surfaceKeys) result[key] = legible(p[key], back, [fg])
  const backgrounds = surfaceKeys.map(key => result[key])
  for (const key of textKeys) result[key] = legible(p[key], fg, backgrounds)
  result.onButton = legible(p.onButton, foreground(p.button), [p.button])
  return result
}
export function fixPaper(p: Paper): Paper {
  const endpoint = foreground(p.paper), back = endpoint === BLACK ? WHITE : BLACK
  const ink = legible(p.ink, endpoint, [p.paper]), link = legible(p.link, endpoint, [p.paper])
  const select = legible(p.select, back, [ink, link]), highlight = legible(p.highlight, back, [ink, link])
  // When a pair straddles an unusual midtone, default to paper instead.
  const safe = (c: string) => [ink, link].every(x => contrast(c, x) >= 4.5) ? c : p.paper
  return { paper: p.paper, ink, link, select: safe(select), highlight: safe(highlight) }
}
export const schemes = ['default','midnight','graphite','ocean','forest','lavender','rose','warm'] as const
export type Scheme = typeof schemes[number]
export type Pair = { light: Palette; dark: Palette }
function palette(bg: string, surface: string, text: string, primary: string, secondary: string, accent: string): Palette {
  return fixPalette({
    bg, surface, text, primary, secondary, accent, card: surface,
    nav: mix(surface, primary, .035), toolbar: surface,
    muted: mix(text, surface, .32), border: mix(surface, text, .145),
    button: primary, onButton: foreground(primary), selection: mix(surface, primary, .29)
  })
}
export const palettes: Record<Scheme, Pair> = {
  default: {
    light: palette('#f7f7f4','#ffffff','#202523','#245c4c','#455960','#9d4e2c'),
    dark: palette('#161918','#202423','#f3f4ef','#9edac1','#abc6cf','#f6b196'),
  },
  midnight: {
    light: palette('#f2f3fa','#fcfcff','#182142','#334a8f','#4f5377','#8d4069'),
    dark: palette('#0a1022','#121c34','#f4f5ff','#a9bfff','#abafdc','#efafda'),
  },
  graphite: {
    light: palette('#efeff0','#fafafa','#222224','#37373a','#505059','#775a37'),
    dark: palette('#1d1e21','#27282c','#f4f4f5','#dedee6','#b4b4bf','#e5c089'),
  },
  ocean: {
    light: palette('#eff7fa','#fbfeff','#102d39','#006687','#205578','#91501a'),
    dark: palette('#081c28','#0e2d40','#e2f6ff','#65cef4','#9fbff6','#ffc691'),
  },
  forest: {
    light: palette('#edf4ec','#fbfef8','#173522','#2b6234','#395b4d','#8c5620'),
    dark: palette('#0d1d16','#142d21','#e7f7e9','#92d5a3','#9bcdc1','#f2c688'),
  },
  lavender: {
    light: palette('#f5f2fb','#fefbff','#302248','#66419b','#51588a','#954b75'),
    dark: palette('#1d162c','#2b213e','#f7eeff','#c8abff','#afbdf9','#f6add3'),
  },
  rose: {
    light: palette('#fbf0f1','#fffbfc','#391d2c','#994060','#784c68','#645395'),
    dark: palette('#28141e','#39202b','#fff1f4','#ffa7c7','#e6b3d0','#d0b7f6'),
  },
  warm: {
    light: palette('#f8f2e8','#fffcf5','#392718','#8d4a23','#705330','#4b6540'),
    dark: palette('#211913','#35271c','#fff3e2','#f7bb81','#e7c397','#b7daa1'),
  }
}
export const paperNames = ['white','warmPaper','sepia','cream','gray','dark','oled'] as const
export type PaperName = typeof paperNames[number]
const paper = (paper: string, ink: string, link: string, select: string, highlight: string) => fixPaper({ paper, ink, link, select, highlight })
export const papers: Record<PaperName, Paper> = {
  white: paper('#ffffff','#1e2228','#155b8f','#baddff','#ffe98f'),
  warmPaper: paper('#faf8f2','#302a22','#325e53','#b8e0d4','#f4df8a'),
  sepia: paper('#eddfc6','#462d1c','#68462f','#c9d9c1','#f7cc6e'),
  cream: paper('#fff5d9','#383020','#734327','#bbd8e1','#ffe292'),
  gray: paper('#e4e6e8','#23272e','#163f6c','#aecee4','#f2d272'),
  dark: paper('#191d21','#e0e3e7','#a1d7ff','#224e6f','#635123'),
  oled: paper('#000000','#e9e9e9','#99d5ff','#1f4266','#604b11'),
}
