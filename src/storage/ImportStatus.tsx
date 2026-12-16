import {useEffect,useState,useSyncExternalStore} from 'react'
import {X} from 'lucide-react'
import type {Lang} from '../core/model'
import {displayFormat} from '.'
import {imports, terminal, type Stage} from './ImportQueue'
import {bytes,count,localize,pct,type Word} from './strings'
import {pickerCopy} from '../platform/importCopy'

const status:Record<Stage,Word> = {
  waiting:'waiting',validating:'validating',importing:'importing',processing:'processing',
  ready:'ready',failed:'importFailed',cancelled:'cancelled',duplicate:'possibleDuplicate',skipped:'skipped'
}

export function ImportStatus({lang}:{lang:Lang}) {
  const t=localize(lang)
  const jobs=useSyncExternalStore(imports.subscribe,imports.getSnapshot)
  const [limit,setLimit]=useState(32)
  const done=jobs.filter(job=>terminal(job.stage)).length
  const active=jobs.length-done
  const success=jobs.filter(job=>job.stage==='ready').length
  useEffect(()=>{
    if (!jobs.length) {setLimit(32);return}
    if (active || jobs.some(j=>j.stage==='failed')) return
    const timer=window.setTimeout(()=>imports.dismiss(),4500)
    return ()=>window.clearTimeout(timer)
  },[active,jobs])
  if (!jobs.length) return null
  // Keep unresolved decisions and failures reachable even in a long batch.
  const order=(stage:Stage)=>stage==='duplicate'||stage==='failed'?0:terminal(stage)?3:stage==='waiting'?2:1
  const rows=[...jobs].sort((a,b)=>order(a.stage)-order(b.stage))
  return <div className="ur-lib-status ur-import" data-testid="import-queue">
    <div className="ur-lib-bar">
      <span role="status">{t('imported')}: {count(success,lang)} / {count(jobs.length,lang)}
        {jobs.length>1 && <> · {t('finished')} {pct(done/jobs.length*100,lang)}</>}
      </span>
      <div className="ur-lib-actions">
        {active>1 && <button className="ur-lib-link" data-import-action="cancel-all" onClick={()=>imports.cancel()}>{t('cancelAll')}</button>}
        {done>0 && <button className="ur-lib-icon" aria-label={t('clearFinished')} data-ui-hint={t('clearFinished')} onClick={()=>imports.dismiss()}><X/></button>}
      </div>
    </div>
    {jobs.length>1 && <progress aria-label={t('finished')} value={done} max={jobs.length}/>}
    <div className="ur-import-list">
      {rows.slice(0,limit).map(job=>{
        const label=t(status[job.stage])
        const format=job.format?displayFormat(job.format):job.name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toUpperCase()
        const action=(key:Word)=>t(key)+' · '+job.name
        return <div className="ur-import-row" key={job.id} data-import-state={job.stage}>
          <div className="ur-import-info">
            <strong dir="auto" data-ui-hint={job.name}>{job.name||t('file')}</strong>
            <small>{format&&<><bdi>{format}</bdi> · </>}<bdi>{bytes(job.size,lang)}</bdi> · {label}</small>
            {job.stage==='duplicate' && <small>{t('duplicateHint')} <bdi>{job.existingTitle}</bdi></small>}
            {job.stage==='failed' && job.error && <small role="alert">{t(job.error)}</small>}
            {!terminal(job.stage) && job.stage!=='duplicate' &&
              (job.bytesRead!==undefined ? <>
                <small>{t('readBytes')}: {pct(Math.floor(job.bytesRead*100/job.size),lang)}</small>
                <progress aria-label={t('readBytes')+' · '+job.name} max={job.size} value={job.bytesRead}/>
              </> : <progress aria-label={label+' · '+job.name}/>)}
          </div>
          <div className="ur-lib-actions">
            {job.stage==='duplicate' ? (['skip','keep','replace'] as const).map((choice,index)=>{
              const word=(['skipFile','keepBoth','replaceFile'] as const)[index]
              return <button className={choice==='replace'?'ur-lib-btn':'ur-lib-link'} key={choice}
                aria-label={action(word)} data-import-action={choice} onClick={()=>imports.decide(job.id,choice)}>{t(word)}</button>
            }) : job.stage==='failed' ? job.reselect ? <small>{pickerCopy[lang].reselect}</small> :
            <button className="ur-lib-link" data-import-action="retry" aria-label={action('retry')} disabled={job.locked}
              onClick={()=>imports.retry(job.id)}>{t('retry')}</button> :
            !terminal(job.stage) &&
            <button className="ur-lib-link" data-import-action="cancel" aria-label={action('cancel')} disabled={job.locked}
              onClick={()=>imports.cancel(job.id)}>{t('cancel')}</button>}
          </div>
        </div>
      })}
      {jobs.length>limit && <button className="ur-lib-link" onClick={()=>setLimit(limit+32)}>{t('more')}</button>}
    </div>
  </div>
}
