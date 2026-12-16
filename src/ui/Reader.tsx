import {lazy,Suspense,useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import type {CSSProperties} from 'react'
import {useAppearance} from '../appearance/provider'
import {defaultReader,mergeBookTypography,readerVars,typographyOf,type BookTypography,type TypographyPatch} from '../appearance/model'
import {contentBlocks,locatorAt,restoreTextLocator,TextLayoutAnchor} from './TextLayoutAnchor'
import {ArrowLeft,ArrowRight,BookOpen,Bookmark,ChevronLeft,ChevronRight,Expand,List,MessageSquare,Minimize,Search,Type,X} from 'lucide-react'
import type {FlowDoc,Lang,Locator,Section} from '../core/model'
import {label,translator,type Key} from '../core/i18n'
import {clamp,findTextRange,readingPercent} from '../core/reader-position'
import {deleteAnnotation,getBook,getFile,listAnnotations,markOpened,newRecordId,saveAnnotation,saveBookCover,updateBook,updateBookTypography,type Annotation,type Book} from '../storage'
import type {PdfDoc} from '../pdf'
import type {DjvuDoc} from '../djvu'
import {useBackLayer} from '../platform/back'
import {registerFonts} from '../formats/fonts'
import type {Destination,Direction,PageLayout} from '../core/navigation'
import {useReaderNavigation} from './useReaderNavigation'
import {usePageSwipe} from './usePageSwipe'
import './navigation.css'
const DjvuView=lazy(()=>import('../djvu/DjvuView'))
const PdfView=lazy(()=>import('../pdf/PdfView'))
const Appearance=lazy(()=>import('../appearance/Settings'))
type Document={kind:'flow',flow:FlowDoc}|{kind:'pdf',paged:PdfDoc}|{kind:'djvu',paged:DjvuDoc}
type OcrLanguage='eng'|'rus'|'tur'|'ara'
const scanLanguages = {eng:'English',rus:'Русский',tur:'Türkçe',ara:'العربية'} as const
const preferredOcr:Record<Lang,OcrLanguage>={en:'eng',ru:'rus',tr:'tur',ar:'ara'}
const modeStorage=(kind:'pdf'|'djvu')=>'ur.'+kind+'-mode'
type Panel='contents'|'search'|'appearance'|'notes'
type Found={index:number,snippet:string,quote:string,near:number}
type Selection={quote:string,locator:Locator}
const langOptions:('auto'|'ltr'|'rtl')[]=['auto','ltr','rtl']
const pageLabel=(n:number,l:Lang)=>label(n,l)
function anchorElement(a:HTMLElement|null,id:string){
 if(!a)return null
 if(/^b\d+$/.test(id))return contentBlocks(a)[Number(id.slice(1))]??null
 const target=document.getElementById(id)
 return target&&a.contains(target)?target:null
}
function scrollToElement(s:HTMLDivElement,n:HTMLElement){
 s.scrollTop+=n.getBoundingClientRect().top-s.getBoundingClientRect().top-8
}
export default function Reader({id,lang,onClose,initial}:{id:string;lang:Lang;onClose:()=>void;initial?:Locator}){
 const t=translator(lang)
 const [book,setBook]=useState<Book>()
 const {reader:defaults}=useAppearance()
 const [typography,setTypography]=useState<BookTypography>({})
 const reader={...defaults,...typography}
 const changeTypography=(patch:TypographyPatch|null)=>{
   setTypography(before=>mergeBookTypography(before,patch))
   void updateBookTypography(id,patch).catch(()=>setNotice('saveError'))
 }
 const [doc,setDoc]=useState<Document>()
 const [error,setError]=useState<Key>()
 const [index,setIndex]=useState(0)
 const [ratio,setRatio]=useState(0)
 const [pdfMode,setPdfMode]=useState<'original'|'adaptive'>('original')
 const [section,setSection]=useState<Section>()
 const joinedScript=useMemo(()=>Boolean(section&&/[\u0600-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/.test(section.text)),[section])
 const renderedIndex=useRef(-1)
 const [panel,setPanel]=useState<Panel>()
 const [focus,setFocus]=useState(false)
 const [notes,setNotes]=useState<Annotation[]>([])
 const [selection,setSelection]=useState<Selection>()
 const [draft,setDraft]=useState<Selection>()
 useBackLayer(!!draft,()=>setDraft(undefined),100)
 useBackLayer(!!selection&&!draft,()=>{window.getSelection()?.removeAllRanges();setSelection(undefined)},80)
 useBackLayer(!!panel,()=>setPanel(undefined),50)
 useBackLayer(focus,()=>setFocus(false),30)
 const [note,setNote]=useState('')
 const [notice,setNotice]=useState<Key>()
 const [query,setQuery]=useState('')
 const [results,setResults]=useState<Found[]>([])
 const [searching,setSearching]=useState(false)
 const [goto,setGoto]=useState('')
 const [direction,setDirection]=useState<'auto'|'ltr'|'rtl'>('auto')
 const [bookFonts,setBookFonts]=useState(()=>localStorage.getItem('ur.book-fonts')!=='off')
 const customFamily=typography.font!==undefined||defaults.font!==defaultReader.font
 const useBookFonts=bookFonts&&!customFamily
 useEffect(()=>doc?.kind==='flow'&&useBookFonts?registerFonts(doc.flow):undefined,[doc,useBookFonts])
 const [ocrText,setOcrText]=useState<{ocr:string;scanning:string;noText:string;ocrFailure:string}>()
 const [ocrLang,setOcrLang]=useState<OcrLanguage>(()=>{
   const saved=localStorage.getItem('ur.djvu-ocr')
   return saved&&Object.hasOwn(scanLanguages,saved)?saved as OcrLanguage:preferredOcr[lang]
 })
 const [scanning,setScanning]=useState(false)
 const [sectionFailed,setSectionFailed]=useState(false)
 const [scanError,setScanError]=useState(false)
 const abortScan=useRef<AbortController|undefined>(undefined)
 const scroll=useRef<HTMLDivElement>(null)
 const article=useRef<HTMLElement>(null)
 const view=useRef<HTMLDivElement>(null)
 const pending=useRef<{locator:Locator;quote?:string;near?:number}|undefined>(undefined)
 const position=useRef<Locator>({section:0,ratio:0})
 const currentDoc=useRef<Document|undefined>(undefined)
 const dirty=useRef(false)
 const [layout,setLayout]=useState<PageLayout>('continuous')
 const [thumbnails,setThumbnails]=useState(false)
 const drawer=useRef<HTMLElement>(null)
 const returnFocus=useRef<HTMLElement|null>(null)
 const writeTimer=useRef<number|undefined>(undefined)
 const count=doc?.kind==='flow'?doc.flow.sections.length:doc?.paged.pageCount??0
 const saveProgress=useCallback(()=>{
  if(!dirty.current)return
  dirty.current=false
  const d=currentDoc.current
  if(!d)return
  const p=position.current
  const total=d.kind==='flow'?d.flow.sections.length:d.paged.pageCount
  void updateBook(id,{progress:p,percent:readingPercent(p.section,p.ratio,total)}).catch(()=>setNotice('saveError'))
 },[id])
 const remember=useCallback((p:Locator)=>{
  position.current=p
  dirty.current=true
  window.clearTimeout(writeTimer.current)
  writeTimer.current=window.setTimeout(saveProgress,280)
 },[saveProgress])
 useEffect(()=>{
  let alive=true;let active:PdfDoc|DjvuDoc|undefined
  const loading=new AbortController()
  ;(async()=>{
   try{
    const [b,file,ann]=await Promise.all([getBook(id),getFile(id),listAnnotations(id)])
    if(!b||!file)throw new Error('invalid')
    let loaded:Document
    // A provisional shelf record only has a fast hint. Resolve the actual
    // signature on early opens rather than feeding it to the wrong adapter.
    const format=b.importStatus
      ?await (await import('../formats')).detect(new File([file],b.name,{type:file.type}),loading.signal)
      :b.format
    loading.signal.throwIfAborted()
    if(format==='pdf'){
     const pdf=await (await import('../pdf')).openPdf(file,{signal:loading.signal})
     active=pdf;loaded={kind:'pdf',paged:pdf}
    }else if(format==='djvu'){
     const djvu=await (await import('../djvu')).openDjvu(file,id,loading.signal)
     active=djvu;loaded={kind:'djvu',paged:djvu}
    }else loaded={kind:'flow',flow:await (await import('../formats')).openFlow(file,format,loading.signal)}
    if(!alive){await active?.destroy();return}
    const total=loaded.kind==='flow'?loaded.flow.sections.length:loaded.paged.pageCount
    if(!total)throw new Error('invalid')
    const p=initial??b.progress??{section:0,ratio:0}
    position.current={section:Math.floor(clamp(p.section,0,total-1)),ratio:clamp(p.ratio),anchor:p.anchor}
    pending.current={locator:position.current}
    setBook(b);setTypography(mergeBookTypography(undefined,b.typography??{}));setIndex(position.current.section);setRatio(position.current.ratio);setNotes(ann)
    if(loaded.kind!=='flow')setPdfMode(localStorage.getItem(modeStorage(loaded.kind))==='adaptive'?'adaptive':'original')
    currentDoc.current=loaded;setDoc(loaded)
    try{await markOpened(id)}catch{if(alive)setNotice('saveError')}
   }catch(e){
    if(active)void active.destroy().catch(()=>{})
    if(alive)setError(e instanceof Error&&(e.message==='tooLarge'||e.message==='protected')?e.message:'error')
   }
  })()
  const onHide=()=>{if(document.visibilityState==='hidden')saveProgress()}
  document.addEventListener('visibilitychange',onHide)
  window.addEventListener('pagehide',saveProgress)
  return()=>{alive=false;loading.abort();window.clearTimeout(writeTimer.current);saveProgress();document.removeEventListener('visibilitychange',onHide);window.removeEventListener('pagehide',saveProgress);abortScan.current?.abort();if(active)void active.destroy().catch(()=>{})}
 },[id,initial,saveProgress])
 // Metadata may finish after a pending record has already been opened.
 useEffect(()=>{
  let alive=true
  const refresh=()=>void getBook(id).then(next=>{if(alive&&next)setBook(next)},()=>{})
  window.addEventListener('ur:library-changed',refresh)
  return()=>{alive=false;window.removeEventListener('ur:library-changed',refresh)}
 },[id])
 // On the conservative import path the PDF becomes ready without rasterizing
 // a cover. Only attempt the thumbnail if the user actually opens that book.
 useEffect(()=>{
  if(doc?.kind!=='pdf'||!book||book.hasCover||book.importStatus||scanning)return
  let alive=true
  const timer=window.setTimeout(()=>{
   if(document.hidden)return
   void doc.paged.cover().then(cover=>{
    if(alive&&cover)return saveBookCover(id,book.fileRevision,cover)
   }).catch(()=>{/* covers are optional */})
  },2500)
  return()=>{alive=false;window.clearTimeout(timer)}
 },[doc,book?.hasCover,book?.importStatus,book?.fileRevision,id,scanning])
 const flowVisible=doc?.kind==='flow'||pdfMode==='adaptive'
 const paged=doc?.kind!=='flow'?doc?.paged:undefined
 const isDjvu=doc?.kind==='djvu'
 useEffect(()=>{
  let live=true
  renderedIndex.current=-1;setSection(undefined);setSectionFailed(false);setScanError(false);setScanning(false)
  if(doc?.kind==='flow'){renderedIndex.current=index;setSection(doc.flow.sections[index])}
  if(paged&&pdfMode==='adaptive'){
   void import('../pdf/strings').then(m=>{if(live)setOcrText(m.pdfText(lang))})
   void paged.section(index).then(s=>{if(live){renderedIndex.current=index;setSection(s)}},()=>{if(live)setSectionFailed(true)})
  }
  return()=>{live=false;abortScan.current?.abort()}
 },[doc,paged,index,pdfMode,lang])
 const commit=useCallback(({locator:p,quote,near}:Destination,observed:boolean)=>{
  setRatio(p.ratio);setIndex(p.section);remember(p)
  if(observed)return
  const anchor=p.anchor
  pending.current={locator:p,quote,near}
  setSelection(undefined)
  if(p.section===index&&scroll.current){
   const s=scroll.current
   if(anchor){const node=anchorElement(article.current,anchor);if(node)scrollToElement(s,node);else if(article.current)restoreTextLocator(s,article.current,anchor)}
   else if(quote&&article.current){const r=findTextRange(article.current,quote,near);if(r)s.scrollTop+=r.getBoundingClientRect().top-s.getBoundingClientRect().top-30}
   else s.scrollTop=(s.scrollHeight-s.clientHeight)*p.ratio
   pending.current=undefined
  }
  setGoto('')
 },[index,remember])
 // In a flowing book a hardware key covers one screen with a little overlap;
 // only cross a section at the edge. The explicit toolbar still steps chapters.
 const flowStep=(step:Direction):Locator=>{
  const s=scroll.current
  const current=position.current.section
  if(s&&current===renderedIndex.current){
   const range=s.scrollHeight-s.clientHeight
   if(range>1&&(step>0?s.scrollTop<range-1:s.scrollTop>1))
    return {section:current,ratio:clamp((s.scrollTop+step*s.clientHeight*.9)/range)}
  }
  return {section:current+step,ratio:step>0?0:1}
 }
 const navigation=useReaderNavigation({
  state:{id,count,mode:doc?.kind==='flow'?'flow':pdfMode==='adaptive'?'adaptive':layout,
   overlay:draft?'modal':panel?'drawer':thumbnails?'thumbnails':undefined,selecting:!!selection},
  position,index,rtl:lang==='ar',reverseSwipe:lang==='ar'&&(isDjvu||flowVisible),
  commit,flowStep,search:()=>{setPanel('search');setFocus(false)},
 })
 const {go,observe}=navigation
 const flowSwipe=usePageSwipe(navigation.swipe,flowVisible?'flow':'off')
 useLayoutEffect(()=>{
  const s=scroll.current,a=article.current,p=pending.current
  if(!s||!a||!p||p.locator.section!==index||!section||renderedIndex.current!==index)return
  s.scrollTop=(s.scrollHeight-s.clientHeight)*p.locator.ratio
  if(p.locator.anchor){const n=anchorElement(a,p.locator.anchor);if(n)scrollToElement(s,n);else restoreTextLocator(s,a,p.locator.anchor)}
  if(p.quote){const r=findTextRange(a,p.quote,p.near);if(r)s.scrollTop+=r.getBoundingClientRect().top-s.getBoundingClientRect().top-30}
  pending.current=undefined
 },[section,index,flowVisible])
 useEffect(()=>{
  const s=scroll.current
  if(!s||!flowVisible||!section)return
  let active=false
  const blocks=article.current?contentBlocks(article.current):[]
  let generation=0
  const onScroll=()=>{
   if(!active||generation)return
   generation=requestAnimationFrame(()=>{
    generation=0
    const value=clamp(s.scrollTop/Math.max(1,s.scrollHeight-s.clientHeight))
    const anchor=value>.025&&value<.98?locatorAt(blocks,s.getBoundingClientRect().top+20):undefined
    // A queued frame from the previous section cannot rewind a new turn.
    if(position.current.section===index)
     observe(index,value,anchor)
   })
  }
  const frame=requestAnimationFrame(()=>{active=true})
  s.addEventListener('scroll',onScroll,{passive:true})
  return()=>{cancelAnimationFrame(frame);cancelAnimationFrame(generation);s.removeEventListener('scroll',onScroll)}
 },[flowVisible,index,section,observe])
 useEffect(()=>{
  const host=view.current
  const hi=(CSS as unknown as {highlights?:Map<string,unknown>}).highlights
  const ctor=(window as unknown as {Highlight?:new(...ranges:Range[])=>unknown}).Highlight
  if(!host||!hi||!ctor)return
  let raf=0
  const repaint=()=>{
   cancelAnimationFrame(raf)
   raf=requestAnimationFrame(()=>{
    const ranges:Range[]=[]
    for(const a of notes){
     if(!a.quote||a.kind==='bookmark')continue
     const root=flowVisible&&a.locator.section===index?article.current:!flowVisible?host.querySelector<HTMLElement>(`[data-pdf-index="${a.locator.section}"] .textLayer`):null
     if(root){const r=findTextRange(root,a.quote,a.locator.anchor?.startsWith('q')?Number(a.locator.anchor.slice(1)):a.locator.ratio);if(r)ranges.push(r)}
    }
    hi.set('ur-annotations',new ctor(...ranges))
   })
  }
  const observer=new MutationObserver(repaint)
  observer.observe(host,{subtree:true,childList:true})
  repaint()
  return()=>{observer.disconnect();cancelAnimationFrame(raf);hi.delete('ur-annotations')}
 },[doc,index,flowVisible,section,notes])
 useEffect(()=>{
  const host=view.current
  if(!host)return
  let timer=0
  const selected=()=>{
   window.clearTimeout(timer)
   timer=window.setTimeout(()=>{
    const sel=window.getSelection()
    const txt=sel?.toString().trim().slice(0,800)
    const node=sel?.rangeCount?sel.getRangeAt(0).commonAncestorContainer:null
    if(!txt||!node||!host.contains(node)){setSelection(undefined);return}
    const element=node instanceof Element?node:node.parentElement
    const page=element?.closest<HTMLElement>('[data-pdf-index]')
    const section=page?Number(page.dataset.pdfIndex):index
    const root=flowVisible?article.current:page?.querySelector<HTMLElement>('.textLayer')
    let f=position.current.ratio
    if(root&&sel?.rangeCount){
     const original=sel.getRangeAt(0),r=new Range()
     if(root.contains(original.startContainer)){r.selectNodeContents(root);r.setEnd(original.startContainer,original.startOffset);f=clamp(r.toString().length/Math.max(1,root.textContent?.length??1))}
    }
    setSelection({quote:txt,locator:{section,ratio:position.current.ratio,anchor:`q${f}`}})
   },100)
  }
  document.addEventListener('selectionchange',selected)
  return()=>{document.removeEventListener('selectionchange',selected);window.clearTimeout(timer)}
 },[doc,index,flowVisible])
 const locate=(p:Locator,q?:string)=>go(p.section,p.ratio,q?undefined:p.anchor,q,q&&p.anchor?.startsWith('q')?Number(p.anchor.slice(1)):p.ratio)
 useEffect(()=>{
  const q=query.trim()
  if(!doc||panel!=='search'||q.length<2){setResults([]);setSearching(false);return}
  let canceled=false
  const timeout=window.setTimeout(async()=>{
   const found:Found[]=[];setSearching(true);setResults([])
   try{
    for(let i=0;i<count&&found.length<100;i++){
     if(canceled)return
     const text=(doc.kind==='flow'?doc.flow.sections[i].text:(await doc.paged.section(i,false)).text)
     const pattern=q.toLocaleLowerCase(),value=text.toLocaleLowerCase()
     for(let j=value.indexOf(pattern);j!==-1&&found.length<100;j=value.indexOf(pattern,j+pattern.length)){
      found.push({index:i,quote:text.slice(j,j+q.length),snippet:text.slice(Math.max(0,j-45),j+q.length+70),near:j/Math.max(1,text.length)})
     }
     if(i%5===0){if(!canceled)setResults([...found]);await new Promise(resolve=>setTimeout(resolve,0))}
    }
    if(!canceled)setResults(found)
   }catch{if(!canceled)setNotice('error')}
   finally{if(!canceled)setSearching(false)}
  },240)
  return()=>{canceled=true;window.clearTimeout(timeout)}
 },[doc,panel,count,query])
 const togglePanel=(p:Panel)=>{if(panel!==p)returnFocus.current=document.activeElement as HTMLElement;setPanel(panel===p?undefined:p);setFocus(false)}
 useEffect(()=>{if(panel)(drawer.current?.querySelector<HTMLElement>('[data-testid=reader-query]')??drawer.current?.querySelector<HTMLElement>('button'))?.focus();else if(returnFocus.current?.isConnected){returnFocus.current.focus();returnFocus.current=null}},[panel])
 useEffect(()=>{if(!notice)return;const k=window.setTimeout(()=>setNotice(undefined),2200);return()=>window.clearTimeout(k)},[notice])
 const annotate=async(kind:Annotation['kind'],selected?:Selection,value?:string)=>{
  try{
   const a:Annotation={id:newRecordId(),bookId:id,locator:selected?.locator??position.current,kind,quote:selected?.quote,note:value,created:Date.now()}
   await saveAnnotation(a);setNotes(await listAnnotations(id));setNotice('saved');window.getSelection()?.removeAllRanges();setSelection(undefined);setDraft(undefined)
  }catch{setNotice('saveError')}
 }
 const startNote=()=>{setDraft(selection??{quote:'',locator:position.current});setNote('')}
 const setMode=(mode:'original'|'adaptive')=>{
  if(pdfMode===mode||!doc||doc.kind==='flow')return
  pending.current={locator:position.current};setThumbnails(false);setSelection(undefined);setPdfMode(mode);localStorage.setItem(modeStorage(doc.kind),mode)
 }
 const scan=async()=>{
  if(!doc||doc.kind==='flow'||scanning)return
  const c=new AbortController();abortScan.current=c;setScanning(true);setScanError(false)
  try{const s=await(doc.kind==='djvu'?doc.paged.scan(index,c.signal,ocrLang):doc.paged.scan(index,c.signal));if(!c.signal.aborted)setSection(s)}
  catch{if(!c.signal.aborted)setScanError(true)}
  finally{if(!c.signal.aborted)setScanning(false)}
 }
 const rtl=lang==='ar'
 const title=book?.meta.title||book?.name||'Universal Reader'
 const titleOf=(i:number)=>doc?.kind==='flow'?doc.flow.sections[i]?.title||`${t('section')} ${pageLabel(i+1,lang)}`:`${t('page')} ${pageLabel(i+1,lang)}`
 const icon=(test:string,name:Key,Icon:typeof Search,action:()=>void,pressed?:boolean,disabled?:boolean)=>(
  <button type="button" className="icon-btn" data-testid={test} aria-label={t(name)} data-ui-hint={t(name)} aria-pressed={pressed} disabled={disabled} onClick={action}><Icon size={19}/></button>
 )
 return <main className={`reader ${focus?'reader-focused':''} ${panel?'reader-panel-open':''}`} data-testid="reader" data-book-fonts={useBookFonts?"on":"off"} tabIndex={-1}>
  {!focus&&<header className="reader-top">
   {icon('reader-close','back',rtl?ArrowRight:ArrowLeft,onClose)}
   <div className="reader-title"><strong dir="auto">{title}</strong>{book?.meta.author&&<small dir="auto">{book.meta.author}</small>}</div>
   {paged&&<div className="mode-select" aria-label={isDjvu?'DjVu':'PDF'}>
    <button data-testid="reader-original" aria-pressed={pdfMode==='original'} onClick={()=>setMode('original')}>{t(isDjvu?'djvuOriginal':'original')}</button>
    <button data-testid="reader-adaptive" aria-pressed={pdfMode==='adaptive'} onClick={()=>setMode('adaptive')}>{t(isDjvu?'djvuAdaptive':'adaptive')}</button>
   </div>}
  </header>}
  <div className="reader-grid">
   <div ref={view} className="reader-main" data-testid="reader-content">
    {navigation.cue>0&&<span key={navigation.cue} className="reader-turn-cue" aria-hidden="true"/>}
    {error?<div role="alert" className="reader-message">{t(error)}</div>:!doc?<div role="status" className="reader-message"><BookOpen/>{t('loading')}</div>:
     !flowVisible?<Suspense fallback={<div role="status" className="reader-message">{t('loading')}</div>}>
       {doc.kind==='djvu'?<DjvuView doc={doc.paged} index={index} ratio={ratio} onIndex={observe} onChoose={navigation.choose}
        lang={lang} focused={focus} mode={layout==='single'?'single':'continuous'} setMode={setLayout}
        thumbnails={thumbnails} setThumbnails={setThumbnails} onThumbnail={navigation.thumbnail} swipe={navigation.swipe}/>:
       <PdfView doc={doc.paged} index={index} ratio={ratio} onIndex={observe} onChoose={navigation.choose}
        mode={layout} setMode={setLayout} swipe={navigation.swipe} t={(key:string)=>key in ({page:1,loading:1,error:1})?t(key as Key):key} lang={lang}/>}
     </Suspense>:
     <TextLayoutAnchor scroll={scroll} article={article} section={section} blocks={contentBlocks}
       layout={JSON.stringify([typographyOf(reader),direction,useBookFonts,!!panel])}>
     <div className="flow-scroll" ref={scroll} {...flowSwipe}>
      <article className="reader-article" ref={article} style={readerVars(reader) as CSSProperties}
       data-custom-align={reader.align!=='start'||typography.align!==undefined?'on':undefined} lang={book?.meta.language&&/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(book.meta.language)?book.meta.language:undefined} dir={direction==='auto'?section?.dir??'auto':direction}>
       {pdfMode==='adaptive'&&paged&&<p className="adaptive-notice">{t(isDjvu?'djvuCaveat':'pdfCaveat')}</p>}
       {paged&&section&&paged.canScan(index)&&ocrText&&<div className="scan-box"><p>{scanError?ocrText.ocrFailure:ocrText.noText}</p>
        {isDjvu&&<label className="field">{t('ocrLang')}<select data-testid="djvu-ocr-language" value={ocrLang} disabled={scanning} onChange={e=>{const language=e.target.value as OcrLanguage;setOcrLang(language);localStorage.setItem('ur.djvu-ocr',language)}}>{Object.entries(scanLanguages).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label>}
        <button className="ur-btn" data-testid="reader-ocr" onClick={()=>void scan()} disabled={scanning}>{scanning?ocrText.scanning:isDjvu?t('localOcr'):ocrText.ocr}</button>{scanning&&<button className="ur-btn" data-testid="reader-ocr-cancel" onClick={()=>{abortScan.current?.abort();setScanning(false)}}>{t('cancel')}</button>}</div>}
       {section?<div data-section-content data-joined-script={joinedScript?'on':undefined} dir={direction==='auto'?section.dir??'auto':direction} onClick={e=>{
        const link=(e.target as HTMLElement).closest<HTMLAnchorElement>('a')
        if(!link)return
        e.preventDefault()
        const href=link.getAttribute('href')
        if(href&&!href.startsWith('#'))return
        const dest=href?.slice(1)??'',target=dest.split('--')[0]
        if(doc.kind==='flow'){const found=doc.flow.sections.findIndex(s=>s.id===target);if(found>=0)navigation.follow(found,dest===target?undefined:dest);else if(document.getElementById(dest)&&article.current?.contains(document.getElementById(dest)))navigation.follow(index,dest)}
       }} dangerouslySetInnerHTML={{__html:section.html}}/>:<div role={sectionFailed?'alert':'status'}>{t(sectionFailed?'sectionFailed':'loading')}</div>}
       {count>1&&<div className="end-of-section"><button className="ur-btn" disabled={!navigation.enabled||index===0} onClick={()=>navigation.step(-1)}>{t('prev')}</button><button className="ur-btn" disabled={!navigation.enabled||index===count-1} onClick={()=>navigation.step(1)}>{t('next')}</button></div>}
      </article>
     </div></TextLayoutAnchor>}
   </div>
   {panel&&<aside className="reader-drawer" ref={drawer} aria-label={t(panel==='appearance'?'type':panel==='notes'?'highlights':panel)}>
    <div className="drawer-head"><h2>{t(panel==='appearance'?'type':panel==='notes'?'highlights':panel)}</h2>{icon('reader-panel-close','close',X,()=>setPanel(undefined))}</div>
    {panel==='contents'&&<div className="drawer-body">
     <form className="jump-form" onSubmit={e=>{e.preventDefault();const n=Number(goto);if(Number.isInteger(n)&&n>0&&n<=count&&go(n-1))setPanel(undefined)}}>
      <label>{t(paged?'page':'section')} <input type="number" min="1" max={count} value={goto} onChange={e=>setGoto(e.target.value)} inputMode="numeric"/></label><button className="ur-btn">{t('jump')}</button>
     </form>
     {Array.from({length:Math.min(count,450)},(_,i)=>i).map(i=><button key={i} className="drawer-item" aria-current={index===i?'location':undefined} onClick={()=>{go(i);setPanel(undefined)}}><small>{pageLabel(i+1,lang)}</small><span dir="auto">{titleOf(i)}</span></button>)}
    </div>}
    {panel==='search'&&<div className="drawer-body">
     <label className="field">{t('query')}<input data-testid="reader-query" autoFocus value={query} onChange={e=>setQuery(e.target.value)} type="search" maxLength={150}/></label>
     {searching&&<p role="status">{t('searching')}</p>}
     {!searching&&query.trim().length>=2&&results.length===0&&<p role="status">{t('emptySearch')}</p>}
     {results.map((r,i)=><button key={i} className="drawer-item search-result" onClick={()=>{if(paged&&pdfMode==='original')setMode('adaptive');go(r.index,0,undefined,r.quote,r.near);setPanel(undefined)}}><small dir="auto">{titleOf(r.index)}</small><span dir="auto">{r.snippet}</span></button>)}
     {results.length===100&&<small>{t('clipped')}</small>}
    </div>}
    {panel==='appearance'&&<div className="drawer-body"><label className="field">{t('direction')}<select value={direction} onChange={e=>setDirection(e.target.value as typeof direction)}>{langOptions.map(d=><option key={d} value={d}>{t(d)}</option>)}</select></label>{doc?.kind==='flow'&&Boolean(doc.flow.fonts?.length)&&<label className="book-font-toggle"><input type="checkbox" checked={useBookFonts} disabled={customFamily} onChange={e=>{setBookFonts(e.target.checked);localStorage.setItem('ur.book-fonts',e.target.checked?'on':'off')}}/>{t(customFamily?'personalFontInUse':'bookFonts')}</label>}<Suspense fallback={t('loading')}><Appearance lang={lang} readerOnly documentTypography={flowVisible?{value:typography,change:changeTypography}:undefined} openAdaptive={paged&&!flowVisible?()=>setMode('adaptive'):undefined}/></Suspense></div>}
    {panel==='notes'&&<div className="drawer-body">
     <button className="ur-btn" onClick={startNote}>{t('note')}</button>
     {!notes.length&&<p>{t('noNotes')}</p>}
     {notes.map(a=><div className="annotation-item" key={a.id}><button className="drawer-item" onClick={()=>{locate(a.locator,a.quote);setPanel(undefined)}}><small dir="auto">{titleOf(a.locator.section)}</small><span dir="auto">{a.note||a.quote||t('bookmark')}</span></button><button className="icon-btn" aria-label={t('remove')} onClick={()=>void deleteAnnotation(a.id).then(()=>listAnnotations(id)).then(setNotes,()=>setNotice('saveError'))}><X size={16}/></button></div>)}
    </div>}
   </aside>}
  </div>
  {selection&&!draft&&<div className="selection-tools"><button className="ur-btn" onMouseDown={e=>e.preventDefault()} onClick={()=>void annotate('highlight',selection)}>{t('highlight')}</button><button className="ur-btn" onMouseDown={e=>e.preventDefault()} onClick={startNote}>{t('note')}</button></div>}
  {draft&&<div className="note-overlay"><form role="dialog" aria-label={t('note')} aria-modal="true" className="note-dialog" onSubmit={e=>{e.preventDefault();if(note.trim())void annotate('note',draft,note.trim())}}><h2>{t('note')}</h2>{draft.quote&&<blockquote dir="auto">{draft.quote}</blockquote>}<label className="field">{t('note')}<textarea autoFocus value={note} onChange={e=>setNote(e.target.value)} maxLength={4000} dir="auto"/></label><button className="ur-btn" type="button" onClick={()=>setDraft(undefined)}>{t('cancel')}</button> <button className="ur-btn ur-primary" disabled={!note.trim()}>{t('save')}</button></form></div>}
  {focus?<button className="icon-btn focus-exit" aria-label={t('exitFocus')} data-ui-hint={t('exitFocus')} onClick={()=>setFocus(false)}><Minimize size={20}/></button>:
   <footer className="reader-toolbar" aria-label={t('panel')}>
    <div className="reader-progress" role="progressbar" aria-label={t('panel')} aria-valuenow={readingPercent(index,ratio,count)}><span style={{width:`${readingPercent(index,ratio,count)}%`}}/></div>
    {icon('reader-prev','prev',rtl?ChevronRight:ChevronLeft,()=>navigation.step(-1),undefined,!navigation.enabled||index<=0)}
    <span className="reader-counter" aria-live="polite">{count?`${pageLabel(index+1,lang)} / ${pageLabel(count,lang)}`:'—'}</span>
    {icon('reader-next','next',rtl?ChevronLeft:ChevronRight,()=>navigation.step(1),undefined,!navigation.enabled||index>=count-1)}
    <span className="toolbar-space"/>
    {icon('reader-contents','contents',List,()=>togglePanel('contents'),panel==='contents',!doc)}
    {icon('reader-search','search',Search,()=>togglePanel('search'),panel==='search',!doc)}
    {icon('reader-appearance','type',Type,()=>togglePanel('appearance'),panel==='appearance')}
    {icon('reader-bookmark','bookmark',Bookmark,()=>void annotate('bookmark'),undefined,!doc)}
    {icon('reader-notes','highlights',MessageSquare,()=>togglePanel('notes'),panel==='notes',!doc)}
    {icon('reader-focus','focus',Expand,()=>{setFocus(true);setPanel(undefined)})}
   </footer>}
  {notice&&<div className="reader-toast" role="status">{t(notice)}</div>}
 </main>
}
