import type { FlowDoc, Section } from '../core/model'
import { Archive, pathFrom } from './zip'
import { attr, first, label, tag, tree, elements, raw, sectionId, anchor } from './markup'
import { render } from './render'
import { check, limit } from './limits'
import { BookStyles } from './styles'
import { EmbeddedFonts } from './epub-fonts'
import { Pictures } from './images'

type Item = { path: string, type: string, properties: string[] }

function navTitles(zip: Archive, nav?: Item, ncx?: Item) {
  const names = new Map<string, string>()
  const add = (base: string, ref: string, title: string) => {
    const dest = ref && pathFrom(base, ref)
    if (dest && title && !names.has(dest)) names.set(dest, title)
  }
  if (nav && zip.has(nav.path)) {
    const doc = tree(zip.text(nav.path))
    const toc = Array.from(elements(doc,'nav')).find(el => attr(el,'type').split(/\s+/).includes('toc')) ?? first(doc,'nav')
    for (const el of elements(toc,'a')) add(nav.path, attr(el,'href'), label(el))
  }
  if (ncx && zip.has(ncx.path)) {
    const doc = tree(zip.text(ncx.path), true)
    for (const el of elements(doc,'navpoint')) add(ncx.path, attr(first(el,'content'),'src'), label(first(el,'navlabel')))
  }
  return names
}

function checkEncryption(zip: Archive) {
  check(!zip.has('META-INF/rights.xml'), 'protected')
  if (!zip.has('META-INF/encryption.xml')) return
  const enc = tree(zip.text('META-INF/encryption.xml'), true)
  for (const node of elements(enc,'encrypteddata')) {
    // Obfuscated fonts can be omitted without decrypting any document text.
    const file = attr(first(node,'cipherreference'), 'uri')
    check(/\.(?:otf|ttf|woff2?)$/i.test(file),'protected')
  }
}

export function readEpub(zip: Archive): FlowDoc {
  checkEncryption(zip)
  if (zip.has('mimetype')) check(zip.text('mimetype', 256).trim() === 'application/epub+zip')
  const container = tree(zip.text('META-INF/container.xml', 1024 * 1024), true)
  const opf = pathFrom('', attr(first(container,'rootfile'), 'full-path'))
  check(opf)
  const book = tree(zip.text(opf), true)
  const meta = first(book, 'metadata')
  const spine = first(book, 'spine')
  const entries = new Map<string, Item>()
  for (const el of elements(first(book,'manifest'),'item')) {
    const path = pathFrom(opf, attr(el, 'href'))
    const id = attr(el, 'id')
    if (path && id) entries.set(id, {path, type: attr(el,'media-type'), properties: attr(el,'properties').split(/\s+/)})
  }
  const files = [...entries.values()]
  const nav = files.find(item => item.properties.includes('nav'))
  const ncx = entries.get(attr(spine,'toc')) || files.find(item => item.type === 'application/x-dtbncx+xml')
  const names = navTitles(zip, nav, ncx)
  const pages: string[] = []
  const ids = new Map<string,string>()
  for (const ref of elements(spine, 'itemref')) {
    const item = entries.get(attr(ref,'idref'))
    check(item && zip.has(item.path))
    if (ids.has(item.path)) continue
    check(pages.length < limit.sections, 'tooLarge')
    ids.set(item.path, sectionId(pages.length))
    pages.push(item.path)
  }
  // An EPUB can refer to a separate notes XHTML not in the linear spine.
  for (const item of files) {
    if (!ids.has(item.path) && zip.has(item.path) && item !== nav && /^(?:application\/xhtml\+xml|text\/html)$/.test(item.type)) {
      check(pages.length < limit.sections, 'tooLarge')
      ids.set(item.path, sectionId(pages.length)); pages.push(item.path)
    }
  }
  check(pages.length)
  const pictures = new Pictures()
  const fonts = new EmbeddedFonts(zip)
  function raster(path?: string) {
    if (!path || (zip.size(path) ?? Infinity) > limit.image) return
    return pictures.add(path, () => zip.read(path, limit.image))
  }
  const coverId = attr([...elements(meta, 'meta')].find(m => attr(m,'name') === 'cover'),'content')
  const cover = raster((entries.get(coverId) ?? files.find(f=>f.properties.includes('cover-image')))?.path)
  const sections: Section[] = []
  let output = 0
  for (const [i, path] of pages.entries()) {
    const page = tree(zip.text(path))
    const body = first(page, 'body')
    const styles = new BookStyles(fonts)
    if (first(page, 'html') && !body) continue
    for (const el of elements(page)) {
      if (tag(el) === 'link' && attr(el,'rel').toLowerCase() === 'stylesheet') {
        const css = pathFrom(path, attr(el,'href'))
        if (css && (zip.size(css) ?? Infinity) <= limit.css) styles.load(zip.text(css, limit.css), css)
      } else if (tag(el) === 'style') styles.load(raw(el),path)
    }
    const section = render((body || page).children, i, {
      title: names.get(path) || label(first(body,'h1')) || label(first(body,'h2')) || label(first(first(page,'head'), 'title')),
      dir: attr(body, 'dir') || attr(first(page, 'html'),'dir'),
      styles,
      image: src => src ? pictures.inline(src) || raster(pathFrom(path, src)) : undefined,
      link(ref) {
        if (!ref) return
        const target = ids.get(pathFrom(path, ref) || '')
        if (!target) return
        const hash = ref.indexOf('#')
        let fragment = hash < 0 ? '' : ref.slice(hash + 1)
        try { fragment = decodeURIComponent(fragment) } catch { /* literal ID */ }
        return anchor(target, fragment)
      }
    })
    const mainStyle = body && styles.safe(body)
    if (mainStyle) section.html = '<div' + mainStyle + '>' + section.html + '</div>'
    output += section.html.length
    check(output <= limit.output, 'tooLarge')
    if (section.text.trim() || section.html.includes('<img')) sections.push(section)
  }
  return {
    meta: {
      title: label(first(meta,'title')), author: [...elements(meta,'creator')].map(x => label(x)).join(', '),
      language: label(first(meta,'language')), date: label(first(meta,'date')), publisher: label(first(meta,'publisher')),
      description: label(first(meta,'description'), 4096), cover
    },
    sections, ...(fonts.fonts.length ? {fonts: fonts.fonts} : {})
  }
}
