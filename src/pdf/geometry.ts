import type {Dimensions} from './index'

export type Layout='single'|'continuous'|'spread'
export type Zoom='width'|'fit'|number
export type Frame=Dimensions & {x:number;y:number;index:number}
export type Geometry=Dimensions & {frames:Frame[];mode:Layout;gap:number;port:number}

export function framesFor(mode:Layout,zoom:Zoom,viewport:Dimensions,count:number,start:number,first:Dimensions,known:Map<number,Dimensions>,rtl=false):Geometry {
  const gap=viewport.width<640 ? 6 : 12
  const paired=mode==='spread'
  const stacked=mode==='continuous'
  const n=stacked?count:Math.min(paired?2:1,count-start)
  const maxWidth=Math.max(1,(viewport.width-(paired?3:2)*gap)/(paired?2:1))
  const frames:Frame[]=[]
  let y=gap,x=gap,height=0,width=0
  for(let i=0;i<n;i++) {
    const index=start+i
    const d=known.get(index)??first
    const scale=zoom==='fit'?Math.min(maxWidth/d.width,Math.max(1,viewport.height-2*gap)/d.height)
      :zoom==='width'?maxWidth/d.width:zoom*4/3
    // Keep the scrolling surface below browser layout-coordinate limits.
    const bounded=Math.min(scale,12000/d.width,12000/d.height,(stacked?15_500_000/count:12000)/d.height)
    const w=Math.max(1,Math.floor(d.width*bounded)),h=Math.max(1,Math.floor(d.height*bounded))
    frames.push({index,width:w,height:h,x,y})
    width=Math.max(width,x+w+gap)
    height=Math.max(height,y+h+gap)
    if(stacked) y+=h+gap
    if(paired) x+=w+gap
  }
  const stageWidth=Math.max(viewport.width,width)
  for(const item of frames) {
    if(paired) item.x=(stageWidth-width)/2+(rtl?width-item.x-item.width:item.x)
    else item.x=(stageWidth-item.width)/2
    if(!stacked) item.y=Math.max(gap,(viewport.height-item.height)/2)
  }
  return {frames,width:stageWidth,height:Math.max(height,viewport.height),mode,gap,port:viewport.height}
}

// O(log N) lookups rather than walking every page on every scroll event.
function find(g:Geometry,y:number) {
  let low=0,high=g.frames.length-1
  while(low<high) {
    const middle=Math.ceil((low+high)/2)
    if(g.frames[middle].y-g.gap<=y) low=middle
    else high=middle-1
  }
  return low
}
export function visible(g:Geometry,y:number) {
  if(g.mode!=='continuous')return g.frames
  const from=find(g,Math.max(0,y-120))
  const to=find(g,y+g.port+120)
  return g.frames.slice(from,Math.min(from+16,to+1))
}

function span(g:Geometry,k:number) {
  if(g.mode!=='continuous')return {offset:0,length:g.height-g.port}
  const offset=g.frames[k].y-g.gap
  const end=g.frames[k+1] ? g.frames[k+1].y-g.gap : g.height-g.port
  return {offset,length:Math.max(0,end-offset)}
}
export function scrollFor(g:Geometry,index:number,ratio:number) {
  const {offset,length}=span(g,index)
  return Math.min(g.height-g.port,offset+Math.max(0,Math.min(1,ratio))*length)
}
export function positionFor(g:Geometry,y:number,selected:number) {
  const end=y>0 && y>=g.height-g.port-1
  const index=g.mode==='continuous'?(end?g.frames.length-1:find(g,y)):selected
  const {offset,length}=span(g,index)
  return {index,ratio:end ? 1 : length ? Math.max(0,Math.min(1,(y-offset)/length)) : 0}
}

export function pixelScale(width:number,height:number,dpr:number) {
  return Math.min(Math.max(1,dpr),2,Math.sqrt(4_500_000/(width*height)),4096/width,4096/height)
}
