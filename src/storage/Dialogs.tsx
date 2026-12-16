import {useEffect,useRef,useState,type ReactNode} from 'react'
import {Check,Download,FolderOpen,HardDrive,Trash2,Upload,X} from 'lucide-react'
import {cancelDialog,useBackLayer} from '../platform/back'
import {saveFile} from '../platform/save'
import type {Lang} from '../core/model'
import {displayFormat,titleOf,updateBook,removeBook,saveCollection,removeCollection,type Book,type Collection} from '.'
import {applyBackup,exportBackup,stageBackup} from './backup'
import {bytes,count,date,explain,localize,type Word} from './strings'
import {BookArt} from './BookArt'

type Props = {lang:Lang; onClose:()=>void; onChange:()=>void}
function Dialog({lang,title,children,onClose,busy}:{lang:Lang;title:string;children:ReactNode;onClose:()=>void;busy?:boolean}) {
  useBackLayer(true,()=>{if(!busy)onClose()},110)
  const ref = useRef<HTMLDialogElement>(null)
  const t = localize(lang)
  useEffect(()=>{
    const dialog = ref.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} className="ur-lib-dialog" aria-label={title} onCancel={cancelDialog}>
    <div className="ur-lib-bar"><h2>{title}</h2><button className="ur-lib-icon" type="button" aria-label={t('close')} disabled={busy} onClick={onClose}><X/></button></div>
    {children}
  </dialog>
}

export function BookDialog({lang,book,collections,onChange,onClose}:{book:Book;collections:Collection[]} & Props) {
  const t = localize(lang)
  const [title,setTitle] = useState(titleOf(book))
  const edited = useRef(false)
  useEffect(()=>{if(!edited.current)setTitle(titleOf(book))},[book])
  const [collection,setCollection] = useState(book.collection || '')
  const [remove,setRemove] = useState(false)
  const [error,setError] = useState<Word>()
  const [busy,setBusy] = useState(false)
  useBackLayer(remove,()=>{if(!busy)setRemove(false)},120)
  async function submit() {
    setBusy(true)
    try {
      if (remove) await removeBook(book.id)
      else await updateBook(book.id,{meta:edited.current?{title:title.trim()}:undefined,collection:collection || undefined})
      onChange()
      onClose()
    } catch(e) { setError(explain(e)); setBusy(false) }
  }
  const fields: [Word,string|undefined][] = [
    ['author',book.meta.author], ['publisher',book.meta.publisher], ['date',book.meta.date],
    ['language',book.meta.language],['pages',book.meta.pageCount?count(book.meta.pageCount,lang):undefined],['description',book.meta.description],
    ['file',book.name], ['format',displayFormat(book.format)], ['size',bytes(book.size,lang)], ['added',date(book.added,lang)]
  ]
  return <Dialog lang={lang} title={t(remove?'removeBook':'detail')} onClose={onClose} busy={busy}>
    <form onSubmit={e=>{e.preventDefault(); void submit()}}>
      {remove?<><strong dir="auto">{titleOf(book)}</strong><p>{t('removeDetail')}</p></>:<>
        <div className="ur-lib-meta">
          <BookArt book={book}/>
          <div>
            <label>{t('title')}<input dir="auto" value={title} required maxLength={1024} data-testid="book-title" onChange={e=>{edited.current=true;setTitle(e.target.value)}}/></label>
            <label>{t('collection')}<select value={collection} onChange={e=>setCollection(e.target.value)} data-testid="book-collection">
              <option value="">{t('none')}</option>{collections.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          </div>
        </div>
        <dl>{fields.map(([k,v])=>v?<div key={k}><dt>{t(k)}</dt><dd dir="auto">{v}</dd></div>:null)}</dl>
        <button type="button" data-testid="book-remove" className="ur-lib-link ur-lib-warn" onClick={()=>setRemove(true)}><Trash2/>{t('removeBook')}</button>
      </>}
      {error && <p role="alert">{t(error)}</p>}
      <div className="ur-lib-end">
        <button type="button" className="ur-lib-btn" onClick={()=>remove?setRemove(false):onClose()}>{t('cancel')}</button>
        <button type="submit" disabled={busy||(!remove&&!title.trim())} className="ur-lib-btn ur-lib-main" data-testid={remove?'remove-confirm':'book-save'}>
          {remove?<Trash2/>:<Check/>}{t(remove?'remove':'save')}
        </button>
      </div>
    </form>
  </Dialog>
}

export function CollectionDialog({lang,collection,onChange,onClose}:{collection?:Collection}&Props) {
  const t = localize(lang)
  const [name,setName] = useState(collection?.name || '')
  const [remove,setRemove] = useState(false)
  useBackLayer(remove,()=>setRemove(false),120)
  const [error,setError] = useState<Word>()
  async function submit() {
    try {
      if (remove && collection) await removeCollection(collection.id)
      else await saveCollection(name,collection?.id)
      onChange(); onClose()
    } catch(e) { setError(explain(e)) }
  }
  return <Dialog lang={lang} title={t(collection?'modify':'create')} onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();void submit()}}>
      {remove?<p>{t('deleteCollection')}</p>:<>
        <label>{t('collectionName')}<input value={name} dir="auto" autoFocus required maxLength={120} data-testid="collection-name" onChange={e=>setName(e.target.value)}/></label>
        {collection&&<button className="ur-lib-link ur-lib-warn" type="button" onClick={()=>setRemove(true)}><Trash2/>{t('remove')}</button>}
      </>}
      {error && <p role="alert">{t(error)}</p>}
      <div className="ur-lib-end">
        <button type="button" className="ur-lib-btn" onClick={()=>remove?setRemove(false):onClose()}>{t('cancel')}</button>
        <button type="submit" className="ur-lib-btn ur-lib-main" disabled={!name.trim()} data-testid="collection-save">{remove?<Trash2/>:<Check/>}{t(remove?'remove':'save')}</button>
      </div>
    </form>
  </Dialog>
}

export function BackupDialog({lang,onClose,onChange}:Props) {
  const t = localize(lang)
  const [staged,setStaged] = useState<Awaited<ReturnType<typeof stageBackup>>>()
  const [busy,setBusy] = useState<Word>()
  useBackLayer(!!staged,()=>{if(!busy)setStaged(undefined)},120)
  const [status,setStatus] = useState<Word>()
  const [estimate,setEstimate] = useState<StorageEstimate>()
  const [persisted,setPersisted] = useState<boolean>()
  const file = useRef<HTMLInputElement>(null)
  useEffect(()=>{
    const storage = navigator.storage
    storage?.estimate?.().then(setEstimate).catch(()=>{})
    storage?.persisted?.().then(setPersisted).catch(()=>{})
  },[])
  async function run(task:Word, asyncTask:()=>Promise<void>, fallback: Word) {
    setBusy(task); setStatus(undefined)
    try { await asyncTask() }
    catch(e) { setStatus(explain(e,fallback)) }
    finally { setBusy(undefined) }
  }
  async function download() {
    const data = await exportBackup()
    const name = 'Universal-Reader-'+new Date().toISOString().slice(0,10)+'.uread'
    if (await saveFile(name,data)) onClose()
  }
  async function restore() {
    if (!staged) return
    const settings = await applyBackup(staged)
    onChange()
    setStaged(undefined)
    setStatus(settings?'restored':'partial')
    if (settings) window.dispatchEvent(new Event('storage'))
  }
  async function persist() {
    try {
      const ok = await navigator.storage.persist()
      setStatus(ok?undefined:'denied')
      setPersisted(ok)
    } catch { setStatus('denied') }
  }
  return <Dialog lang={lang} title={t('backup')} onClose={onClose} busy={!!busy}>
    {staged?<div>
      <p>{t('books')}: {count(staged.library.books.length,lang)} · {t('notes')}: {count(staged.library.annotations.length,lang)}</p>
      <p>{t('warning')}</p>
      <div className="ur-lib-end">
        <button disabled={!!busy} className="ur-lib-btn" onClick={()=>setStaged(undefined)}>{t('cancel')}</button>
        <button disabled={!!busy} className="ur-lib-btn ur-lib-main" data-testid="restore-confirm" onClick={()=>void run('restoring',restore,'failed')}><FolderOpen/>{t('replace')}</button>
      </div>
    </div>:<>
      <p>{t('backupText')}</p>
      <div className="ur-lib-actions">
        <button disabled={!!busy} className="ur-lib-btn ur-lib-main" data-testid="export-backup" onClick={()=>void run('saving',download,'saveFailed')}><Download/>{t('export')}</button>
        <button disabled={!!busy} className="ur-lib-btn" onClick={()=>file.current?.click()}><Upload/>{t('restore')}</button>
      </div>
      <input type="file" hidden ref={file} data-testid="backup-files" onChange={e=>{
        const selected = e.target.files?.[0]
        e.target.value=''
        if (selected) void run('checking', async()=>setStaged(await stageBackup(selected)), 'corrupt')
      }}/>
      <div className="ur-lib-quota">
        <strong><HardDrive/>{t('storage')}</strong>
        {estimate?.quota && estimate.usage!==undefined ? <p>{bytes(estimate.usage,lang)} / {bytes(estimate.quota,lang)}</p>:null}
        <p>{t('storageInfo')}</p>
        {persisted?<small>{t('protectedStorage')}</small>:persisted===false && typeof navigator.storage?.persist==='function'?
        <button className="ur-lib-link" disabled={!!busy} onClick={()=>void persist()}>{t('persist')}</button>:null}
      </div>
    </>}
    {(busy||status)&&<p role="status" className="ur-lib-status">{t((busy || status)!)}</p>}
  </Dialog>
}
