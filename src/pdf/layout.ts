import type {Section} from '../core/model'

export interface Run {
  x:number
  y:number // baseline, measured from the top
  width:number
  size:number
  value:string
  rtl:boolean
}
export interface Illustration {
  x:number
  y:number
  src:string // generated local JPEG, never read as HTML from the PDF
}
export interface PageInput {
  index:number
  width:number
  runs:Run[]
  images?:Illustration[]
}
interface Row { y:number; cells:Run[] }
interface Block { y:number; text:string; html:string }

export const escapeText = (s:string) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
const right = (r:Run) => r.x+r.width
const median = (n:number[]) => n.sort((a,b)=>a-b)[Math.floor(n.length/2)] ?? 12

function joinWords(parts:Run[]):Run {
  const first=parts[0]
  if (parts.length===1) return first
  const rtl=parts.reduce((n,item)=>n+(item.rtl?1:-1)*item.value.length,0)>0
  const ordered=rtl ? [...parts].reverse() : parts
  const text:string[]=[]
  let prev:Run|undefined, size=0, max=right(first)
  for (const part of ordered) {
    if (prev) {
      const gap=rtl ? prev.x-right(part) : part.x-right(prev)
      if (gap>Math.min(part.size,prev.size)*.14 && !/\s$/.test(prev.value) && !/^\s/.test(part.value)) text.push(' ')
    }
    prev=part
    text.push(part.value)
    size=Math.max(size,part.size)
    max=Math.max(max,right(part))
  }
  return {...first,rtl,width:max-first.x,size,value:text.join('').trim()}
}

function lines(runs:Run[],width:number):Row[] {
  const bands:Run[][]=[]
  for(const run of runs.sort((a,b)=>a.y-b.y || a.x-b.x)) {
    const row=bands.at(-1)
    if (row && run.y-row[0].y <= Math.min(run.size,row[0].size)*.37) row.push(run)
    else bands.push([run])
  }
  return bands.map(band=>{
    const segments:Run[][]=[]
    for(const r of band.sort((a,b)=>a.x-b.x)) {
      const prev=segments.at(-1)?.at(-1)
      if (!prev || r.x-right(prev)>Math.max(width*.018,Math.min(r.size,prev.size)*1.35)) {
        segments.push([r])
      } else segments.at(-1)!.push(r)
    }
    return {y:band[0].y,cells:segments.map(joinWords)}
  })
}

// Only infer a table if adjacent baselines share cell boundaries. Long columns
// of prose are intentionally *not* guessed to be two-column tables.
function tableEnd(rows:Row[],i:number,em:number) {
  const first=rows[i].cells
  if (first.length<2 || first.length>16) return i
  let j=i+1, numeric=0
  for (;j<rows.length;j++) {
    const next=rows[j].cells
    if (rows[j].y-rows[j-1].y>em*2.8 || next.length!==first.length) break
    if (!next.every((c,k)=>Math.min(Math.abs(c.x-first[k].x),Math.abs(right(c)-right(first[k])))<em*1.4)) break
    if (/^[\s$€£+−\-\p{N}.,%]+$/u.test(next.at(-1)!.value)) numeric++
  }
  return j-i>=2 && (first.length>2 || numeric>(j-i-1)*.66) ? j : i
}

function gutter(rows:Row[],width:number,em:number) {
  if(rows.length<3) return null
  let best=0, cut:number|null=null
  for(let step=6;step<=14;step++) {
    const x=width*step/20
    let left=0,rightCount=0,pairs=0,crossing=0
    for (const row of rows) {
      let l=false,r=false
      for (const c of row.cells) {
        if (right(c)<x-em*.36) l=true
        else if (c.x>x+em*.36) r=true
        else crossing++
      }
      if (l) left++
      if (r) rightCount++
      if (l && r) pairs++
    }
    if (Math.min(left,rightCount)<3 || crossing>rows.length*.28) continue
    const score=Math.min(left,rightCount)+pairs*3-crossing*2-Math.abs(step-10)*.15
    if (score>best) {best=score;cut=x}
  }
  return cut
}

const bullet=/^([•●○▪‣◉–—*-])\s+(.+)$/u
const numbered=/^[\p{N}]{1,3}[.)]\s+\S/u
const sentence=/[.!?…؟։。！；;:][”"'’»)]?$/u
function blocks(column:Run[],em:number):Block[] {
  const out:Block[]=[]
  const paragraph:string[]=[]
  let y=0,last:Run|undefined
  const flush=()=>{
    if(!paragraph.length) return
    const text=paragraph.join(' ').replace(/\u00ad /g,'').trim()
    out.push({y,text,html:'<p dir="auto">'+escapeText(text)+'</p>'})
    paragraph.length=0
  }
  for(const row of column) {
    const text=row.value.trim()
    const item=bullet.exec(text)
    if (text && row.size>=em*1.22 && text.length<=180) {
      flush()
      out.push({y:row.y,text,html:'<h2 dir="auto">'+escapeText(text)+'</h2>'})
    } else if (item || numbered.test(text)) {
      flush()
      const previous=out.at(-1)
      const html='<li dir="auto">'+escapeText(item?.[2] ?? text)+'</li>'
      const tag=item?'ul':'ol'
      const head=item?'<ul>':'<ol style="list-style:none">'
      if(previous && previous.html.startsWith(head) && last && row.y-last.y<em*2.1) {
        previous.html=previous.html.slice(0,-5)+html+'</'+tag+'>'
        previous.text+='\n'+text
      } else {
        out.push({y:row.y,text,html:head+html+'</'+tag+'>'})
      }
    } else if(text) {
      if (last) {
        const indent=row.rtl ? right(last)-right(row) : row.x-last.x
        if(row.y-last.y>em*1.68 || indent>em*1.4 || (sentence.test(last.value) && (indent>em*.46 || row.width>last.width+em*2.6))) flush()
      }
      if (!paragraph.length) y=row.y
      paragraph.push(text)
    }
    last=row
  }
  flush()
  return out
}

function readZone(rows:Row[],width:number,em:number,rtl:boolean,images:Illustration[]) {
  const out:Block[]=[]
  // Full-width illustrations below both columns belong after both columns.
  const lastLine=rows.at(-1)?.y ?? -Infinity
  const trailing=images.filter(i=>i.y>lastLine)
  images=images.filter(i=>i.y<=lastLine)
  const cut=gutter(rows,width,em)
  const left:Run[]=[],rightSide:Run[]=[]
  const flush=(until:number)=>{
    const figures=images.filter(i=>i.y<until)
    images=images.filter(i=>i.y>=until)
    const append=(col:Run[],isRight:boolean)=>{
      const group=blocks(col,em)
      for(const figure of figures) {
        if ((cut!==null && figure.x>=cut)!==isRight) continue
        group.push({y:figure.y,text:'',html:'<figure><img alt="" src="'+figure.src+'"></figure>'})
      }
      group.sort((a,b)=>a.y-b.y)
      for(const b of group) out.push(b)
    }
    if(rtl) append(rightSide,true)
    append(left,false)
    if(!rtl) append(rightSide,true)
    left.length=rightSide.length=0
  }
  for(const row of rows) {
    if (cut===null) left.push(joinWords(row.cells))
    else if (row.cells.some(c=>c.x<cut && right(c)>cut)) {
      flush(row.y)
      out.push(...blocks([joinWords(row.cells)],em))
    } else {
      const a=row.cells.filter(c=>c.x<cut)
      const b=row.cells.filter(c=>c.x>=cut)
      if(a.length) left.push(joinWords(a))
      if(b.length) rightSide.push(joinWords(b))
    }
  }
  flush(Infinity)
  for (const f of trailing.sort((a,b)=>a.y-b.y)) {
    out.push({y:f.y,text:'',html:'<figure><img alt="" src="'+f.src+'"></figure>'})
  }
  return out
}

// Source annotations, URLs, operators and font names are never serialized as HTML.
export function reflow({index,width,runs,images=[]}:PageInput):Section {
  const clean=runs.filter(r=>r.value.trim() && [r.x,r.y,r.width,r.size].every(Number.isFinite) && r.size>0)
  const rows=lines(clean,width)
  const em=median(clean.map(c=>c.size))
  const rtl=clean.reduce((n,c)=>n+(c.rtl?1:-1)*c.value.length,0)>0
  const out:Block[]=[]
  const figures=images.filter(i=>/^data:image\/jpeg;base64,[\da-z+/=]+$/i.test(i.src))
  let anchor=0, start=-Infinity
  const flush=(i:number)=>{
    const end=rows[i]?.y ?? Infinity
    const slice=readZone(rows.slice(anchor,i),width,em,rtl,figures.filter(f=>f.y>=start&&f.y<end))
    for(const block of slice) out.push(block)
    start=end
  }
  for(let i=0;i<rows.length;i++) {
    const end=tableEnd(rows,i,em)
    if(end===i) continue
    flush(i)
    const table=rows.slice(i,end).map(r=>rtl ? [...r.cells].reverse():r.cells)
    const html=table.map(cells=>'<tr>'+cells.map(c=>'<td dir="auto">'+escapeText(c.value)+'</td>').join('')+'</tr>').join('')
    out.push({y:rows[i].y,html:'<table><tbody>'+html+'</tbody></table>',text:table.map(r=>r.map(c=>c.value).join('\t')).join('\n')})
    anchor=end
    i=end-1
  }
  flush(rows.length)
  return {
    id:'pdf-'+(index+1),title:String(index+1),
    dir:rtl?'rtl':'auto',html:out.map(b=>b.html).join(''),
    text:out.map(b=>b.text).filter(Boolean).join('\n\n'),
  }
}

export function ocrSection(index:number,input:string):Section {
  const text=input.trim().slice(0,250000)
  return {id:'pdf-'+(index+1),title:String(index+1),text,dir:'auto',
    html:text.split(/\n\s*\n/).map(p=>'<p dir="auto">'+escapeText(p.trim().replace(/\n/g,' '))+'</p>').join('')}
}
