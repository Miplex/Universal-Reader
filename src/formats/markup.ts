import { DomHandler, Parser } from 'htmlparser2'
import { check, limit } from './limits'
import type { Section } from '../core/model'

export type ChildNode = DomHandler['dom'][number]
export type Element = Extract<ChildNode, { attribs: unknown }>
export type ParentNode = Extract<ChildNode, { children: unknown }>

class BoundedTree extends DomHandler {
  private count = 0
  protected override addNode(node: ChildNode) {
    check(++this.count <= 400000 && this.tagStack.length < 128, 'tooLarge')
    super.addNode(node)
  }
}

/** Non-browser parser: no resource fetching, no script evaluation, no external DTDs. */
export function tree(source: string, xml = false) {
  check(source.length <= limit.markup, 'tooLarge')
  const opt = {xmlMode: xml, lowerCaseTags: true, lowerCaseAttributeNames: true, recognizeSelfClosing: true}
  const handler = new BoundedTree(undefined, opt)
  new Parser(handler, opt).end(source)
  return handler.root
}
export const isElement = (n: ChildNode): n is Element => 'attribs' in n
export const tag = (el: Element) => el.name.slice(el.name.lastIndexOf(':') + 1).toLowerCase()
export function attr(el: Element | undefined, local: string): string {
  if (!el) return ''
  if (Object.hasOwn(el.attribs, local)) return el.attribs[local]
  const qualified = Object.keys(el.attribs).find(k => k.endsWith(':' + local))
  return qualified ? el.attribs[qualified] : ''
}
export function children(el?: ParentNode, name?: string): Element[] {
  return el?.children.filter(isElement).filter(c => !name || tag(c) === name) || []
}
export function* elements(el?: ParentNode, name?: string): Generator<Element> {
  if (el) for (const child of el.children) if (isElement(child)) {
    if (!name || tag(child) === name) yield child
    yield* elements(child, name)
  }
}
export function first(el: ParentNode | undefined, name: string): Element | undefined {
  return elements(el, name).next().value
}
export function raw(node?: ChildNode): string {
  if (!node) return ''
  if (node.type === 'text') return node.data
  if ('children' in node) return node.children.map(raw).join('')
  return ''
}
export function label(node?: ChildNode, length = 256) {
  return raw(node).replace(/\s+/g, ' ').trim().slice(0, length)
}
export const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export function direction(text: string): 'ltr'|'rtl'|'auto' {
  const firstLetter = text.match(/\p{L}/u)?.[0]
  return !firstLetter ? 'auto' : /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/u.test(firstLetter) ? 'rtl' : 'ltr'
}
export function sectionId(number: number) { return 'ur-s' + number }
export function anchor(section: string, fragment: string) {
  if (!fragment) return section
  return section + '--' + Array.from(fragment.slice(0, 256), c => c.codePointAt(0)!.toString(16)).join('_')
}
export function section(number: number, title: string, html: string, text: string, dir?: string): Section {
  check(number < limit.sections, 'tooLarge')
  return {
    id: sectionId(number),
    title: title.replace(/\s+/g, ' ').trim().slice(0, 160) || String(number + 1),
    html, text, dir: dir === 'ltr' || dir === 'rtl' ? dir : direction(text)
  }
}
