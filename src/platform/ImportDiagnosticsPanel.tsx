import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {Capacitor} from '@capacitor/core'
import type {Lang} from '../core/model'
import {inspectStorage} from '../storage'
import {localize,count,type Word} from '../storage/strings'
import {useBackLayer} from './back'
import {
  clearImportLog,diagnosticsRevision,importReport,subscribeImports
} from './importDiagnostics'
import {saveFile,diagnosticFile} from './save'

type Props={lang:Lang}
function LogControls({lang}:Props) {
  const t=localize(lang)
  useSyncExternalStore(subscribeImports,diagnosticsRevision)
  const [storage,setStorage]=useState<Awaited<ReturnType<typeof inspectStorage>>>()
  const [probing,setProbing]=useState(true)
  const [saving,setSaving]=useState(false)
  const [result,setResult]=useState<Word>()
  useEffect(()=>{
    // Probe only on explicit expansion. An unavailable or stalled DB must not
    // prevent exporting the diagnostic trail itself.
    let live=true
    const timer=window.setTimeout(()=>setProbing(false),1200)
    void inspectStorage().then(info=>{if(live)setStorage(info)}).catch(()=>{}).finally(()=>{
      window.clearTimeout(timer)
      if(live)setProbing(false)
    })
    return ()=>{live=false;window.clearTimeout(timer)}
  },[])
  const attempts=importReport(storage).operations
  async function download() {
    setSaving(true)
    setResult(undefined)
    try {
      const data=new Blob([JSON.stringify(importReport(storage))],{type:'application/json'})
      const saved=await saveFile(diagnosticFile,data)
      setResult(!saved?'cancelled':Capacitor.getPlatform()==='android'?'logSuccess':'logRequested')
    } catch { setResult('logFailed') }
    finally { setSaving(false) }
  }
  return <div className="ur-lib-status">
    <p>{t('diagnosticsInfo')}</p>
    <small>{t('attempts')}: {count(attempts.length,lang)}</small>
    <div className="ur-lib-actions">
      <button type="button" className="ur-lib-btn" disabled={saving||probing} aria-busy={saving||probing} data-testid="export-import-log"
        onClick={()=>void download()}>{t('exportLog')}</button>
      <button type="button" className="ur-lib-link" disabled={saving||!attempts.length}
        data-testid="clear-import-log" onClick={()=>{setResult(undefined);clearImportLog()}}>{t('clearLog')}</button>
    </div>
    {result&&<p role={result==='logFailed'?'alert':'status'}>{t(result)}</p>}
  </div>
}
export function ImportDiagnosticsPanel({lang}:Props) {
  const panel=useRef<HTMLDetailsElement>(null)
  const [open,setOpen]=useState(false)
  useBackLayer(open,()=>{
    if(panel.current) panel.current.open=false
    setOpen(false)
  },31)
  return <details data-testid="import-diagnostics" ref={panel} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary style={{cursor:'pointer',color:'var(--muted)',fontSize:'.9em',paddingBlock:'.35em'}}>
      {localize(lang)('diagnostics')}
    </summary>
    {open&&<LogControls lang={lang}/>}
  </details>
}
