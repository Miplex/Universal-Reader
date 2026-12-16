import {useBackLayer} from '../platform/back'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Check, Clock3, Copy, Minus, Monitor, Moon, Pencil, Plus, RotateCcw, Sun, Trash2, Undo2 } from 'lucide-react'
import { useAppearance } from './provider'
import { appFields, fixPalette, fixPaper, pageFields, palettes, paperNames, papers, schemes } from './colors'
import type { Pair, Palette, Paper } from './colors'
import { cleanName, constraints, defaultReader, defaultUI, maxSaved, newId, options, presets, profileNames, readerVars, resolveTheme, typographyOf, uiPercent, uiPixels, uiScale } from './model'
import type { Theme, Profile, Reader, BookTypography, TypographyPatch } from './model'
import { translator, type Message, type Language } from './messages'
import { ColorEditor } from './ColorEditor'
import { ReaderNavigationSettings } from './ReaderNavigationSettings'

type T = ReturnType<typeof translator>
interface Props { lang:Language; readerOnly?:boolean;
  documentTypography?: {value:BookTypography; change:(patch:TypographyPatch|null)=>void};
  openAdaptive?:()=>void
}
const button = 'button' as const

function Block({title,children}:{title:string;children:ReactNode}) {
  return <section className="ap-block" aria-label={title}><h3>{title}</h3>{children}</section>
}
function Choice<K extends Message|number>({title,choices,current,choose,t,lang}:{
  title:string; choices:readonly K[]; current:K; choose:(value:K)=>void;t:T;lang:Language
}) {
  return <label className="ap-choice"><span>{title}</span><select value={current} onChange={event=>choose(choices[event.currentTarget.selectedIndex])}>
    {choices.map(x=><option key={x} value={x}>{typeof x==='number'?x.toLocaleString(lang):t(x as Message)}</option>)}
  </select></label>
}
function Range({name,value,change,t,lang}:{
  name:keyof typeof constraints; value:number; change:(v:number)=>void;t:T;lang:Language
}) {
  const [min,max,step] = constraints[name]
  return <label className="ap-range">
    <span>{t(name)}</span><output>{value.toLocaleString(lang,{ maximumFractionDigits:2 })}</output>
    <input type="range" aria-label={t(name)} data-pref={name} min={min} max={max} step={step} value={value}
      onChange={e=>change(e.currentTarget.valueAsNumber)}/>
  </label>
}
function Name({value,change,t}:{value:string;change:(s:string)=>void;t:T}) {
  return <label className="ap-name"><span>{t('name')}</span><input type="text" dir="auto" value={value} maxLength={60}
    onChange={e=>change(e.currentTarget.value)}/></label>
}
function Warning({fix,t}:{fix:()=>void;t:T}) {
  return <div role="alert" className="ap-warning">
    <span>{t('safety')}</span><button type={button} onClick={fix}>{t('fix')}</button>
  </div>
}
function Preview({t,reader,style}:{t:T;reader?:boolean;style?:CSSProperties}) {
  return reader ? <div className="ap-page-sample" data-testid="reader-font-preview" style={style} aria-label={t('preview')}>
      <div dir="auto"><p>{t('sample')}</p><p>{t('sampleNext')}</p></div>
    </div> :
    <div className="ap-app-sample" aria-label={t('preview')}>
      <div><strong>{t('appSample')}</strong><span>{t('preview')}</span></div>
      <div><i/><i/><i/></div>
    </div>
}
function EditorActions({save,cancel,disabled,t}:{save:()=>void;cancel:()=>void;disabled:boolean;t:T}) {
  return <div className="ap-actions">
    <button type={button} className="ap-action" disabled={disabled} onClick={save}><Check size={16} aria-hidden/>{t('save')}</button>
    <button type={button} onClick={cancel}>{t('cancel')}</button>
  </div>
}

function EditApp({t,theme,close}:{t:T;theme:Theme;close:()=>void}) {
  const { state, setDraft, commit, dark } = useAppearance()
  const [name,setName] = useState(theme.name)
  const [working,setWorking] = useState<Pair>({light:theme.light,dark:theme.dark})
  const [variant,choose] = useState<'light'|'dark'>(dark?'dark':'light')
  const fixed = useMemo(()=>({light:fixPalette(working.light),dark:fixPalette(working.dark)}),[working])
  const invalid = (['light','dark'] as const).find(k=>appFields.some(key=>fixed[k][key]!==working[k][key]))
  useLayoutEffect(()=>{
    setDraft({palette:fixed[variant],variant})
    return ()=>setDraft({})
  },[fixed,variant,setDraft])
  const save = () =>{
    if (invalid || !cleanName(name)) return
    const item = {...fixed, name:cleanName(name),id:theme.id}
    commit(s=>({
      ...s,ui:{...s.ui,theme:item.id},
      themes:[...s.themes.filter(x=>x.id!==item.id),item]
    }))
    close()
  }
  const rename = state.themes.some(x=>x.id===theme.id)
  return <Block title={rename?t('edit'):t('newTheme')}>
    <Name value={name} change={setName} t={t}/>
    <div className="ap-tabs">{(['light','dark'] as const).map(x=>
      <button type={button} key={x} aria-pressed={x===variant} onClick={()=>choose(x)}>{t(x)}</button>)}</div>
    <Preview t={t}/>
    <ColorEditor fields={appFields} colors={working[variant]} onChange={next=>setWorking({...working,[variant]:next})} t={t}/>
    {invalid&&<Warning fix={()=>setWorking(fixed)} t={t}/>}
    <EditorActions t={t} save={save} cancel={close} disabled={!cleanName(name)||!!invalid}/>
  </Block>
}

function InterfaceFontSize({lang,t}:{lang:Language;t:T}) {
  const {ui,updateUI}=useAppearance()
  const {min,max,step}=uiScale
  const percent=uiPercent(ui.size)
  const formatted=(percent/100).toLocaleString(lang,{style:'percent',maximumFractionDigits:2})
  // A restored legacy value (e.g. 17px = 106.25%) stays exact until edited.
  const change=(next:number)=>updateUI({size:uiPixels(next)},'uiSize')
  return <Block title={t('uiSize')}>
    <div className="ap-font-tools">
      <button type="button" data-testid="ui-font-decrease" aria-label={t('uiSmaller')} data-ui-hint={t('uiSmaller')}
        disabled={percent<=min} onClick={()=>change((Math.ceil(percent/step)-1)*step)}><Minus size={18} aria-hidden/></button>
      <input type="range" data-testid="ui-font-slider" data-pref="uiSize" id="ui-font-slider"
        aria-label={t('uiSize')} aria-valuetext={formatted} aria-describedby="ui-font-help"
        min={min} max={max} step={percent%step===0?step:1.25} value={percent}
        onChange={event=>change(event.currentTarget.valueAsNumber)}/>
      <button type="button" data-testid="ui-font-increase" aria-label={t('uiLarger')} data-ui-hint={t('uiLarger')}
        disabled={percent>=max} onClick={()=>change((Math.floor(percent/step)+1)*step)}><Plus size={18} aria-hidden/></button>
    </div>
    <div className="ap-font-value">
      <output data-testid="ui-font-value" htmlFor="ui-font-slider"><bdi>{formatted}</bdi></output>
      <button type="button" data-testid="ui-font-reset" aria-label={t('uiReset')} onClick={()=>updateUI({size:defaultUI.size})}
        disabled={ui.size===defaultUI.size}><RotateCcw size={16} aria-hidden/>{t('uiResetShort')}</button>
    </div>
    <div className="ap-font-preview" data-testid="ui-font-preview">
      <small>{t('preview')}</small>
      <strong>{t('appSample')}</strong>
      <span id="ui-font-help">{t('uiPreview')}</span>
    </div>
  </Block>
}

function UiControls({lang,t}:{lang:Language;t:T}) {
  const { ui,updateUI } = useAppearance()
  const choice = (k:'density'|'radius'|'uiFont'|'animation'|'sidebar'|'navigation'|'toolbar') =>
    <Choice title={t(k==='toolbar'?'toolbarStyle':k)} choices={options[k]} current={ui[k]} choose={v=>updateUI({[k]:v})} t={t} lang={lang}/>
  return <Block title={t('layout')}>
    {choice('density')}{choice('radius')}{choice('uiFont')}
    {choice('animation')}{choice('sidebar')}{choice('navigation')}{choice('toolbar')}
    {(['transparency','glass'] as const).map(k=><label key={k} className="ap-check">
      {t(k)}<input type="checkbox" checked={ui[k]} onChange={e=>updateUI({[k]:e.currentTarget.checked})}/>
    </label>)}
  </Block>
}
function EditName({t,name,close,save}:{t:T;name:string;close:()=>void;save:(value:string)=>void}) {
  const [value,setValue] = useState(name)
  return <>
    <Name value={value} change={setValue} t={t}/>
    <EditorActions t={t} save={()=>{save(cleanName(value));close()}} cancel={close} disabled={!cleanName(value)}/>
  </>
}
function AppSettings({lang,t}:{lang:Language;t:T}) {
  const { ui,updateUI,dark,state,commit,setMode } = useAppearance()
  const [edit,setEdit] = useState<Theme|null>(null)
  const [rename,setRename] = useState(false)
  useBackLayer(!!edit,()=>setEdit(null),75)
  useBackLayer(rename,()=>setRename(false),74)
  const current = state.themes.find(x=>x.id===ui.theme)
  const pair = resolveTheme(state), variant = dark?'dark':'light'
  const icons = { system:Monitor,light:Sun,dark:Moon,auto:Clock3 }
  const full = state.themes.length>=maxSaved
  const shell = useRef<HTMLDivElement>(null)
  useEffect(()=>{if (edit) shell.current?.scrollIntoView({block:'nearest'})},[edit])
  if (edit) return <div ref={shell} className="ap-designer">
    <EditApp t={t} theme={edit} close={()=>setEdit(null)}/>
  </div>
  function tile(id:typeof ui.theme,label:string,p:Palette) {
    return <button type={button} key={id} className="ap-scheme" data-scheme={id} aria-pressed={ui.theme===id}
      onClick={()=>{updateUI({theme:id});setRename(false)}}>
      <span aria-hidden className="ap-dots"><i style={{background:p.primary}}/><i style={{background:p.secondary}}/><i style={{background:p.accent}}/></span>
      <span dir="auto">{label}</span>
      {ui.theme===id&&<Check size={14} aria-hidden/>}
    </button>
  }
  return <div className="ap-columns">
    <div>
      <Block title={t('mode')}>
        <div className="ap-modes">{options.mode.map(mode=>{
          const Icon = icons[mode]
          return <button type={button} key={mode} data-mode-choice={mode} aria-pressed={ui.mode===mode} onClick={()=>setMode(mode)}>
            <Icon size={18} aria-hidden/>{t(mode)}
          </button>
        })}</div>
        {ui.mode==='auto'&&<small>{t('schedule')}</small>}
      </Block>
      <InterfaceFontSize t={t} lang={lang}/>
      <Block title={t('palette')}>
        <div className="ap-schemes">
          {schemes.map(k=>tile(k,t(k),palettes[k][variant]))}
          {state.themes.map(x=>tile(x.id,x.name,x[variant]))}
        </div>
        {current&&<>
          <div className="ap-actions">
            <button type={button} onClick={()=>setEdit(current)}><Pencil size={15} aria-hidden/>{t('edit')}</button>
            <button type={button} onClick={()=>setRename(!rename)}>{t('rename')}</button>
            <button type={button} onClick={()=>{commit(s=>({...s,themes:s.themes.filter(x=>x.id!==current.id),ui:{...s.ui,theme:'default'}}));setRename(false)}}>
              <Trash2 size={15} aria-hidden/>{t('remove')}
            </button>
          </div>
          {rename&&<EditName t={t} name={current.name} save={name=>commit(s=>({...s,themes:s.themes.map(x=>x.id===current.id?{...x,name}:x)}))} close={()=>setRename(false)}/>}
        </>}
        {full?<small>{t('capacity')}</small>:<div className="ap-actions">
          <button type={button} className="ap-action" onClick={()=>setEdit({ ...pair,id:newId(),name:'' })}><Plus size={16} aria-hidden/>{t('newTheme')}</button>
          <button type={button} onClick={()=>{
            const item = { ...pair,id:newId(),name:cleanName(t('copy')+' · '+(current?.name??t(ui.theme as typeof schemes[number]))) }
            commit(s=>({...s,themes:[...s.themes,item],ui:{...s.ui,theme:item.id}})); setRename(false)
          }}><Copy size={15} aria-hidden/>{t('copy')}</button>
        </div>}
      </Block>
    </div>
    <UiControls lang={lang} t={t}/>
  </div>
}

function EditPage({t,close}:{t:T;close:()=>void}) {
  const {state,setDraft,updateReader} = useAppearance()
  const [colors,setColors] = useState<Paper>(state.reader.colors)
  const fixed = useMemo(()=>fixPaper(colors),[colors])
  const invalid = pageFields.some(k=>fixed[k]!==colors[k])
  useLayoutEffect(()=>{
    setDraft({paper:fixed})
    return ()=>setDraft({})
  },[fixed,setDraft])
  return <Block title={t('pageColors')}>
    <Preview t={t} reader/>
    <ColorEditor fields={pageFields} colors={colors} onChange={setColors} t={t}/>
    {invalid&&<Warning t={t} fix={()=>setColors(fixed)}/>}
    <EditorActions t={t} disabled={invalid} cancel={close} save={()=>{updateReader({scheme:'custom',colors:fixed});close()}}/>
  </Block>
}

function ProfileList({t,reader,apply,book}:{t:T;reader:Reader;apply:(r:Reader)=>void;book:boolean}) {
  const {state,commit} = useAppearance()
  const [editing,setEditing] = useState<Profile|'new'|null>(null)
  useBackLayer(!!editing,()=>setEditing(null),76)
  const active = (r:Reader)=>JSON.stringify(book?typographyOf(r):r)===JSON.stringify(book?typographyOf(reader):reader)
  return <Block title={t('profiles')}>
    <div className="ap-profile-list">
      {profileNames.map(k=><button type={button} key={k} aria-pressed={active(presets[k])} onClick={()=>apply(presets[k])}>{t(k)}</button>)}
    </div>
    {state.profiles.map(p=><div className="ap-profile-row" key={p.id}>
      <button type={button} aria-pressed={active(p.reader)} onClick={()=>apply(p.reader)} dir="auto">{p.name}</button>
      <button type={button} aria-label={t('rename')+' · '+p.name} data-ui-hint={t('rename')} onClick={()=>setEditing(p)}><Pencil size={16} aria-hidden/></button>
      <button type={button} aria-label={t('remove')+' · '+p.name} data-ui-hint={t('remove')}
        onClick={()=>{commit(s=>({...s,profiles:s.profiles.filter(x=>x.id!==p.id)}));setEditing(null)}}><Trash2 size={16} aria-hidden/></button>
    </div>)}
    {editing?<EditName t={t} key={editing==='new'?'new':editing.id} name={editing==='new'?'':editing.name} close={()=>setEditing(null)}
      save={name=>commit(s=>({...s,profiles:editing==='new'?[...s.profiles,{name,id:newId(),reader}]:s.profiles.map(x=>x.id===editing.id?{...x,name}:x)}))}/>
      :state.profiles.length>=maxSaved?<small>{t('capacity')}</small>:
        <button type={button} className="ap-action" onClick={()=>setEditing('new')}><Plus size={16} aria-hidden/>{t('saveProfile')}</button>}
  </Block>
}
function ReaderFontSize({lang,t,value,change,reset,canReset}:{lang:Language;t:T;value:number;change:(size:number)=>void;reset:()=>void;canReset:boolean}) {
  const [min,max,step]=constraints.size
  const formatted=value.toLocaleString(lang)+' px'
  return <div className="ap-reader-size">
    <strong>{t('size')}</strong>
    <div className="ap-font-tools">
      <button type={button} data-testid="reader-font-decrease" aria-label={t('readerSmaller')}
        disabled={value<=min} onClick={()=>change(value-step)}><Minus size={18} aria-hidden/></button>
      <input type="range" data-testid="reader-font-slider" id="reader-font-slider" data-pref="size"
        aria-label={t('size')} aria-valuetext={formatted} min={min} max={max} step={step} value={value}
        onChange={e=>change(e.currentTarget.valueAsNumber)}/>
      <button type={button} data-testid="reader-font-increase" aria-label={t('readerLarger')}
        disabled={value>=max} onClick={()=>change(value+step)}><Plus size={18} aria-hidden/></button>
    </div>
    <div className="ap-font-value">
      <output data-testid="reader-font-value" htmlFor="reader-font-slider"><bdi>{formatted}</bdi></output>
      <button type={button} data-testid="reader-font-reset" aria-label={t('readerSizeReset')} disabled={!canReset}
        onClick={reset}><RotateCcw size={15} aria-hidden/>{t('resetSizeShort')}</button>
    </div>
  </div>
}
function ReaderSettings({lang,t,documentTypography,openAdaptive}:{lang:Language;t:T} & Pick<Props,'documentTypography'|'openAdaptive'>) {
  const {reader,updateReader} = useAppearance()
  const hasOverrides=!!documentTypography&&Object.keys(documentTypography.value).length>0
  const [scope,setScope]=useState(hasOverrides?'book':'global')
  const book=scope==='book'&&!!documentTypography
  const effective=book?{...reader,...documentTypography.value}:reader
  const [edit,setEdit] = useState(false)
  useBackLayer(edit,()=>setEdit(false),75)
  const shell = useRef<HTMLDivElement>(null)
  useEffect(()=>{if(edit)shell.current?.scrollIntoView({block:'nearest'})},[edit])
  if (openAdaptive) return <div className="ap-columns">
    <Block title={t('typography')}><p role="note" className="ap-type-note">{t('typographyOriginal')}</p>
      <button type={button} data-testid="typography-open-adaptive" onClick={openAdaptive}>{t('typographyAdaptive')}</button>
    </Block>
    <ReaderNavigationSettings lang={lang}/>
  </div>
  if (edit) return <div ref={shell} className="ap-designer"><EditPage t={t} close={()=>setEdit(false)}/></div>
  const change=(part:BookTypography,group?:string)=>book?documentTypography.change(part):updateReader(part,group)
  const range = (name:'leading'|'tracking'|'paragraph'|'width')=>
    <Range name={name} value={effective[name]} change={v=>change({[name]:v},name)} t={t} lang={lang}/>
  return <div className="ap-columns">
    <Block title={t('typography')}>
      {documentTypography&&<label className="ap-choice"><span>{t('typographyScope')}</span>
        <select data-testid="reader-typography-scope" value={scope} onChange={e=>setScope(e.currentTarget.value)}>
          <option value="global">{t('typographyDefault')}</option><option value="book">{t('typographyBook')}</option>
        </select>
      </label>}
      {!book&&hasOverrides&&<p className="ap-type-note">{t('typographyOverride')}</p>}
      <ReaderFontSize lang={lang} t={t} value={effective.size} change={size=>change({size},'size')}
        reset={()=>book?documentTypography.change({size:null}):change({size:defaultReader.size})}
        canReset={book?documentTypography.value.size!==undefined:effective.size!==defaultReader.size}/>
      <Preview t={t} reader style={readerVars(effective) as CSSProperties}/>
      <Choice title={t('font')} choices={options.font} current={effective.font} choose={font=>change({font})} t={t} lang={lang}/>
      <Choice title={t('weight')} choices={options.weight} current={effective.weight} choose={weight=>change({weight})} t={t} lang={lang}/>
      {range('leading')}{range('tracking')}{lang==='ar'&&<small>{t('typographyRtl')}</small>}{range('paragraph')}{range('width')}
      <Choice title={t('align')} choices={options.align} current={effective.align} choose={align=>change({align})} t={t} lang={lang}/>
      {book&&<button type={button} data-testid="reader-inherit-typography" disabled={!hasOverrides}
        onClick={()=>documentTypography.change(null)}>{t('typographyInherit')}</button>}
    </Block>
    <Block title={t('paper')}>
      <div className="ap-paper-list">
        {paperNames.map(k=><button type={button} key={k} data-paper={k} aria-pressed={reader.scheme===k}
          onClick={()=>updateReader({scheme:k,colors:papers[k]})}>
          <span aria-hidden style={{backgroundColor:papers[k].paper,color:papers[k].ink}}>{t('aa')}</span>{t(k)}
        </button>)}
        <button type={button} aria-label={t('custom')+' · '+t('pageColors')} aria-pressed={reader.scheme==='custom'} onClick={()=>setEdit(true)}>
          <span><Pencil size={16} aria-hidden/></span>{t('custom')}
        </button>
      </div>
    </Block>
    <ProfileList t={t} reader={effective} book={book} apply={r=>{
      if(book) documentTypography.change(typographyOf(r))
      else updateReader(r)
    }}/>
    <ReaderNavigationSettings lang={lang}/>
  </div>
}
export default function Settings({lang,readerOnly=false,documentTypography,openAdaptive}:Props) {
  const [page,setPage] = useState<'app'|'reading'>(readerOnly?'reading':'app')
  useBackLayer(!readerOnly&&page==='reading',()=>setPage('app'),60)
  const {updateReader,updateUI,canUndo,undo,storageError} = useAppearance()
  const t=translator(lang)
  return <div className="ur-theme" data-testid="appearance" dir={lang==='ar'?'rtl':'ltr'} lang={lang}>
    {!readerOnly&&<div className="ap-tabs">
      {(['app','reading'] as const).map(x=><button key={x} type={button} data-appearance={x} onClick={()=>setPage(x)} aria-pressed={page===x}>{t(x)}</button>)}
    </div>}
    {storageError&&<small role="alert">{t('storage')}</small>}
    {page==='app'?<AppSettings lang={lang} t={t}/>:<ReaderSettings lang={lang} t={t} documentTypography={documentTypography} openAdaptive={openAdaptive}/>}
    {!openAdaptive&&!readerOnly&&<div className="ap-actions ap-bottom">
      <button type={button} onClick={()=>page==='app'?updateUI(defaultUI):updateReader(defaultReader)}><RotateCcw size={15} aria-hidden/>{t('reset')}</button>
      {canUndo(page)&&<button type={button} onClick={()=>undo(page)}><Undo2 size={15} aria-hidden/>{t('undo')}</button>}
    </div>}
  </div>
}
