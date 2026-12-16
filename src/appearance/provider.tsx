import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { foreground, type Palette, type Paper } from './colors'
import { appVars, exportAppearance, isDark, readerVars, resolveTheme, restoreEvent, sanitizeAppearance, storageKey } from './model'
import type { Appearance, Mode, Reader, UI } from './model'
import { InterfaceTooltip } from './InterfaceTooltip'
import './appearance.css'

type Preview = { palette?: Palette; paper?: Paper; variant?: 'light'|'dark' }
type Change = (current:Appearance) => Appearance
type Scope = 'app' | 'reading'
function useDesign() {
  const [state,setState] = useState(exportAppearance)
  const current = useRef(state)
  const history = useRef<Record<Scope,Appearance[]>>({app:[],reading:[]})
  const [storageError, setStorageError] = useState(false)
  const [draft, setDraft] = useState<Preview>({})
  const [systemDark, setDark] = useState(()=>typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches)
  const [hour, setHour] = useState(()=>new Date().getHours())
  const last = useRef({group:'',time:0})
  useEffect(()=>{
    const sync = () => {
      history.current = {app:[],reading:[]}
      last.current.group = ''
      current.current = exportAppearance()
      setDraft({})
      setState(current.current)
      setStorageError(false)
    }
    const otherTab = (e:StorageEvent) => { if (!e.key || e.key === storageKey) sync() }
    window.addEventListener('storage',otherTab)
    window.addEventListener(restoreEvent,sync)
    return ()=>{
      window.removeEventListener('storage',otherTab)
      window.removeEventListener(restoreEvent,sync)
    }
  },[])
  useEffect(()=>{
    if (typeof matchMedia === 'undefined') return
    const q = matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setDark(q.matches)
    sync()
    q.addEventListener('change',sync)
    return ()=>q.removeEventListener('change',sync)
  },[])
  useEffect(()=>{
    if (state.ui.mode !== 'auto') return
    const sync = () => setHour(new Date().getHours())
    sync()
    const timer = window.setInterval(sync,30000)
    document.addEventListener('visibilitychange',sync)
    return ()=>{ clearInterval(timer); document.removeEventListener('visibilitychange',sync) }
  },[state.ui.mode])
  const replace = useCallback((value:Appearance)=>{
    current.current = value
    setState(value)
    setDraft({})
    try {
      localStorage.setItem(storageKey, JSON.stringify(value))
      setStorageError(false)
    } catch { setStorageError(true) }
  },[])
  const commit = useCallback((update:Change, group = '') => {
    const before = current.current
    const patch = update(before)
    const next = sanitizeAppearance(patch)
    if (JSON.stringify(before) === JSON.stringify(next)) return
    const scope:Scope = patch.reader !== before.reader || patch.profiles !== before.profiles ? 'reading' : 'app'
    const stack = history.current[scope]
    const time = Date.now()
    if (!group || last.current.group !== group || time - last.current.time > 800) {
      stack.push(before)
      if (stack.length > 16) stack.shift()
    }
    last.current = {group,time}
    replace(next)
  },[replace])
  const undo = useCallback((scope:Scope)=>{
    const previous = history.current[scope].pop()
    if (previous) {
      last.current.group = ''
      // The reading panel is also available mid-book. Undoing a change there
      // must never silently roll back library colors or app preferences.
      replace(scope==='app'
        ? {...current.current,ui:previous.ui,themes:previous.themes}
        : {...current.current,reader:previous.reader,profiles:previous.profiles})
    }
  },[replace])
  const updateUI = useCallback((patch:Partial<UI>, group?:string) => commit(s=>({...s, ui:{ ...s.ui,...patch }}),group),[commit])
  const updateReader = useCallback((patch:Partial<Reader>, group?:string)=>commit(s=>({...s,reader:{...s.reader,...patch}}),group),[commit])
  const setMode = useCallback((mode:Mode)=>updateUI({mode}),[updateUI])
  const ui = state.ui, dark = draft.variant ? draft.variant === 'dark' : isDark(ui.mode,systemDark,hour)
  const palette = draft.palette ?? resolveTheme(state)[dark?'dark':'light']
  const reader = useMemo(()=>draft.paper ? {...state.reader, colors:draft.paper} : state.reader,[state.reader,draft.paper])
  useLayoutEffect(()=>{
    const root = document.documentElement
    Object.entries({ ...appVars(ui,palette,foreground), ...readerVars(reader) }).forEach(([key,val])=>{
      if (root.style.getPropertyValue(key)!==val) root.style.setProperty(key,val)
    })
    root.style.colorScheme = dark ? 'dark' : 'light'
    Object.assign(root.dataset, {
      mode:dark?'dark':'light', uiText:ui.size>18?'large':'normal', density:ui.density, radius:ui.radius, animation:ui.animation,
      sidebar:ui.sidebar, navigation:ui.navigation, toolbar:ui.toolbar, glass:ui.glass?'on':'off',
      transparency:ui.transparency?'on':'off'
    })
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',palette.toolbar)
  },[ui,palette,reader,dark])
  return {state, dark, ui, reader, palette, setDraft, commit, undo, canUndo:(scope:Scope)=>history.current[scope].length>0, storageError, updateUI, updateReader, setMode}
}
const AppearanceContext = createContext<ReturnType<typeof useDesign>|null>(null)
export function AppearanceProvider({children}:{children:ReactNode}) {
  const value = useDesign()
  return <AppearanceContext.Provider value={value}>{children}<InterfaceTooltip/></AppearanceContext.Provider>
}
export function useAppearance(){
  const value = useContext(AppearanceContext)
  if (value === null) throw new Error('Missing AppearanceProvider')
  return value
}
