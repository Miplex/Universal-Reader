import type { Format, FlowDoc } from '../core/model'
import {isDjvuHeader} from '../core/signatures'
import { checkText, decode, encoding } from './encoding'
import { check, fail, limit, normalizeError } from './limits'
import { Archive } from './zip'
import { readText } from './text'
import { readHtml } from './html'
import { readMarkdown } from './markdown'
import { readFb2 } from './fb2'
import { readEpub } from './epub'
import { readDocx } from './docx'
import { readRtf } from './rtf'
import { readMobi } from './mobi'

export type FlowFormat = Exclude<Format, 'pdf'|'djvu'>

const isFB2 = (s: string) => /<(?:[a-z0-9_-]+:)?fictionbook(?:\s|>)/i.test(s)
function fb2Entry(zip: Archive) {
  const names = zip.names().filter(n=> !n.startsWith('__MACOSX/') && /\.fb2$/i.test(n))
  check(names.length === 1,'unsupported')
  const src = zip.text(names[0])
  check(isFB2(src))
  return src
}

export async function detectDocument(file: Blob, name: string): Promise<Format> {
  try {
    check(file.size)
    const header = new Uint8Array(await file.slice(0,65536).arrayBuffer())
    const pre = String.fromCharCode(...header.subarray(0,1024))
    if (isDjvuHeader(header)) return 'djvu'
    if (/^(?:\xef\xbb\xbf)?\s*%PDF-\d\.\d/.test(pre)) return 'pdf'
    check(file.size <= limit.source,'tooLarge')
    if (pre.startsWith('PK\x03\x04')) {
      const zip = await Archive.open(file)
      if (zip.has('META-INF/container.xml')) return 'epub'
      if (zip.has('[Content_Types].xml') && zip.has('word/document.xml')) return 'docx'
      fb2Entry(zip)
      return 'fb2zip'
    }
    if (pre.slice(60,68) === 'BOOKMOBI') return 'mobi'
    if (/^\s*\{\\rtf\d/.test(pre)) return 'rtf'
    if (pre.startsWith('\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')) fail('unsupported')
    const partial = file.size > header.length
    const src = new TextDecoder(encoding(header,true,partial)).decode(header,{stream:partial})
    checkText(src)
    if (isFB2(src)) return 'fb2'
    if (/\.txt$/i.test(name) && !/^\s*<(?:!doctype\s+html|html)\b/i.test(src)) return 'txt'
    const md = /\.(?:md|markdown|mdown)$/i.test(name) || file.type === 'text/markdown'
    if (!md && /<(?:!doctype\s+html|html|head|body|article|h[1-6]|p|section|div|table|pre|ul|blockquote|span|strong)\b/i.test(src)) return 'html'
    check(!/\.(?:djvu?|pdf|fb2|epub|html?|xhtml|docx|rtf|mobi|zip)$/i.test(name), 'invalid')
    check(!/^\s*<\?xml/i.test(src), 'unsupported')
    return md ? 'md' : 'txt'
  } catch (e) { normalizeError(e) }
}

export async function readDocument(file: Blob, format: FlowFormat, inspectOnly = false,onBytes?:(read:number)=>void): Promise<FlowDoc> {
  try {
    check(file.size)
    check(file.size <= limit.source, 'tooLarge')
    let doc: FlowDoc
    switch (format) {
      case 'txt': doc = await readText(file, inspectOnly,onBytes); break
      case 'epub': doc = readEpub(await Archive.open(file)); break
      case 'fb2zip': doc = readFb2(fb2Entry(await Archive.open(file))); break
      case 'docx': doc = readDocx(await Archive.open(file)); break
      case 'mobi': doc = readMobi(new Uint8Array(await file.arrayBuffer())); break
      case 'rtf': case 'fb2': case 'html': case 'md': {
        check(file.size <= limit.markup, 'tooLarge')
        const data = new Uint8Array(await file.arrayBuffer())
        if (format === 'rtf') doc = readRtf(data)
        else {
          const source = decode(data, format !== 'md')
          if (format === 'fb2') doc = readFb2(source)
          else if (format === 'md') doc = readMarkdown(source)
          else doc = readHtml(source)
        }
        break
      }
      default: fail('unsupported')
    }
    check(doc.sections.length > 0)
    return doc
  } catch (e) { normalizeError(e) }
}
