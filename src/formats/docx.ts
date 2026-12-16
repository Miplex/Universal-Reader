import type { FlowDoc, Meta } from '../core/model'
import { attr, children, elements, esc, first, label, raw, tag, tree, type Element } from './markup'
import { readHtml } from './html'
import { Pictures } from './images'
import { check, limit } from './limits'
import { Archive, pathFrom } from './zip'

export function readDocx(zip: Archive): FlowDoc {
  const part = 'word/document.xml'
  const doc = tree(zip.text(part), true)
  const body = first(doc, 'body')
  check(body && first(doc, 'document'))
  const info = zip.has('docProps/core.xml') ? tree(zip.text('docProps/core.xml'), true) : undefined
  const meta: Meta = {
    title:label(first(info,'title')), author:label(first(info,'creator')), date:label(first(info,'created')),
    description:label(first(info,'description'), 4096), language:label(first(info,'language'))
  }
  const media = new Map<string,string>()
  const relPath = 'word/_rels/document.xml.rels'
  if (zip.has(relPath)) {
    for (const rel of elements(tree(zip.text(relPath), true),'relationship')) {
      if (attr(rel,'targetmode').toLowerCase() === 'external' || !attr(rel,'type').endsWith('/image')) continue
      const path = pathFrom(part, attr(rel,'target'))
      if (path && (zip.size(path) ?? Infinity) <= limit.image) media.set(attr(rel,'id'),path)
    }
  }
  const pictures = new Pictures()
  const renderChildren = (el: Element): string => children(el).map(render).join('')
  function render(el: Element): string {
    switch (tag(el)) {
      case 'p': {
        const prop = children(el, 'ppr')[0]
        const style = attr(first(prop, 'pstyle'), 'val')
        const heading = /^(?:heading|заголовок)\s*([1-6])$/i.exec(style)
        const kind = heading ? 'h' + heading[1] : /^title$/i.test(style) ? 'h1' : 'p'
        const dir = first(prop, 'bidi') ? 'rtl' : 'auto'
        const prefix = first(prop, 'numpr') ? '• ' : ''
        return '<' + kind + ' dir="' + dir + '">' + prefix + renderChildren(el) + '</' + kind + '>'
      }
      case 'r': {
        const styles = children(el, 'rpr')[0]
        let value = renderChildren(el)
        for (const [type,html] of [['b','strong'],['i','em'],['u','u'],['strike','s']]) {
          const setting = first(styles,type)
          if (setting && !/^(?:0|none|false|off)$/i.test(attr(setting,'val'))) value = '<' + html + '>' + value + '</' + html + '>'
        }
        return value
      }
      case 't': return esc(raw(el))
      case 'br': case 'cr': return '<br>'
      case 'tab': return '&#160;&#160;&#160;&#160;'
      case 'tbl': return '<table>' + renderChildren(el) + '</table>'
      case 'tr': return '<tr>' + renderChildren(el) + '</tr>'
      case 'tc': return '<td>' + renderChildren(el) + '</td>'
      case 'hyperlink': case 'sdt': case 'sdtcontent': case 'fldsimple': case 'ins':
        return renderChildren(el)
      case 'drawing': {
        const ref = attr(first(el, 'blip'), 'embed')
        return media.has(ref) ? '<img data-rid="' + esc(ref) + '">' : ''
      }
      default: return ''
    }
  }
  return readHtml(renderChildren(body), meta, (element) => {
    const path = media.get(attr(element, 'data-rid'))
    return path && pictures.add(path, () => zip.read(path, limit.image))
  })
}
