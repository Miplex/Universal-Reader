/**
 * Small, bounded BZZ reader for the optional ANTz metadata chunk only.
 * The WASM API renders pages but does not expose annotations. This port
 * adapts djvu-zp and djvu-bzz 0.46.0 (MIT, see LICENSE.djvu-rs).
 * It accepts one block, not archives or arbitrary compressed documents.
 */
import {LPS_NEXT, MPS_NEXT, PROB, THRESHOLD} from './zp-tables'

const limit = 256 * 1024

export function annotationBytes(input:Uint8Array) {
  if(input.length < 2 || input.length > limit) throw Error('DJVU_ANNOTATION_SIZE')
  const context = new Uint8Array(300)
  let a = 0, code = input[0]*256 + input[1], cursor = 16

  function bit(ctx = -1) {
    const state = context[ctx] || 0
    const mostLikely = state & 1
    let boundary = 0x8000 + (a >> 1)
    if(ctx >= 0) {
      boundary = a + PROB[state]
      if(boundary <= Math.min(code, 0x7fff)) {
        a = boundary
        return mostLikely
      }
      boundary = Math.min(boundary, 0x6000 + ((a + boundary) >> 2))
    }
    const rare = boundary > code
    if(rare) {
      a = (a - boundary) & 0xffff
      code = (code - boundary) & 0xffff
      if(ctx >= 0) context[ctx] = LPS_NEXT[state]
    } else {
      if(ctx >= 0 && a >= THRESHOLD[state]) context[ctx] = MPS_NEXT[state]
      a = boundary
    }
    // Restore the 16-bit arithmetic window after consuming a symbol.
    const shifts = rare ? Math.clz32(a ^ 0xffff) - 16 : 1
    for(let i = 0; i < shifts; i++, cursor++){
      const next = (input[cursor >> 3] ?? 255) >> (7 - (cursor & 7))
      code = ((code << 1) | (next & 1)) & 0xffff
    }
    a = (a << shifts) & 0xffff
    return mostLikely ^ Number(rare)
  }

  let size = 0
  for(let i = 0; i < 24; i++) size = size*2 + bit()
  if(size < 2 || size > limit) throw Error('DJVU_ANNOTATION_SIZE')
  const shift = bit() ? 1 + bit() : 0
  const order = Uint8Array.from({length:256}, (_, i) => i)
  const weights = new Uint32Array(4)
  const symbols = new Uint8Array(size)
  let step = 4, previous = 3, marker = -1

  function readIndex(){
    const group = Math.min(2, previous)
    if(bit(group)) return 0
    if(bit(group + 3)) return 1
    for(let width = 2; width <= 128; width *= 2) {
      const root = width + 4
      if(!bit(root)) continue
      let id = 1
      while(id < width) id = id*2 + bit(root + id)
      return id
    }
    return 256
  }

  // Adaptive move-to-front list, frequency-ordered at its first four slots.
  for(let i=0; i < size; i++) {
    if(cursor > input.length*8 + 128) throw Error('DJVU_TRUNCATED')
    previous = readIndex()
    if(previous === 256) {
      if(marker !== -1) throw Error('DJVU_BAD_MARKER')
      marker = i
      continue
    }
    const symbol = symbols[i] = order[previous]
    step += step >>> shift
    if(step > 0x10000000) {
      step >>>= 24
      for(let j=0; j<4; j++) weights[j] >>>= 24
    }
    const combined = Math.min(0xffffffff, step + (weights[previous] || 0))
    if(previous >= 4) order.copyWithin(4, 3, previous)
    let slot = Math.min(previous, 3)
    while(slot && combined >= weights[slot-1]) {
      weights[slot] = weights[slot-1]
      order[slot] = order[slot-1]
      slot--
    }
    weights[slot] = combined
    order[slot] = symbol
  }
  if(marker < 0) throw Error('DJVU_BAD_MARKER')

  // Invert Burrows-Wheeler with one bounded follow chain.
  const starts = new Uint32Array(256)
  const ranks = new Uint32Array(size)
  for(let i=0; i<size; i++) if(i !== marker) ranks[i] = starts[symbols[i]]++
  let sum = 1
  for(let i=0; i<256; i++) {
    const count = starts[i]
    starts[i] = sum
    sum += count
  }
  const output = new Uint8Array(size-1)
  let next = 0
  for(let i=output.length-1; i>=0; i--) {
    if(next === marker || next >= size) throw Error('DJVU_BAD_MARKER')
    const byte = output[i] = symbols[next]
    next = starts[byte] + ranks[next]
  }
  if(next !== marker) throw Error('DJVU_BAD_MARKER')
  return output
}
