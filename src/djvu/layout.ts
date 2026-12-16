import type {Section} from '../core/model'
import {escapeText} from '../pdf/layout'

export type Dimensions = {width:number;height:number;dpi:number}
export type Zone = {x:number;y:number;width:number;height:number;text:string}
export type Layer = {source:string; zones:Zone[]}
export const maxCharacters = 250_000
export const maxZones = 12_000

/** DjVu stores line, paragraph, region and column separators in its text
 * stream. Respect stream order; never re-sort RTL or multi-column pages. */
export function cleanText(text:string) {
  if(typeof text!=='string' || text.length > maxCharacters) return ''
  return text.replace(/\r\n?/g,'\n').replace(/[\x0b\x0c\x1d-\x1f]/g,'\n\n')
    .replace(/[\x00-\x08\x0e-\x1c\x7f]/g,'')
    .replace(/[^\S\n]+/gu,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim()
}

export function usable(text:string) {
  // A short caption, page number or a corrupt replacement-character layer
  // is not enough to assume that OCR would be useless.
  const letters = text.match(/[\p{L}\p{N}]/gu)?.length ?? 0
  const bad = text.match(/\ufffd/g)?.length ?? 0
  return letters >= 8 && bad <= Math.max(1,letters/30)
}

export function alignZones(source:string, zones:Zone[], size:Dimensions):Zone[] {
  if(!Array.isArray(zones) || zones.length > maxZones) return []
  const plain = source.replace(/\s+/gu,' ')
  const out:Zone[] = []
  let cursor = 0, count = 0
  for (const z of zones) {
    if(!z || typeof z.text !== 'string' || ![z.x,z.y,z.width,z.height].every(Number.isFinite)) continue
    const word = z.text.replace(/\s+/gu,' ').trim()
    const x = Math.max(0,z.x), y = Math.max(0,z.y)
    const width = Math.min(size.width,z.x+z.width) - x
    const height = Math.min(size.height,z.y+z.height) - y
    if(!word || width <= 0 || height <= 0) continue
    count += word.length
    if(count > maxCharacters) return []
    // Some books expose character-level rather than word-level leaves.
    // Add whitespace only at source boundaries, not after every glyph.
    const near = plain.slice(cursor,cursor + word.length + 64).indexOf(word)
    if(near >= 0) cursor += near + word.length
    const space = near >= 0 ? plain[cursor]===' ' : out.length < zones.length-1
    out.push({x,y,width,height,text:word + (space ? ' ' : '')})
  }
  return out
}

export function pageSection(index:number, layer:Layer):Section {
  const plain = cleanText(layer.source)
  let paragraphs = plain.split(/\n\n+/u).filter(Boolean)
  const first = plain.split('\n',1)[0]
  const heights = layer.zones.map(z=>z.height).sort((a,b)=>a-b)
  const typical = heights[Math.floor(heights.length/2)]
  const prominent = first.length>0 && first.length<=96 && layer.zones.length>=3 &&
    layer.zones[0].height > typical*1.25 && !/[.!?،؟]$/u.test(first)
  const named = /^(?:chapter|part|section|глава|часть|bölüm|الفصل)\s+(?:[\p{L}\p{N}]+)/iu.test(first)
  const heading = first.length<=96 && (prominent || named) && plain.length>first.length
  if(heading && paragraphs[0]?.startsWith(first+'\n')) paragraphs.splice(0,1,first,paragraphs[0].slice(first.length+1))
  // Cap pathological line-fragment counts without truncating the text itself.
  if(paragraphs.length > 2048) paragraphs = [plain]
  const blocks = paragraphs.map(p=>p.replace(/\n/g,' ').trim())
  const html = blocks.map((p,i) => {
    const tag = heading && i===0 && p===first ? 'h2' : 'p'
    return '<'+tag+' dir="auto">'+escapeText(p)+'</'+tag+'>'
  }).join('')
  return {id:'djvu-'+(index+1),title:String(index+1),html,text:blocks.join('\n\n'),dir:'auto'}
}
