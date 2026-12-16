import {Component,type ReactNode,type RefObject} from 'react'

export const contentBlocks=(root:HTMLElement)=>Array.from(
  root.querySelector('[data-section-content]')?.querySelectorAll<HTMLElement>(
    'p,h1,h2,h3,h4,h5,h6,li,table,figure,pre,blockquote'
  )??[],
)
function firstVisible(blocks:HTMLElement[],top:number) {
  let lo=0,hi=blocks.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(blocks[mid].getBoundingClientRect().bottom<top)lo=mid+1
    else hi=mid
  }
  return lo
}
function textNodes(block:HTMLElement){
  const walk=document.createTreeWalker(block,NodeFilter.SHOW_TEXT)
  let node:Node|null
  const nodes:Text[]=[]
  while((node=walk.nextNode()))if(node.textContent?.trim())nodes.push(node as Text)
  return nodes
}
function rectAt(range:Range,node:Text,offset:number) {
  range.setStart(node,offset)
  range.setEnd(node,offset+1)
  return range.getBoundingClientRect()
}
function anchorIn(block:HTMLElement,y:number) {
  const range=document.createRange()
  let base=0
  for(const node of textNodes(block)){
    const length=node.length
    const first=rectAt(range,node,0)
    const last=rectAt(range,node,length-1)
    if(last.height&&last.bottom>=y){
      let lo=0,hi=length-1
      if(first.height&&first.bottom<y){
        while(lo<hi){
          const mid=(lo+hi)>>1
          if(rectAt(range,node,mid).bottom<y)lo=mid+1
          else hi=mid
        }
      }
      const rect=rectAt(range,node,lo)
      if(rect.height)return {offset:base+lo,top:rect.top}
    }
    base+=length
  }
}
function offsetTop(block:HTMLElement,offset:number){
  for(const node of textNodes(block)){
    if(offset<node.length){
      const r=rectAt(document.createRange(),node,offset)
      if(r.height)return r.top
      break
    }
    offset-=node.length
  }
}

export function locatorAt(blocks:HTMLElement[],top:number) {
  const index=firstVisible(blocks,top)
  const block=blocks[index]
  if(!block)return
  const anchor=anchorIn(block,top)
  return anchor&&anchor.offset>0?'t'+index+':'+anchor.offset:'b'+index
}

export function restoreTextLocator(scroll:HTMLElement,article:HTMLElement,id:string){
  const found=/^t(\d+):(\d+)$/.exec(id)
  if(!found)return false
  const block=contentBlocks(article)[Number(found[1])]
  if(!block)return false
  scroll.scrollTop+=(offsetTop(block,Number(found[2]))??block.getBoundingClientRect().top)-scroll.getBoundingClientRect().top-20
  return true
}

type Props={
  scroll:RefObject<HTMLDivElement|null>
  article:RefObject<HTMLElement|null>
  layout:string
  section:unknown
  blocks:typeof contentBlocks
  children:ReactNode
}
type Snapshot={block:HTMLElement;offset?:number;inset:number}

// React captures the visible text before applying new CSS. This also works
// with the settings drawer covering the document on a phone (no hit testing).
export class TextLayoutAnchor extends Component<Props,Record<string,never>,Snapshot|null> {
  getSnapshotBeforeUpdate(previous:Props):Snapshot|null{
    const {scroll,article,layout,section,blocks}=this.props
    const port=scroll.current,root=article.current
    if(!port||!root||port.scrollTop<1||previous.section!==section||previous.layout===layout)return null
    const top=port.getBoundingClientRect().top
    const list=blocks(root)
    const index=firstVisible(list,top+20)
    const block=list[index]
    if(!block)return null
    const anchor=anchorIn(block,top+20)
    return {block,offset:anchor?.offset,inset:(anchor?.top??block.getBoundingClientRect().top)-top}
  }
  componentDidUpdate(_p:Props,_s:Record<string,never>,snapshot:Snapshot|null){
    const port=this.props.scroll.current
    if(!snapshot||!port||!port.contains(snapshot.block))return
    const {block,offset,inset}=snapshot
    const top=offset===undefined?undefined:offsetTop(block,offset)
    port.scrollTop+=(top??block.getBoundingClientRect().top)-port.getBoundingClientRect().top-inset
  }
  render(){return this.props.children}
}
