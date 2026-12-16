/** IFF signature identifies a candidate; the bounded decoder checks the container and payload. */
export function isDjvuHeader(bytes:Uint8Array){
 if(bytes.length<16)return false
 const four=(i:number,s:string)=>[...s].every((c,j)=>bytes[i+j]===c.charCodeAt(0))
 return four(0,'AT&T')&&four(4,'FORM')&&(four(12,'DJVU')||four(12,'DJVM'))
}
