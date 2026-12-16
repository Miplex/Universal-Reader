import type {Dimensions} from './layout'

export const maxPages = 12_000
const maxRasterPixels = 10_000_000
export function pageDimensions(width:number,height:number,dpi:number):Dimensions {
  if(![width,height,dpi].every(Number.isSafeInteger) || Math.min(width,height,dpi)<1 ||
    width*height > 64_000_000 || Math.max(width,height) > 20_000) throw Error('tooLarge')
  // Older producers may swap DPI bytes or use a 1-dpi placeholder.
  return {width,height,dpi:dpi>=25 && dpi<=4800 ? dpi : 300}
}

/** Never ask the decoder to upsample; only the display can need more pixels. */
export function targetDpi(width:number,height:number,dpi:number,edge:number) {
  pageDimensions(width,height,dpi)
  if(!Number.isFinite(edge) || edge<1) throw Error('DJVU_SIZE')
  const scale = Math.min(1, Math.min(edge,4096)/Math.max(width,height),
    Math.sqrt((maxRasterPixels-8192)/(width*height)))
  const target = Math.max(1,Math.floor(dpi*scale))
  validateRaster(Math.ceil(width*target/dpi),Math.ceil(height*target/dpi))
  return target
}

export function validateRaster(width:number,height:number) {
  if(![width,height].every(Number.isSafeInteger) || Math.min(width,height)<1 ||
    width*height > maxRasterPixels || Math.max(width,height)>4096) throw Error('tooLarge')
}
