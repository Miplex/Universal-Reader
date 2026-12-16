/** Convert the scan's native pixel grid to points for the shared paged layout.
 * At 100%, one physical inch of the scan is 96 CSS px (not one device px per
 * scan dot). Rotation is applied to the image and text layer as one unit. */
export type ScanSize={width:number;height:number;dpi:number}
export function pagePoints({width,height,dpi}:ScanSize,rotation:number){
  const unit=72/(dpi>0 && Number.isFinite(dpi)?dpi:300)
  return rotation%180 ? {width:height*unit,height:width*unit} : {width:width*unit,height:height*unit}
}

export function sheetStyle(width:number,height:number,rotation:number){
  const transform=rotation===90 ? 'rotate(90deg) translateY(-100%)'
    : rotation===180 ? 'rotate(180deg) translate(-100%,-100%)'
    : rotation===270 ? 'rotate(270deg) translateX(-100%)' : 'none'
  return {width:rotation%180?height:width,height:rotation%180?width:height,transform}
}

export const thumbStep=80
/** Include one thumbnail of overscan on each side. */
export function thumbnailWindow(left:number,width:number,count:number){
  const first=Math.max(0,Math.min(count-1,Math.floor(left/thumbStep)-1))
  const end=Math.min(count,Math.ceil((left+width)/thumbStep)+1)
  return Array.from({length:Math.max(0,end-first)},(_,i)=>first+i)
}
