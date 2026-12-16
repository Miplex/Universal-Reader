import './compat/webview'
import {Component,lazy,Suspense,useEffect,useLayoutEffect,useState,type MouseEvent,type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {BookOpen,LibraryBig,ChartNoAxesColumnIncreasing,Download,FolderOpen,House,NotebookPen,Settings2} from 'lucide-react'
import {AppearanceProvider} from './appearance'
import {currentLang,translator} from './core/i18n'
import type {Lang,Locator} from './core/model'
import {BackController,exitMessage} from './platform/back'
import './ui/app.css'
import './platform/back.css'
const Library=lazy(()=>import('./storage/Library'))
const Reader=lazy(()=>import('./ui/Reader'))
const Appearance=lazy(()=>import('./appearance/Settings'))
const nav=[['home',House],['library',BookOpen],['collections',FolderOpen],['notes',NotebookPen],['stats',ChartNoAxesColumnIncreasing],['settings',Settings2]] as const
type Route=typeof nav[number][0]
type Install=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:string}>}
function route(){
 const raw=location.hash.slice(1)
 if(raw.startsWith('read/')&&/^[\w-]{1,100}$/.test(raw.slice(5)))return {page:'read' as const,id:raw.slice(5)}
 return {page:(nav.some(([n])=>n===raw)?raw:'home') as Route}
}
function App(){
 const [where,setWhere]=useState(route)
 const [lang,setLang]=useState<Lang>(currentLang)
 const [install,setInstall]=useState<Install>()
 const [offline,setOffline]=useState(false)
 const [initial,setInitial]=useState<Locator>()
 const [confirmExit,setConfirmExit]=useState(false)
 const [back]=useState(()=>new BackController(()=>{
  const target=route()
  if(target.page!=='read')setInitial(undefined)
  setWhere(target)
 },setConfirmExit))
 useLayoutEffect(()=>back.mount(),[back])
 const follow=(event:MouseEvent<HTMLAnchorElement>)=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.defaultPrevented)return
  event.preventDefault()
  back.navigate(event.currentTarget.hash.slice(1))
 }
 const t=translator(lang)
 useEffect(()=>{
  const updateLang=()=>setLang(currentLang())
  const pwa=(e:Event)=>{e.preventDefault();setInstall(e as Install)}
  const installed=()=>setInstall(undefined)
  const sw=navigator.serviceWorker
  const checkOffline=()=>setOffline(Boolean(sw?.controller))
  checkOffline();sw?.addEventListener('controllerchange',checkOffline)
  window.addEventListener('storage',updateLang)
  window.addEventListener('beforeinstallprompt',pwa);window.addEventListener('appinstalled',installed)
  return()=>{window.removeEventListener('storage',updateLang);window.removeEventListener('beforeinstallprompt',pwa);window.removeEventListener('appinstalled',installed);sw?.removeEventListener('controllerchange',checkOffline)}
 },[])
 useEffect(()=>{document.documentElement.lang=lang;document.documentElement.dir=lang==='ar'?'rtl':'ltr'},[lang])
 const open=(id:string,p?:Locator)=>{setInitial(p);back.navigate('read/'+id)}
 const fallback=<div className="app-loading" role="status">{t('loading')}</div>
 if(where.page==='read')return <Suspense fallback={fallback}><Reader key={where.id} id={where.id!} lang={lang} initial={initial} onClose={back.closeReader}/></Suspense>
 return <div className="app-shell">
  {confirmExit&&<div role="status" className="back-notice">{exitMessage[lang]}</div>}
  <aside className="nav-rail">
   <a className="brand" href="#home" onClick={follow}><LibraryBig size={21}/><span>Universal<br/><strong>Reader</strong></span></a>
   <nav aria-label="Universal Reader">{nav.map(([n,Icon])=><a className="nav-item" href={'#'+n} onClick={follow} key={n} aria-current={where.page===n?'page':undefined}><Icon size={19}/><span>{t(n)}</span></a>)}</nav>
   <div className="nav-foot"><span className="online-dot"/>{t(offline?'offline':'local')}</div>
  </aside>
  <div className="app-medium">
   <header className="app-header"><a className="mobile-brand" href="#home" onClick={follow}><LibraryBig size={20}/><span>Universal Reader</span></a><span className="app-path">{t(where.page)}</span>
    {install&&<button className="ur-btn" onClick={()=>void install.prompt().then(()=>install.userChoice).finally(()=>setInstall(undefined))}><Download size={16}/>{t('install')}</button>}
   </header>
   <main className="app-content" id="main-content">
    {where.page==='settings'?<section className="settings-page">
     <h1>{t('settings')}</h1>
     <label className="app-language">{t('language')} <select data-testid="app-language" value={lang} onChange={e=>{const l=e.target.value as Lang;localStorage.setItem('ur.language',l);setLang(l)}}>
      <option value="en" lang="en">English</option><option value="ru" lang="ru">Русский</option><option value="tr" lang="tr">Türkçe</option><option value="ar" lang="ar">العربية</option>
     </select></label>
     <Suspense fallback={fallback}><Appearance lang={lang}/></Suspense>
    </section>:<Suspense fallback={fallback}><Library key={where.page} view={where.page} lang={lang} onOpen={open}/></Suspense>}
   </main>
  </div>
 </div>
}
class AppBoundary extends Component<{children:ReactNode},{failed:boolean}>{
 state={failed:false}
 static getDerivedStateFromError(){return {failed:true}}
 render(){
  if(!this.state.failed)return this.props.children
  const t=translator(currentLang())
  return <div className="app-loading" role="alert"><p>{t('error')}</p><a href="#library" onClick={()=>this.setState({failed:false})}>{t('back')}</a></div>
 }
}
createRoot(document.getElementById('root')!).render(<AppBoundary><AppearanceProvider><App/></AppearanceProvider></AppBoundary>)
