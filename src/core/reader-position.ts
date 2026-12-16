export const clamp=(n:number,min=0,max=1)=>Number.isFinite(n)?Math.min(max,Math.max(min,n)):min
export function readingPercent(section:number,ratio:number,count:number){
 return count<1?0:Math.round(100*clamp((section+clamp(ratio))/count))
}
export function findTextRange(root:HTMLElement,quote:string,near=0):Range|undefined {
 if(!quote)return
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT)
 const nodes:Text[]=[];const starts:number[]=[];let body='';let n:Node|null
 while(n=walker.nextNode()){nodes.push(n as Text);starts.push(body.length);body+=n.textContent??''}
 const matches:number[]=[]
 for(let i=body.indexOf(quote);i>=0;i=body.indexOf(quote,i+quote.length)){matches.push(i);if(matches.length===500)break}
 if(!matches.length)return
 const target=clamp(near)*body.length
 const start=matches.reduce((a,b)=>Math.abs(b-target)<Math.abs(a-target)?b:a)
 const end=start+quote.length
 const nodeIndex=(x:number)=>{let lo=0,hi=starts.length-1;while(lo<hi){const m=Math.ceil((lo+hi)/2);if(starts[m]<=x)lo=m;else hi=m-1}return lo}
 const a=nodeIndex(start),b=nodeIndex(end-1),r=new Range()
 r.setStart(nodes[a],start-starts[a]);r.setEnd(nodes[b],end-starts[b]);return r
}
