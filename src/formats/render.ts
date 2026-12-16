import { section, sectionId, esc, isElement, attr, tag, anchor, elements, label, type Element, type ChildNode } from './markup'
import type { Section } from '../core/model'
import type { BookStyles } from './styles'
import { check, limit } from './limits'

const safeTags = new Set('section article aside p h1 h2 h3 h4 h5 h6 div span bdi bdo em i strong b u s small sub sup blockquote q cite dfn abbr del ins kbd mark var code pre samp hr br wbr figure figcaption ol ul li dl dt dd table thead tfoot tbody tr td th caption ruby rt rp a'.split(' '))
const blocks = new Set('section article aside p h1 h2 h3 h4 h5 h6 div blockquote pre hr figure figcaption ol ul li dl dt dd table tr caption'.split(' '))
const skip = new Set('script style noscript link head title meta base object embed iframe button input textarea select option video audio source canvas template applet xml binary desc animate foreignobject'.split(' '))
const fbTags = new Map(Object.entries({
  title:'h2', subtitle:'h3', emphasis:'em', strikethrough:'s', 'empty-line':'br', epigraph:'blockquote', poem:'blockquote',
  'text-author':'cite', stanza:'div', v:'p', annotation:'aside', cite:'blockquote', date:'p'
}))

interface RenderOptions {
  dir?: string
  title?: string
  fb?: boolean
  styles?: BookStyles
  image?: (ref: string, element: Element) => string | undefined
  link?: (ref: string) => string | undefined
  // FB2 / HTML groups know their destination section before rendering.
  targets?: Map<string, string>
}

export function render(nodes: ChildNode[], index: number, opt: RenderOptions): Section {
  const id = sectionId(index)
  let html = '', text = '', title = opt.title, heads = 0
  const known = new Set<string>()
  function line() {
    if (text && !text.endsWith('\n')) { text += '\n'; html += '\n' }
  }
  function visit(node: ChildNode, fixed = false, inTitle = false) {
    if (node.type === 'text') {
      const content = fixed ? node.data : node.data.replace(/[ \t\n\r\f]+/g, ' ')
      html += esc(content)
      text += content
      return
    }
    if (node.type === 'cdata') { for (const child of node.children) visit(child, fixed, inTitle); return }
    if (!isElement(node)) return
    const name = tag(node)
    let kind = opt.fb ? (fbTags.get(name) || name) : name
    if (skip.has(kind)) return
    if (inTitle && name === 'p') kind = 'span'
    const heading = /^h[1-6]$/.test(kind)
    const refId = attr(node, 'id') || (kind === 'a' ? attr(node, 'name') : '')
    let safeId = refId ? anchor(id, refId) : heading ? id + '--heading' + (++heads) : ''
    if (known.has(safeId)) safeId = ''
    if (safeId) known.add(safeId)
    let attrs = safeId ? ' id="' + safeId + '"' : ''
    const dir = attr(node, 'dir').toLowerCase()
    if (dir === 'auto' || dir === 'rtl' || dir === 'ltr') attrs += ' dir="' + dir + '"'
    const lang = attr(node, 'lang')
    if (/^[a-zA-Z-]{2,24}$/.test(lang)) attrs += ' lang="' + lang + '"'
    if (heading && !title) title = label(node, 160)
    if (blocks.has(kind)) line()

    if (kind === 'img' || kind === 'image') {
      const alt = attr(node,'alt').slice(0,512)
      const image = opt.image?.(attr(node, 'src') || attr(node, 'href'), node)
      if (image) html += '<img' + attrs + ' loading="lazy" decoding="async" alt="' + esc(alt) + '" src="' + image + '">'
      else if (alt) { html += esc(alt); text += alt }
      return
    }
    if (kind === 'a') {
      const ref = attr(node, 'href')
      let dest = opt.link?.(ref)
      if (!dest && ref.startsWith('#')) {
        let fragment = ref.slice(1)
        try { fragment = decodeURIComponent(fragment) } catch { /* literal fragment */ }
        const section = opt.targets?.get(fragment)
        if (section) dest = anchor(section, fragment)
      }
      if (dest && /^ur-s\d+(?:--[\w-]+)?$/.test(dest)) attrs += ' href="#' + dest + '"'
      else kind = 'span'
    }
    if (kind === 'td' || kind === 'th') {
      for (const key of ['rowspan', 'colspan']) {
        const n = Number(attr(node, key))
        if (Number.isInteger(n) && n > 1 && n <= 50) attrs += ' ' + key + '="' + n + '"'
      }
    }
    if (!safeTags.has(kind)) kind = attrs ? 'span' : ''
    if (opt.styles && kind) attrs += opt.styles.safe(node)
    if (kind) html += '<' + kind + attrs + '>'
    if (kind === 'br' || kind === 'hr') { line(); return }
    if (kind === 'wbr') return
    for (const child of node.children) visit(child, fixed || kind === 'pre', inTitle || (opt.fb && name === 'title'))
    if (kind) html += '</' + kind + '>'
    if (kind === 'td' || kind === 'th' || (inTitle && name === 'p')) { html += ' '; text += ' ' }
    if (blocks.has(kind)) line()
    check(html.length <= limit.output, 'tooLarge')
  }
  for (const node of nodes) visit(node)
  return section(index, title || '', html, text, opt.dir)
}

export function grouped(groups: ChildNode[][], opt: RenderOptions): Section[] {
  check(groups.length <= limit.sections, 'tooLarge')
  const targets = new Map<string, string>()
  groups.forEach((nodes, index) => {
    const add = (el: Element) => {
      const name = attr(el, 'id') || (tag(el) === 'a' ? attr(el, 'name') : '')
      if (name && !targets.has(name)) targets.set(name, sectionId(index))
    }
    for (const node of nodes) if (isElement(node)) {
      add(node)
      for (const el of elements(node)) add(el)
    }
  })
  let output = 0
  return groups.map((nodes, i) => {
    const s = render(nodes, i, {...opt, targets})
    output += s.html.length
    check(output <= limit.output, 'tooLarge')
    return s
  }).filter(s => s.text.trim() || s.html.includes('<img'))
}
