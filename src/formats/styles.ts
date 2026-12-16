import { attr, tag, type Element } from './markup'
import { limit } from './limits'
import type { EmbeddedFonts } from './epub-fonts'

// CSS is never injected. Only a finite vocabulary of book-level typographic
// declarations survives; there is no URL, script, overlay, selector or at-rule sink.
const allowed = new Map<string, readonly string[]>([
  ['font-weight', ['normal','bold','bolder','500','600','700','800','900']],
  ['font-style', ['normal','italic','oblique']],
  ['font-variant', ['normal','small-caps']],
  ['text-decoration', ['underline','line-through','overline']],
  ['text-align', ['start','end','center','justify','left','right']],
  ['vertical-align', ['baseline','sub','super']],
  ['white-space', ['pre-wrap','pre-line']]
])

export class BookStyles {
  private rules = new Map<string, string>()
  private spent = 0
  constructor(private fonts?: EmbeddedFonts) {}
  load(css: string, path = '') {
    this.spent += css.length
    if (this.spent > limit.css) return
    css = css.replace(/\/\*[\s\S]*?\*\//g, '')
    this.fonts?.load(css,path)
    for (const block of css.split('}')) {
      const parts = block.split('{')
      if (parts.length !== 2 || parts[0].length > 512) continue
      for (const select of parts[0].split(',')) {
        const key = select.trim()
        if (/^(?:[a-zA-Z][a-zA-Z0-9-]{0,31})?(?:\.[\w-]{1,80})?$/.test(key) && key) this.rules.set(key, parts[1].slice(0,2048))
      }
    }
  }
  safe(el: Element) {
    const rules = [this.rules.get(tag(el))]
    const cls = attr(el, 'class').slice(0, 256).split(/\s+/).slice(0, 8)
    for (const c of cls) rules.push(this.rules.get('.' + c), this.rules.get(tag(el) + '.' + c))
    rules.push(attr(el, 'style').slice(0,2048))
    const safe = new Map<string, string>()
    for (const rule of rules) if (rule) {
      for (const decl of rule.split(';')) {
        const [key, val, ...extra] = decl.toLowerCase().split(':').map(s => s.trim())
        if (!extra.length && allowed.get(key)?.includes(val)) safe.set(key, val)
        if (key === 'font-family' && val) {
          const alias = this.fonts?.resolve(val)
          if (alias) safe.set(key, 'var(--reader-font-force,' + alias + '),var(--reader-font,serif)')
        }
      }
    }
    return safe.size ? ' style="' + Array.from(safe, ([k,v]) => k + ':' + v + ';').join('') + '"' : ''
  }
}
