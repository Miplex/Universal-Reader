import {useEffect,useRef,useState} from 'react'
import {getCover,titleOf,displayFormat,type Book} from '.'

// Covers are fetched only when close to view. Internal data URLs never become
// external resource links, and unmounting the card releases its Blob URL.
export function BookArt({book}:{book:Book}) {
  const target = useRef<HTMLSpanElement>(null)
  const [url,setUrl] = useState<string>()
  useEffect(()=>{
    let live = true, current:string|undefined
    setUrl(undefined)
    if (!book.hasCover || !target.current) return
    const load = async()=>{
      const blob = await getCover(book.id).catch(()=>undefined)
      if (live && blob) {
        current = URL.createObjectURL(blob)
        setUrl(current)
      }
    }
    let observer:IntersectionObserver|undefined
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(items=>{
        if (items.some(e=>e.isIntersecting)) { observer?.disconnect(); void load() }
      },{rootMargin:'200px'})
      observer.observe(target.current)
    } else void load()
    return ()=>{ live = false; observer?.disconnect(); if (current) URL.revokeObjectURL(current) }
  },[book.id,book.hasCover,book.fileRevision])
  const seed = [...book.name].reduce((n,c)=>(n*31+c.charCodeAt(0))>>>0,0)
  return <span ref={target} className={'ur-cover ur-art'+seed%5} aria-hidden="true">
    {url?<img src={url} alt="" loading="lazy" decoding="async" onError={()=>setUrl(undefined)}/>:
      <span className="ur-cover-type">
        <small>{displayFormat(book.format)}</small>
        <bdi>{titleOf(book)}</bdi>
        <svg viewBox="0 0 140 76" fill="none" aria-hidden="true">
          {Array.from({length:9},(_,n)=><path key={n} d={`M-5 ${n*5+18} Q15 ${n*3+40} 57 ${n*5+16} T145 ${n*4+27}`} stroke="currentColor" strokeWidth=".95" opacity=".5"/>)}
          <circle cx={seed%2===0?87:109} cy="17" r="12" fill="currentColor" opacity=".68"/>
        </svg>
      </span>}
  </span>
}

export function ShelfArt() {
  return <svg className="ur-shelf-art" viewBox="0 0 390 220" aria-hidden="true" fill="none">
    <defs>
      <linearGradient id="ur-paper" x1="0" y1="0" x2="1" y2=".8">
        <stop stopColor="var(--card)"/><stop offset="1" stopColor="var(--bg)"/>
      </linearGradient>
    </defs>
    <path d="M32 179Q61 132 74 84Q111 9 189 24Q262-6 310 62Q325 108 363 180Z" fill="var(--primary)" fillOpacity=".08"/>
    <circle cx="262" cy="60" r="30" fill="var(--accent)" fillOpacity=".26"/>
    <path d="M15 179H375M42 190H139M255 190H339" stroke="var(--primary)" strokeOpacity=".3" strokeLinecap="round" strokeWidth="1.6"/>
    <path d="M55 179Q54 121 32 109Q26 142 55 157M55 171Q56 132 83 127Q85 145 55 163M342 178Q324 129 358 101Q365 129 339 157M338 165Q332 127 316 130Q313 148 338 157" fill="var(--primary)" fillOpacity=".24" stroke="var(--primary)" strokeWidth="1.8" strokeLinecap="round"/>
    <g strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      <path d="M74 97Q134 79 195 112Q256 79 316 97L335 175Q265 151 206 184H184Q125 151 55 175Z" stroke="var(--primary)" fill="var(--primary)"/>
      <path d="M78 92Q134 75 195 108Q256 75 312 92L328 168Q264 143 195 181Q126 143 62 168Z" fill="url(#ur-paper)" stroke="var(--primary)"/>
      <path d="M84 79Q143 67 195 101Q247 67 306 79L320 157Q255 137 195 178Q135 137 70 157Z" fill="url(#ur-paper)" stroke="var(--primary)"/>
      <path d="M95 64Q164 65 195 101Q237 57 293 63L305 146Q249 132 195 178Q141 132 82 146Z" fill="url(#ur-paper)" stroke="var(--primary)"/>
      <path d="M195 101V178Q142 139 82 146" stroke="var(--primary)"/>
      <g stroke="var(--secondary)" strokeOpacity=".38">
        {[0,1,2,3,4].map(n=><path key={n} d={`M${110-n*1.5} ${87+n*10}Q150 ${88+n*10} 177 ${111+n*10}M213 ${111+n*10}Q245 ${86+n*10} ${278+n} ${85+n*10}`}/>)}
      </g>
      <path d="M247 144L258 139L261 170L253 165L246 175Z" fill="var(--accent)"/>
      <path d="M176 64Q190 43 201 67Q210 46 221 45M126 47Q137 36 143 48Q146 40 153 38" stroke="var(--primary)" />
    </g>
  </svg>
}
