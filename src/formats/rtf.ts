import { check, limit } from './limits'
import { readHtml } from './html'
import { esc } from './markup'

interface State { hidden:boolean; uc:number; bold:boolean; italic:boolean; underline:boolean; strike:boolean }
const hidden = new Set('fonttbl colortbl stylesheet pict object objdata fldinst info header footer footnote xmlnstbl listtable listoverridetable themedata generator datastore filetbl datafield'.split(' '))
const specials = new Map(Object.entries({emdash:'—',endash:'–',lquote:'‘',rquote:'’',ldblquote:'“',rdblquote:'”',bullet:'•',tab:'\u00a0\u00a0\u00a0'}))
const formats = new Map<string, 'bold'|'italic'|'underline'|'strike'>([['b','bold'],['i','italic'],['ul','underline'],['strike','strike']])

/** Text + common formatting subset. Control destinations (objects, fields etc.)
 * are deliberately not converted into active links, script, or arbitrary HTML. */
export function readRtf(data: Uint8Array) {
  let source = ''
  for (let i = 0; i < data.length; i += 8192) source += String.fromCharCode(...data.subarray(i, i + 8192))
  check(/^\s*\{\\rtf\d/.test(source))
  const cp = source.slice(0,1000).match(/\\ansicpg(\d{1,5})\b/)?.[1] || '1252'
  let decoder: TextDecoder
  try { decoder = new TextDecoder(cp === '65001' ? 'utf-8' : 'windows-' + cp) } catch { decoder = new TextDecoder('windows-1252') }
  const initial = {hidden:false,uc:1,bold:false,italic:false,underline:false,strike:false}
  let state: State = {...initial}
  const stack: State[] = []
  let html = '<p>', text = '', skip = 0
  let bytes: number[] = []
  function put(s: string) {
    if (state.hidden) return
    if (skip > 0) {
      const n = Math.min(s.length, skip)
      s = s.slice(n)
      skip -= n
    }
    text += s
  }
  function flushBytes() {
    if (bytes.length) { put(decoder.decode(new Uint8Array(bytes))); bytes = [] }
  }
  function flush() {
    flushBytes()
    if (!text) return
    let value = esc(text)
    if (state.bold) value = '<strong>' + value + '</strong>'
    if (state.italic) value = '<em>' + value + '</em>'
    if (state.underline) value = '<u>' + value + '</u>'
    if (state.strike) value = '<s>' + value + '</s>'
    html += value
    check(html.length <= limit.markup, 'tooLarge')
    text = ''
  }
  const command = /([A-Za-z]{1,50})(-?\d{1,10})? ?/y
  for (let i = 0; i < source.length;) {
    const c = source[i++]
    if (c === '{') {
      flush(); check(stack.length < 128,'tooLarge')
      stack.push(state); state = {...state}; skip = 0; continue
    }
    if (c === '}') {
      flush()
      const old = stack.pop()
      check(old); state = old; skip = 0; continue
    }
    if (c === '\r' || c === '\n') continue
    if (c !== '\\') {
      if (!state.hidden) bytes.push(c.charCodeAt(0))
      if (bytes.length >= 8192) flushBytes()
      continue
    }
    if (source[i] === "'") {
      const hex = source.slice(i + 1, i + 3)
      check(/^[0-9a-f]{2}$/i.test(hex))
      if (!state.hidden) bytes.push(parseInt(hex,16))
      i += 3; continue
    }
    flushBytes()
    command.lastIndex = i
    const match = command.exec(source)
    if (!match) {
      const symbol = source[i++]
      if (symbol === '*') { flush(); state.hidden = true }
      else if (symbol === '~') put('\u00a0')
      else if (symbol === '_') put('‑')
      else if (symbol === '-' || symbol === '\\' || symbol === '{' || symbol === '}') put(symbol)
      continue
    }
    i = command.lastIndex
    const word = match[1].toLowerCase(), n = Number(match[2] ?? 1)
    if (word === 'bin') { check(n >= 0 && i + n <= source.length); i += n; continue }
    if (state.hidden) continue
    if (hidden.has(word) || word === 'v' && n !== 0) { flush(); state.hidden = true; continue }
    if (word === 'uc') { state.uc = Math.max(0,Math.min(16,n)); continue }
    if (word === 'u') { skip = 0; put(String.fromCharCode(n & 0xffff)); skip = state.uc; continue }
    if (specials.has(word)) { put(specials.get(word)!); continue }
    if (word === 'line') { flush(); html += '<br>'; continue }
    if (word === 'par' || word === 'page') { flush(); html += '</p><p>'; continue }
    if (word === 'plain') { flush(); state = {...initial, uc:state.uc}; continue }
    if (word === 'ulnone') { flush(); state.underline = false; continue }
    const field = formats.get(word)
    if (field) { flush(); state[field] = n !== 0 }
  }
  flush()
  check(!stack.length)
  return readHtml(html + '</p>')
}
