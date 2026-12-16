import { check } from './limits'
import { children, attr, first, label, raw, tag, tree, type ChildNode } from './markup'
import { grouped } from './render'
import { Pictures } from './images'
import type { FlowDoc } from '../core/model'

export function readFb2(source: string): FlowDoc {
  const root = children(tree(source, true))[0]
  check(root && tag(root) === 'fictionbook')
  const info = first(root,'title-info')
  const publish = first(root,'publish-info')
  const title = label(first(info,'book-title'))
  const author = children(info,'author').map(a => {
    const parts = ['first-name','middle-name','last-name'].map(name => label(first(a,name))).filter(Boolean)
    return parts.join(' ') || label(first(a,'nickname'))
  }).filter(Boolean).join(', ')
  const binaries = new Map(children(root, 'binary').map(e => [attr(e,'id'), e]))
  const pictures = new Pictures()
  function image(src: string) {
    if (!src.startsWith('#')) return
    const bin = binaries.get(src.slice(1))
    if (bin) return pictures.fromBase64(src, raw(bin))
  }
  const cover = image(attr(first(first(info,'coverpage'), 'image'), 'href'))
  const groups: ChildNode[][] = []
  for (const body of children(root, 'body')) {
    let preamble: ChildNode[] = []
    for (const el of children(body)) {
      if (tag(el) === 'section') {
        groups.push([...preamble, el]); preamble = []
      } else preamble.push(el)
    }
    if (preamble.length) groups.push(preamble)
  }
  return {
    meta: {
      title, author, cover, language: label(first(info, 'lang')),
      publisher: label(first(publish,'publisher')),
      date: label(first(info,'date')) || label(first(publish,'year')),
      description: label(first(info,'annotation'), 4096)
    },
    sections: grouped(groups, {fb:true, image})
  }
}
