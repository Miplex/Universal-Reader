import type { FlowDoc, Meta } from '../core/model'
import { Pictures } from './images'
import { attr, elements, first, isElement, tag, label, tree, raw, type ParentNode, type ChildNode, type Element } from './markup'
import { BookStyles } from './styles'
import { grouped } from './render'

/** Break long books at top-level headings and block boundaries. */
function chapters(body: ParentNode) {
  const groups: ChildNode[][] = []
  let group: ChildNode[] = [], length = 0
  for (const child of body.children) {
    const name = isElement(child) ? tag(child) : ''
    if (length >= 24000 || (length > 0 && /^(h1|h2)$/.test(name))) {
      groups.push(group); group = []; length = 0
    }
    group.push(child)
    length += raw(child).trim().length
  }
  if (group.length) groups.push(group)
  return groups
}

export function readHtml(source: string, meta: Meta = {}, getImage?: (el: Element) => string | undefined): FlowDoc {
  const doc = tree(source)
  const head = first(doc, 'head')
  const root = first(doc, 'html')
  const body = first(doc, 'body') ?? doc
  meta.title ||= label(first(head, 'title')) || label(first(body, 'h1')) || undefined
  meta.language ||= attr(root, 'lang') || undefined
  for (const m of elements(head, 'meta')) {
    const name = attr(m, 'name').toLowerCase()
    if (name === 'author' || name === 'description' || name === 'publisher' || name === 'date') meta[name] ||= attr(m, 'content').slice(0, 4096)
  }
  const pictures = new Pictures()
  const styles = new BookStyles()
  for (const style of elements(doc, 'style')) styles.load(raw(style))
  const sections = grouped(chapters(body), {
    dir: attr(first(doc, 'body'),'dir') || attr(root, 'dir'),
    image: (src, el) => getImage?.(el) || pictures.inline(src),
    styles
  })
  return {meta, sections}
}
