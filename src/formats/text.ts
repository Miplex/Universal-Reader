import type { FlowDoc, Section } from '../core/model'
import { encoding, checkText } from './encoding'
import { esc, section } from './markup'
import { check, limit } from './limits'

const heading = /^(?:(?:chapter|book|part|глава|часть|книга|bölüm|kısım|الفصل|الباب|الجزء)\s+.{1,105}|[ivxlcdm]{1,9}\.?)$/iu

export async function readText(file: Blob, inspectOnly = false, onBytes?:(read:number)=>void): Promise<FlowDoc> {
  const sections: Section[] = []
  const sample = new Uint8Array(await file.slice(0, 65536).arrayBuffer())
  const decoder = new TextDecoder(encoding(sample, false, sample.length < file.size))
  // No whole-file arrayBuffer or regex over the entire book.
  const reader = file.stream().getReader()
  let title = '', html = '', text = '', pending = '', open = false, output = 0, count = 0, scan = 0

  function endParagraph() {
    if (open) { html += '</p>'; open = false }
  }
  function flush() {
    endParagraph()
    if (text.trim()) {
      output += html.length
      check(output <= limit.output, 'tooLarge')
      check(++count <= limit.sections, 'tooLarge')
      // Metadata inspection still validates the full stream, but does not
      // retain a second chapter collection just to compute an empty Meta.
      if (!inspectOnly || !sections.length) sections.push(section(sections.length, title, html, text))
    }
    title = html = text = ''
  }
  function line(s: string) {
    if (!s.trim()) { endParagraph(); return }
    const h = s.length <= 120 && heading.test(s.trim())
    if (h || (text.length > 0 && text.length + 1 + s.length > 20000)) flush()
    if (text) { text += '\n'; html += '\n' }
    text += s
    if (h) { title = s; html += '<h2 dir="auto">' + esc(s) + '</h2>' }
    else {
      if (!open) { html += '<p dir="auto">'; open = true }
      else html += '<br>'
      html += esc(s)
    }
  }
  function ingest(chunk: string, final = false) {
    checkText(chunk)
    pending += chunk
    let start = 0
    let i = scan
    for (; i < pending.length; i++) {
      const c = pending.charCodeAt(i)
      if (c === 13 && i + 1 === pending.length && !final) break
      if (c === 10 || c === 13 || c === 12) {
        line(pending.slice(start, i))
        if (c === 13 && pending.charCodeAt(i + 1) === 10) i++
        if (c === 12) flush()
        start = i + 1
      } else if (i - start > 18000) {
        const space = pending.lastIndexOf(' ', i)
        let cut = space > start + 16000 ? space + 1 : i
        if (/[\uDC00-\uDFFF]/.test(pending[cut])) cut++
        line(pending.slice(start, cut))
        flush()
        start = cut
      }
    }
    scan = i - start
    pending = pending.slice(start)
    if (final) line(pending)
  }
  let bytesRead=0, lastSent=0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      ingest(decoder.decode(value, {stream: !done}), done)
      if (done) break
      bytesRead+=value.byteLength
      // Coalesce progress messages; this is source stream consumption, not
      // storage completion, paragraph count, or an estimate of time remaining.
      if (onBytes && (bytesRead-lastSent>=Math.max(256*1024,file.size/50) || bytesRead===file.size)) {
        onBytes(bytesRead)
        lastSent=bytesRead
      }
    }
    flush()
  } finally {
    await reader.cancel()
    reader.releaseLock()
  }
  return { sections, meta: {} }
}
