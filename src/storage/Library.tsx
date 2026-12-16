import {useBackLayer} from '../platform/back'
import {canPickNative,nativeEnvironment,pickNativeFiles} from '../platform/nativeImport'
import {legacyAndroidImport} from '../platform/importPolicy'
import {nativeError,pickerCopy} from '../platform/importCopy'
import {ImportDiagnosticsPanel} from '../platform/ImportDiagnosticsPanel'
import {newImportId,setImportDevice,traceImport} from '../platform/importDiagnostics'
import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react'
import {
  Archive,ArrowRight,BookOpen,Bookmark,Check,CircleEllipsis,Folder,FolderPlus,
  Heart,Highlighter,LayoutGrid,List,MessageSquareText,Pencil,Plus,Search,Upload
} from 'lucide-react'
import type {Lang,Locator} from '../core/model'
import {imports} from './ImportQueue'
import {shelfIndex} from './searchIndex'
import {ImportStatus} from './ImportStatus'
import {
  displayFormat,listBooks,listCollections,listAnnotations,listVisits,titleOf,updateBook,
  type Book,type Annotation,type Collection,type Visit
} from '.'
import {BookArt,ShelfArt} from './BookArt'
import {BackupDialog,BookDialog,CollectionDialog} from './Dialogs'
import {bytes,count,pct,date,explain,localize,type Word} from './strings'
import './library.css'

type Props = {
  view:'home'|'library'|'collections'|'notes'|'stats'
  lang:Lang
  onOpen:(id:string,locator?:Locator)=>void
}
type Tab = 'all'|'favorites'|'collections'|'history'
type Sort = 'byAdded'|'byOpened'|'byProgress'|'title'|'author'
const tabs:Tab[] = ['all','favorites','collections','history']
const sorts:Sort[] = ['byAdded','byOpened','byProgress','title','author']
const marks = ['allNotes','bookmark','highlight','note'] as const
const markIcons = {bookmark:Bookmark,highlight:Highlighter,note:MessageSquareText}
type Modal = {type:'collection',value?:Collection}|{type:'book',value:Book}|{type:'backup'}
const initialLimit = 42
const openedFirst = (a:Book,b:Book)=>(b.lastOpened||0)-(a.lastOpened||0)
const newest = (a:{created:number},b:{created:number})=>b.created-a.created
const storageEvent = 'ur:library-changed'

function dayKey(when:number) {
  const d = new Date(when)
  return [d.getFullYear(),d.getMonth(),d.getDate()].join('-')
}
function ReadingStats({lang,visits,books,annotations}:{lang:Lang;visits:Visit[];books:Book[];annotations:Annotation[]}) {
  const t = localize(lang)
  const days = new Map<string,number>()
  for (const {created} of visits) {
    const k = dayKey(created)
    days.set(k,(days.get(k)||0)+1)
  }
  const rows:[Word,number][] = [
    ['books',books.length],['started',books.filter(b=>b.lastOpened).length],['days',days.size],['notes',annotations.length]
  ]
  const week = Array.from({length:7},(_,n)=>{
    const day = new Date()
    day.setDate(day.getDate()+n-6)
    return {day,visits:days.get(dayKey(day.getTime()))||0}
  })
  const max = Math.max(1,...week.map(d=>d.visits))
  const dayName = new Intl.DateTimeFormat(lang,{weekday:'short'})
  return <>
    <div className="ur-lib-stats">{rows.map(([name,n])=><div key={name}><strong>{count(n,lang)}</strong>{t(name)}</div>)}</div>
    <section className="ur-lib-graph">
      <h2>{t('week')}</h2>
      <div>{week.map(({day,visits})=><div key={day.getTime()}>
        <b>{count(visits,lang)}</b>
        <div style={{blockSize:Math.max(2,Math.round(110*visits/max))}}/>
        <small>{dayName.format(day)}</small>
      </div>)}</div>
    </section>
  </>
}

export default function Library({view,lang,onOpen}:Props) {
  const t = localize(lang)
  const [books,setBooks] = useState<Book[]>([])
  const [collections,setCollections] = useState<Collection[]>([])
  const [annotations,setAnnotations] = useState<Annotation[]>([])
  const [visits,setVisits] = useState<Visit[]>([])
  const [ready,setReady] = useState(false)
  const [query,setQuery] = useState('')
  const [search,setSearch] = useState('')
  const [tab,setTab] = useState<Tab>(view==='collections'?'collections':'all')
  const [kind,setKind] = useState<typeof marks[number]>('allNotes')
  const [collection,setCollection] = useState<string>()
  const [format,setFormat] = useState('')
  const [sort,setSort] = useState<Sort>('byAdded')
  const [layout,setLayout] = useState<'grid'|'list'>(()=>{try{return localStorage.getItem('ur.library.layout')==='list'?'list':'grid'}catch{return 'grid'}})
  const [limit,setLimit] = useState(initialLimit)
  const [drag,setDrag] = useState(false)
  const [modal,setModal] = useState<Modal>()
  const [error,setError] = useState<Word>()
  const busy = useSyncExternalStore(imports.subscribe,imports.busy)
  const afterRestore = useRef(false)
  const [restored,setRestored] = useState(0)
  const picker = useRef<HTMLInputElement>(null)
  const native = canPickNative()
  const [sdk,setSdk] = useState<number>()
  const [nativeState,setNativeState] = useState<'picker'|'copy'|'transfer'|'register'>()
  const [nativeFailure,setNativeFailure] = useState<Word>()
  const nativeController=useRef<AbortController|undefined>(undefined)
  const htmlPickerOperation=useRef<string|undefined>(undefined)
  const pc=pickerCopy[lang]
  useEffect(()=>{
    const input=picker.current
    const cancelled=()=>{
      const id=htmlPickerOperation.current
      if(id)traceImport(id,'cancelled',{picker:'web',scheme:'none'})
      htmlPickerOperation.current=undefined
    }
    input?.addEventListener('cancel',cancelled)
    return()=>{input?.removeEventListener('cancel',cancelled)}
  },[])
  useEffect(()=>{
    if(!native)return
    let live=true
    void nativeEnvironment().then(env=>{
      if(!env)return
      if(live)setSdk(env.sdk)
      setImportDevice({manufacturer:env.manufacturer,model:env.model,android:env.release,
        sdk:env.sdk,webview:env.webViewVersion})
    }).catch(()=>{})
    return()=>{live=false}
  },[native])
  const refreshId = useRef(0)
  const isStats = view==='stats'
  const isNotes = view==='notes'
  const isHistory = isStats || tab==='history'
  const shelf = view==='home'||view==='library'
  const showCollection = tab==='collections'
  useBackLayer(showCollection&&!!collection,()=>setCollection(undefined),28)
  useBackLayer(shelf&&tab!=='all',()=>setTab('all'),25)
  useBackLayer(isNotes&&kind!=='allNotes',()=>setKind('allNotes'),25)
  const reload = useCallback(async()=>{
    const id = ++refreshId.current
    try {
      const [books,collections,annotations,visits] = await Promise.all([
        listBooks(),listCollections(),isNotes||isStats?listAnnotations():[],isHistory?listVisits():[]
      ])
      if (id !== refreshId.current) return
      imports.recover(books,afterRestore.current)
      afterRestore.current=false
      setBooks(books);setCollections(collections);setAnnotations(annotations.sort(newest));setVisits(visits.sort(newest))
      setReady(true)
      setCollection(value=>collections.some(c=>c.id===value)?value:undefined)
    } catch (err) { setError(explain(err)) }
  },[isNotes,isStats,isHistory])

  useEffect(()=>{
    void reload()
    const refresh = ()=>void reload()
    window.addEventListener(storageEvent,refresh)
    window.addEventListener('focus',refresh)
    return ()=>{refreshId.current++;window.removeEventListener(storageEvent,refresh);window.removeEventListener('focus',refresh)}
  },[reload])
  useEffect(()=>{
    const timeout = window.setTimeout(()=>setSearch(query.trim().toLocaleLowerCase(lang)),140)
    return ()=>window.clearTimeout(timeout)
  },[query,lang])
  useEffect(()=>setLimit(initialLimit),[tab,search,format,sort,kind,collection])
  const prepareIngest = ()=>{
    setError(undefined);setQuery('');setSearch('');setFormat('')
    if(shelf)setTab('all')
    return showCollection&&!shelf?collection:undefined
  }
  const ingest = (files:File[],operation?:string)=>{
    if (!files.length || modal) return
    const into=prepareIngest()
    imports.add(files,into,operation)
  }
  function openHtmlPicker(){
    setNativeFailure(undefined)
    const id=newImportId()
    htmlPickerOperation.current=id
    traceImport(id,'picker',{picker:'web',scheme:'none'})
    picker.current?.click()
  }
  function openNativePicker(){
    if(!native||nativeController.current||modal)return
    const controller=new AbortController()
    nativeController.current=controller
    const into=showCollection&&!shelf?collection:undefined
    setNativeFailure(undefined);setNativeState('picker')
    void pickNativeFiles(async (file,operationId)=>{
      if(controller.signal.aborted)return
      prepareIngest()
      setNativeState('register')
      await imports.addNative(file,operationId,into,controller.signal)
    },{signal:controller.signal,onProgress:stage=>setNativeState(stage.stage)}).then(outcome=>{
      if(outcome.errors.length)setNativeFailure(nativeError(outcome.errors[0]))
    },()=>setNativeFailure('unreadable')).finally(()=>{
      if(nativeController.current===controller){
        nativeController.current=undefined
        setNativeState(undefined)
      }
    })
  }
  const openPicker=()=>native&&legacyAndroidImport(sdk,navigator.userAgent)?openNativePicker():openHtmlPicker()
  const action = useRef(ingest)
  action.current = ingest
  useEffect(()=>{
    const over = (event:DragEvent)=>{
      if (event.dataTransfer?.types.includes('Files')) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDrag(true)
      }
    }
    const leave = (event:DragEvent)=>{ if(!event.relatedTarget) setDrag(false) }
    const drop = (event:DragEvent)=>{
      event.preventDefault();setDrag(false)
      if (event.dataTransfer?.files.length) void action.current(Array.from(event.dataTransfer.files))
    }
    window.addEventListener('dragover',over);window.addEventListener('dragleave',leave);window.addEventListener('drop',drop)
    return ()=>{window.removeEventListener('dragover',over);window.removeEventListener('dragleave',leave);window.removeEventListener('drop',drop)}
  },[])

  const searchIndex = useMemo(()=>shelfIndex(lang),[lang])
  useEffect(()=>searchIndex.warm(books),[books,searchIndex])
  const byId = useMemo(()=>new Map(books.map(book=>[book.id,book])),[books])
  const formatOptions = useMemo(()=>[...new Set(books.map(b=>b.format))].sort(),[books])
  const recent = useMemo(()=>books.filter(b=>b.lastOpened).sort(openedFirst).slice(0,6),[books])
  const items = useMemo(()=>{
    const collate = new Intl.Collator(lang,{numeric:true,sensitivity:'base'})
    return books.filter(b=>
      (tab!=='favorites'||b.favorite)&&(!format||b.format===format)&&
      (!showCollection || (collection?b.collection===collection:true))&&
      (!search||searchIndex.matches(b,search))
    ).sort((a,b)=>{
      switch(sort) {
        case 'byOpened': return openedFirst(a,b)
        case 'byProgress': return (b.percent||0)-(a.percent||0)
        case 'title': return collate.compare(titleOf(a),titleOf(b))
        case 'author': return collate.compare(a.meta.author||'',b.meta.author||'')
        default:return b.added-a.added
      }
    })
  },[books,lang,sort,tab,format,search,showCollection,collection,searchIndex])
  const matches = useMemo(()=>annotations.filter(a=>{
    const book = byId.get(a.bookId)
    return book && (kind==='allNotes'||a.kind===kind) &&
      (!search||[a.note,a.quote,titleOf(book)].some(v=>v?.toLocaleLowerCase(lang).includes(search)))
  }),[annotations,byId,search,kind,lang])
  const history = useMemo(()=>visits.filter(({bookId})=>byId.has(bookId)),[visits,byId])
  const more = (n:number)=>n>limit?<div className="ur-lib-center"><button className="ur-lib-btn" onClick={()=>setLimit(n=>n+initialLimit)}>{t('more')}</button></div>:null
  function updateLayout() {
    const next = layout==='grid'?'list':'grid'
    setLayout(next)
    try { localStorage.setItem('ur.library.layout',next) } catch { /* in-memory layout still usable */ }
  }
  async function favorite(book:Book) {
    try { await updateBook(book.id,{favorite:!book.favorite});await reload() }
    catch (e) { setError(explain(e)) }
  }
  const reset = ()=>{setSearch('');setQuery('');setFormat('');setCollection(undefined)}
  const searchBar = <label className="ur-lib-search">
    <Search/>
    <input data-testid="search-library" type="search" dir="auto" value={query}
      aria-label={t(isNotes?'searchNotes':'search')} placeholder={t(isNotes?'searchNotes':'search')}
      onChange={e=>setQuery(e.target.value)}/>
  </label>
  const dialog = {lang,onClose:()=>setModal(undefined),onChange:()=>{setError(undefined);void reload()}}
  const upload = <button className="ur-lib-btn ur-lib-main" data-testid="import-trigger" onClick={openPicker} disabled={!!nativeState} aria-label={t('add')}><Plus/><span>{t('add')}</span></button>
  const backup = <button className="ur-lib-btn" data-testid="backup-menu" disabled={busy} onClick={()=>setModal({type:'backup'})} data-ui-hint={t('backup')} aria-label={t('backup')}><Archive/></button>
  const create = <button className="ur-lib-btn" data-testid="new-collection" onClick={()=>setModal({type:'collection'})}><FolderPlus/>{t('create')}</button>
  const next = recent[0]
  const showEmpty = shelf && !books.length && tab==='all'
  const showHome = view==='home' && tab==='all' && !query && !format
  return <div className="ur-library" data-view={view}>
    <input ref={picker} data-testid="import-files" type="file" hidden multiple onChange={e=>{
      const selected = Array.from(e.currentTarget.files||[])
      e.currentTarget.value=''
      const id=htmlPickerOperation.current
      htmlPickerOperation.current=undefined
      if(selected.length>1&&id)traceImport(id,'selected',{picker:'web',scheme:'file'})
      void ingest(selected,id)
    }}/>
    <div className="ur-lib-bar">
      <h1>{t(view)}</h1>
      <div className="ur-lib-actions">
        {(shelf || showCollection) && !showEmpty && upload}
        {backup}
      </div>
    </div>
    {drag && !modal && <div className="ur-lib-drop"><Upload/>{t('dropNow')}</div>}
    {error && <div role="alert" className="ur-lib-status">{t(error)} <button onClick={()=>{setError(undefined);void reload()}} className="ur-lib-link">{t('retry')}</button></div>}
    {nativeState&&<div className="ur-lib-status" role="status" data-testid="native-import-status">
      {pc[nativeState]} {nativeState!=='picker'&&<button type="button" className="ur-lib-link" onClick={()=>nativeController.current?.abort()}>{t('cancel')}</button>}
    </div>}
    {nativeFailure&&<p className="ur-lib-status" role="alert" data-testid="native-import-error">{t(nativeFailure)}</p>}
    {native&&(shelf||showCollection)&&<details data-testid="android-import-options">
      <summary>{pc.more}</summary>
      <div className="ur-lib-actions">
        <button className="ur-lib-btn" data-testid="import-saf" disabled={!!nativeState} onClick={openNativePicker}>{pc.saf}</button>
        <button className="ur-lib-btn" data-testid="import-web-picker" disabled={!!nativeState} onClick={openHtmlPicker}>{pc.web}</button>
      </div>
    </details>}
    <ImportStatus lang={lang}/>
    {(shelf||showCollection)&&<ImportDiagnosticsPanel lang={lang}/>}
    {ready && <>
      {showEmpty?<section className="ur-lib-empty">
        <ShelfArt/>
        <h2>{t('empty')}</h2>
        <p>{t('local')}</p>
        {upload}
        <small>{t('drop')}</small>
        <div className="ur-lib-types" dir="ltr">{(['pdf','djvu','epub','txt','fb2','docx','md','html','rtf','mobi'] as const).map(x=><span key={x}>{displayFormat(x)}</span>)}</div>
        <button className="ur-lib-link" disabled={busy} onClick={()=>setModal({type:'backup'})}><Archive/>{t('restore')}</button>
      </section>:<>
        {showHome && next && <section className="ur-lib-continue">
          <BookArt book={next}/>
          <div>
            <span className="ur-lib-eyebrow"><BookOpen/>{t('continue')}</span>
            <h2 dir="auto">{titleOf(next)}</h2>
            {next.meta.author&&<span dir="auto">{next.meta.author}</span>}
            <label><progress aria-label={t('byProgress')} max="100" value={next.percent||0}/><bdi>{pct(next.percent||0,lang)}</bdi></label>
            <button className="ur-lib-btn ur-lib-main" data-testid="continue-reading" onClick={()=>onOpen(next.id)}>{t('open')}<ArrowRight className="ur-arrow"/></button>
          </div>
        </section>}
        {showHome && recent.length>1 && <section>
          <h2>{t('recent')}</h2>
          <div className="ur-lib-recents">{recent.slice(1).map(b=><button key={b.id} onClick={()=>onOpen(b.id)}>
            <BookArt book={b}/><span><strong dir="auto">{titleOf(b)}</strong><small>{displayFormat(b.format)} · {pct(b.percent||0,lang)}</small></span>
          </button>)}</div>
        </section>}

        {shelf&&<div className="ur-lib-tabs">{tabs.map(id=><button key={id} aria-label={t(id)} aria-pressed={tab===id} onClick={()=>{setTab(id);reset()}}>
            {(id==='all'||id==='history')?<><span className="ur-lib-wide">{t(id)}</span><span className="ur-lib-short">{t(id==='all'?'allNotes':'shortHistory')}</span></>:t(id)}
          </button>)}</div>}

        {isStats && <ReadingStats lang={lang} visits={visits} books={books} annotations={annotations}/>}
        {isHistory && <section>
          {isStats&&<h2>{t('history')}</h2>}
          <div className="ur-lib-visits">{history.slice(0,limit).map(v=>{
            const b = byId.get(v.bookId)!
            return <button key={v.id} onClick={()=>onOpen(v.bookId)}>
              <BookArt book={b}/><strong dir="auto">{titleOf(b)}</strong>
              <small>{date(v.created,lang,true)}</small>
            </button>
          })}</div>
          {!history.length&&<p className="ur-lib-none">{t('noHistory')}</p>}
          {more(history.length)}
        </section>}

        {isNotes && <>
          <div className="ur-lib-tabs">{marks.map(x=><button key={x} aria-pressed={kind===x} onClick={()=>setKind(x)}>{t(x)}</button>)}</div>
          {searchBar}
          <section className="ur-lib-notes">{matches.slice(0,limit).map(a=>{
            const book = byId.get(a.bookId)!
            const Icon = markIcons[a.kind]
            return <button key={a.id} data-testid="note-card" onClick={()=>onOpen(book.id,a.locator)}>
              <span><Icon/><bdi>{titleOf(book)}</bdi></span>
              {a.quote && <q dir="auto">{a.quote}</q>}
              {a.note && <p dir="auto">{a.note}</p>}
              <small>{t(book.format==='pdf'||book.format==='djvu'?'page':'section')} {count(a.locator.section+1,lang)} · {date(a.created,lang)}</small>
            </button>
          })}</section>
          {more(matches.length)}
          {!matches.length&&<p className="ur-lib-none">{t(search?'noMatches':'noNotes')}</p>}
        </>}

        {showCollection && <>
          <div className="ur-lib-actions">{create}</div>
          <div className="ur-lib-collections">{collections.map(c=>
            <div key={c.id}>
              <button aria-pressed={collection===c.id} onClick={()=>setCollection(old=>old===c.id?undefined:c.id)}>
                {collection===c.id?<Check/>:<Folder/>}<bdi>{c.name}</bdi>
                <small>{count(books.filter(b=>b.collection===c.id).length,lang)}</small>
              </button>
              <button className="ur-lib-icon" aria-label={t('modify')+' '+c.name} onClick={()=>setModal({type:'collection',value:c})}><Pencil/></button>
            </div>
          )}</div>
          {!collection&&<p className="ur-lib-tip">{t('emptyCollection')}</p>}
        </>}

        {!isNotes && !isHistory && <>
          <div className="ur-lib-filters">
            {searchBar}
            <select aria-label={t('format')} value={format} onChange={e=>setFormat(e.target.value)}>
              <option value="">{t('formats')}</option>
              {formatOptions.map(f=><option key={f} value={f}>{displayFormat(f)}</option>)}
            </select>
            <select aria-label={t('sort')} value={sort} onChange={e=>setSort(e.target.value as Sort)}>
              {sorts.map(key=><option value={key} key={key}>{t(key)}</option>)}
            </select>
            <button className="ur-lib-btn" aria-label={t(layout==='grid'?'list':'grid')} data-ui-hint={t(layout==='grid'?'list':'grid')} onClick={updateLayout}>{layout==='grid'?<List/>:<LayoutGrid/>}</button>
          </div>
          <div className={'ur-lib-books ur-lib-'+layout}>
            {items.slice(0,limit).map(book=><article key={book.id+restored} data-testid="book-card" data-book-status={book.importStatus??'ready'}>
              <button onClick={()=>onOpen(book.id)} data-testid="book-open" className="ur-lib-open" data-ui-hint={titleOf(book)}>
                <BookArt book={book}/>
                <span>
                  <strong dir="auto">{titleOf(book)}</strong>
                  {book.meta.author&&<span dir="auto">{book.meta.author}</span>}
                  <small>{displayFormat(book.format)}{book.lastOpened?' · '+pct(book.percent||0,lang):''}
                    {book.importStatus?' · '+t(book.importStatus==='processing'?'processing':book.importError==='cancelled'?'cancelled':'importFailed'):''}
                  </small>
                  {(book.meta.pageCount||book.format==='djvu')&&<small>
                    {book.meta.pageCount?<>{t('pages')}: {count(book.meta.pageCount,lang)} · </>:null}{bytes(book.size,lang)}
                  </small>}
                </span>
              </button>
              <div className="ur-lib-row-actions">
                {book.importStatus==='failed' && <button className="ur-lib-link" data-testid="book-retry" onClick={()=>imports.retryBook(book)}>{t('retry')}</button>}
                <button className="ur-lib-icon" data-testid="book-favorite" aria-pressed={book.favorite}
                  data-ui-hint={t(book.favorite?'removeFav':'addFav')} aria-label={t(book.favorite?'removeFav':'addFav')} onClick={()=>void favorite(book)}>
                  <Heart fill={book.favorite?'currentColor':'none'}/>
                </button>
                <button className="ur-lib-icon" data-testid="book-details" data-ui-hint={t('detail')} aria-label={t('detail')} onClick={()=>setModal({type:'book',value:book})}>
                  <CircleEllipsis/>
                </button>
              </div>
            </article>)}
          </div>
          {more(items.length)}
          {!items.length&&<div className="ur-lib-none">
            {search||format?<>{t('noMatches')} <button className="ur-lib-link" onClick={reset}>{t('clear')}</button></>:
            t(tab==='favorites'?'noFavorites':showCollection?'emptyCollection':'noMatches')}
          </div>}
        </>}
      </>}
    </>}
    {modal?.type==='book'&&<BookDialog {...dialog} book={byId.get(modal.value.id)??modal.value} collections={collections}/>}
    {modal?.type==='collection'&&<CollectionDialog {...dialog} collection={modal.value}/>}
    {modal?.type==='backup'&&<BackupDialog {...dialog} onChange={()=>{reset();afterRestore.current=true;setRestored(x=>x+1);dialog.onChange()}}/>}
  </div>
}
