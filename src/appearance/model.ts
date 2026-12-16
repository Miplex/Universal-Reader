import { appFields, fixPalette, fixPaper, isColor, pageFields, palettes, paperNames, papers, schemes } from './colors'
import type { Palette, Paper, Pair, PaperName, Scheme } from './colors'

export const options = {
  mode: ['system','light','dark','auto'],
  density: ['compact','comfortable','spacious'],
  radius: ['small','medium','large'],
  uiFont: ['systemFont','sans','serif','mono'],
  animation: ['on','reduced','off'],
  sidebar: ['solid','rail','flat'],
  navigation: ['soft','pill','underline'],
  toolbar: ['solid','floating','line'],
  font: ['serif','sans','systemFont','mono','naskh'],
  align: ['start','justify','center','end'],
  weight: [300,400,500,600,700]
} as const
export type Mode = typeof options.mode[number]
export type ThemeId = `user-${string}`
export type UI = {
  theme: Scheme | ThemeId; mode: Mode; size: number; transparency: boolean; glass: boolean
} & { [K in 'density'|'radius'|'uiFont'|'animation'|'sidebar'|'navigation'|'toolbar']: typeof options[K][number] }
export type Reader = {
  scheme: PaperName | 'custom'; colors: Paper; size: number; leading: number
  tracking: number; paragraph: number; width: number
} & { [K in 'font'|'align'|'weight']: typeof options[K][number] }
type Named = { name: string; id: ThemeId }
export type Theme = Named & Pair
export type Profile = Named & { reader: Reader }
export interface Appearance {
  version: 1; ui: UI; reader: Reader; themes: Theme[]; profiles: Profile[]
}
export const maxSaved = 32
export const storageKey = 'ur.appearance.v1'
export const restoreEvent = 'ur:appearance-restored'
export function newId(): ThemeId {
  return `user-${Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2,'0')).join('')}`
}
export const defaultUI: UI = {
  theme:'default', mode:'system', size:16, density:'comfortable', radius:'medium', uiFont:'systemFont',
  animation:'on', sidebar:'solid', navigation:'soft', toolbar:'solid', transparency:false, glass:false
}
export const defaultReader: Reader = {
  scheme:'warmPaper', colors:papers.warmPaper, size:20, leading:1.65, tracking:0, paragraph:.85, width:68,
  font:'serif', align:'start', weight:400
}
export const profileNames = ['day','night','arabic','relaxed'] as const
export const presets: Record<typeof profileNames[number], Reader> = {
  day: { ...defaultReader, scheme:'white', colors:papers.white },
  night: { ...defaultReader, scheme:'dark', colors:papers.dark, size:21, leading:1.75 },
  arabic: { ...defaultReader, font:'naskh', size:25, leading:2, width:58 },
  relaxed: { ...defaultReader, scheme:'cream', colors:papers.cream, size:23, leading:1.8, paragraph:1, width:60 }
}
export const initial: Appearance = { version:1, ui:defaultUI, reader:defaultReader, themes:[], profiles:[] }
export function resolveTheme(state: Appearance): Pair {
  return state.themes.find(t => t.id === state.ui.theme) ?? palettes[state.ui.theme as Scheme] ?? palettes.default
}
export function isDark(mode: Mode, systemDark: boolean, hour: number) {
  return mode === 'auto' ? (hour < 7 || hour >= 19) : mode === 'system' ? systemDark : mode === 'dark'
}
// Legacy v1 backups use CSS px (integers 14–22) and strict schema checks.
// A 0.2 px storage step represents both those sizes and every new 5% point.
export const uiScale = { min:85, max:140, step:5 } as const
export const uiPercent = (size:number) => +(size * 100 / defaultUI.size).toFixed(2)
export const uiPixels = (percent:number) => defaultUI.size * percent / 100
export const constraints = {
  uiSize:[uiPixels(uiScale.min),uiPixels(uiScale.max),.2], size:[12,54,1], leading:[1.2,2.5,.05], tracking:[-.5,3,.1],
  paragraph:[0,2.5,.05], width:[28,110,1]
} as const
const obj = (o:unknown): Record<string,unknown> => o && typeof o === 'object' && !Array.isArray(o) ? o as Record<string,unknown> : {}
function one<T extends string|number>(v:unknown, set:readonly T[], fallback:T) {
  return set.find(x => x === v) ?? fallback
}
function numeric(v:unknown, key:keyof typeof constraints, fallback:number) {
  const [lo, hi, step] = constraints[key]
  if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) return fallback
  return +((Math.round(v / step) * step).toFixed(2))
}
function filterColors<K extends string>(value:unknown, fields:readonly K[], fallback:Record<K,string>) {
  const x = obj(value), result = { ...fallback }
  for (const k of fields) {
    const v = x[k]
    if (isColor(v)) result[k] = v.toLowerCase()
  }
  return result
}
function readReader(value:unknown): Reader {
  const x = obj(value), d = defaultReader
  const scheme = x.scheme === 'custom' ? 'custom' : one(x.scheme, paperNames, 'warmPaper')
  return {
    scheme, colors:scheme === 'custom' ? fixPaper(filterColors(x.colors, pageFields, d.colors)) : papers[scheme],
    size:numeric(x.size, 'size', d.size), leading:numeric(x.leading, 'leading', d.leading),
    tracking:numeric(x.tracking, 'tracking', d.tracking), paragraph:numeric(x.paragraph, 'paragraph', d.paragraph),
    width:numeric(x.width, 'width', d.width), font:one(x.font, options.font, d.font),
    align:one(x.align, options.align, d.align), weight:one(x.weight, options.weight, d.weight)
  }
}
// Book overrides are sparse: fields left unset continue to follow global defaults.
export const typographyKeys = ['size','font','weight','leading','tracking','paragraph','width','align'] as const
type TypographyKey = typeof typographyKeys[number]
export type BookTypography = Partial<Pick<Reader,TypographyKey>>
export type TypographyPatch = {[K in TypographyKey]?: Reader[K]|null}
export function typographyOf(reader:Reader): Required<BookTypography> {
  return Object.fromEntries(typographyKeys.map(key=>[key,reader[key]])) as Required<BookTypography>
}
export function sanitizeBookTypography(value:unknown): BookTypography {
  const source=obj(value), checked=readReader(source)
  return Object.fromEntries(typographyKeys.flatMap(key=>
    Object.hasOwn(source,key)&&source[key]===checked[key] ? [[key,checked[key]]] : []
  ))
}
export function mergeBookTypography(old:BookTypography|undefined,patch:TypographyPatch|null) {
  return patch===null ? {} : sanitizeBookTypography({...old,...patch})
}
export function validateBookTypography(value:unknown): value is BookTypography {
  return !!value && typeof value==='object' && !Array.isArray(value) && exact(value,sanitizeBookTypography(value))
}
export function cleanName(value:string) {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0,60)
}
function named<T>(values:unknown, read:(x:Record<string,unknown>)=>T): Array<T & Named> {
  const out:Array<T & Named> = []
  if (!Array.isArray(values)) return out
  for (const value of values.slice(0,maxSaved)) {
    const x = obj(value), name = typeof x.name === 'string' ? cleanName(x.name) : ''
    if (!name || typeof x.id !== 'string' || !/^user-[0-9a-f]{24}$/.test(x.id) || out.some(o=>o.id===x.id)) continue
    out.push({ ...read(x), name, id:x.id as ThemeId })
  }
  return out
}
export function sanitizeAppearance(value:unknown): Appearance {
  const root = obj(value)
  if (root.version !== 1) return initial
  const themes = named(root.themes, x=>({
    light:fixPalette(filterColors(x.light,appFields,palettes.default.light)),
    dark:fixPalette(filterColors(x.dark,appFields,palettes.default.dark))
  }))
  const profiles = named(root.profiles, x=>({reader:readReader(x.reader)}))
  const x = obj(root.ui), d = defaultUI
  const ui: UI = {
    theme:themes.find(t => t.id === x.theme)?.id ?? one(x.theme, schemes, 'default'),
    mode:one(x.mode,options.mode,d.mode), size:numeric(x.size,'uiSize',d.size),
    density:one(x.density,options.density,d.density), radius:one(x.radius,options.radius,d.radius),
    uiFont:one(x.uiFont,options.uiFont,d.uiFont), animation:one(x.animation,options.animation,d.animation),
    sidebar:one(x.sidebar,options.sidebar,d.sidebar), navigation:one(x.navigation,options.navigation,d.navigation),
    toolbar:one(x.toolbar,options.toolbar,d.toolbar), transparency:x.transparency === true, glass:x.glass === true
  }
  return { version:1, ui, reader:readReader(root.reader), themes, profiles }
}
// Compare against the sanitized schema; recurse *only* into known keys and bounded arrays.
function exact(data:unknown, expected:unknown): boolean {
  if (data === expected) return true
  if (!expected || typeof expected !== 'object' || !data || typeof data !== 'object') return false
  if (Array.isArray(expected)) return Array.isArray(data) && data.length === expected.length && expected.every((x,i)=>exact(data[i],x))
  return !Array.isArray(data) && Object.keys(data).length === Object.keys(expected).length
    && Object.entries(expected).every(([k,v])=>Object.hasOwn(data,k) && exact(obj(data)[k],v))
}
export function validateAppearance(value:unknown): value is Appearance {
  return exact(value,sanitizeAppearance(value))
}
export function exportAppearance():Appearance {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw && raw.length < 200000) return sanitizeAppearance(JSON.parse(raw))
  } catch { /* limited or corrupt storage */ }
  return initial
}
export function importAppearance(value:unknown): boolean {
  try {
    if (!validateAppearance(value)) return false
    localStorage.setItem(storageKey,JSON.stringify(value))
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(restoreEvent))
    return true
  } catch { return false }
}
export const fonts = {
  systemFont:'system-ui, -apple-system, "Segoe UI", sans-serif',
  sans:'"Helvetica Neue", Arial, sans-serif',
  serif:'Georgia, "Times New Roman", serif',
  mono:'ui-monospace, "Cascadia Mono", monospace',
  naskh:'"Noto Naskh Arabic", "Arabic Typesetting", "Times New Roman", serif'
}
export function appVars(ui:UI, p:Palette, fg:(hex:string)=>string) {
  return {
    '--bg':p.bg,'--surface':p.surface,'--card':p.card,'--nav':p.nav,'--toolbar':p.toolbar,'--text':p.text,'--muted':p.muted,
    '--primary':p.primary,'--secondary':p.secondary,'--border':p.border,'--accent':p.accent,'--selection':p.selection,
    '--button':p.button,'--on-button':p.onButton,'--on-primary':fg(p.primary),'--on-selection':fg(p.selection),
    '--on-secondary':fg(p.secondary),'--on-accent':fg(p.accent),
    '--radius':({small:6,medium:14,large:23}[ui.radius])+'px',
    '--gap':({compact:10,comfortable:16,spacious:22}[ui.density])+'px',
    '--ui-font':fonts[ui.uiFont],'--ui-font-scale':String(ui.size/defaultUI.size),
    '--duration':({on:180,reduced:65,off:0}[ui.animation])+'ms',
    '--motion':({on:180,reduced:65,off:0}[ui.animation])+'ms',
    '--shadow':'0 12px 38px -14px color-mix(in srgb, var(--text) 18%, transparent)'
  }
}
export function readerVars(r:Reader) {
  const p = r.colors
  return {
    '--paper':p.paper,'--ink':p.ink,'--link':p.link,'--select':p.select,'--highlight':p.highlight,
    '--reader-font':fonts[r.font],'--reader-size':r.size+'px','--leading':String(r.leading),'--tracking':r.tracking+'px',
    '--paragraph':r.paragraph+'em','--measure':r.width+'ch','--mobile-measure':Math.min(100,100-(68-r.width)*.65)+'%','--align':r.align,'--weight':String(r.weight)
  }
}
