import { useEffect, useState } from 'react'
import { Check, Pipette } from 'lucide-react'
import { fromRGB, fromHSL, isColor, toRGB, toHSL } from './colors'
import type { Message, translator } from './messages'

type T = ReturnType<typeof translator>
type Channel = [number,number,number]

function Channels({value,onChange,t}:{value:string;onChange:(x:string)=>void;t:T}) {
  const [hex,setHex] = useState(value)
  const [hsl,setHsl] = useState(()=>toHSL(value))
  const rgb = toRGB(value)
  useEffect(()=>{
    if (hex.toLowerCase() !== value) setHex(value)
    // Do not lose a chosen hue when saturation is zero.
    if (fromHSL(hsl) !== value) setHsl(toHSL(value))
  },[value])
  const group = (mode:'RGB'|'HSL', values:Channel, keys:Message[], maxima:number[]) =>
    <fieldset className="ap-channels">
      <legend dir="ltr">{t(mode)}</legend>
      <div dir="ltr">
        {keys.map((key,i)=><label key={key}>
          <span dir="auto">{t(key)}</span>
          <input aria-label={t(key)} type="number" max={maxima[i]} min={0} step="1" inputMode="numeric" value={values[i]}
            onFocus={event=>event.currentTarget.select()}
            onChange={event=>{
              const n = Math.max(0,Math.min(maxima[i],Math.round(Number(event.currentTarget.value))))
              const next:Channel = [...values]
              next[i] = Number.isFinite(n)?n:0
              if (mode==='HSL') { setHsl(next); onChange(fromHSL(next)) }
              else onChange(fromRGB(next))
            }}/>
        </label>)}
      </div>
    </fieldset>
  return <div className="ap-channels-wrap">
    <div className="ap-hex">
      <label className="ap-pipette" style={{backgroundColor:value}}>
        <Pipette size={21} aria-hidden/>
        <input type="color" value={value} aria-label={t('palette')} onChange={event=>onChange(event.currentTarget.value)}/>
      </label>
      <label dir="ltr">{t('HEX')}
        <input type="text" spellCheck={false} maxLength={7} autoComplete="off" dir="ltr" aria-invalid={!isColor(hex)} value={hex}
          onBlur={()=>setHex(value)} onFocus={e=>e.currentTarget.select()}
          onChange={e=>{
            const raw = e.currentTarget.value
            const next = raw.startsWith('#') ? raw : '#'+raw
            setHex(next)
            if (isColor(next)) onChange(next.toLowerCase())
          }}/>
      </label>
    </div>
    {group('RGB',rgb,['red','green','blue'],[255,255,255])}
    {group('HSL',hsl,['hue','saturation','lightness'],[360,100,100])}
  </div>
}
export function ColorEditor<K extends Message>({fields,colors,onChange,t}:{
  fields:readonly K[]; colors:Record<K,string>; onChange:(p:Record<K,string>)=>void; t:T
}) {
  const [field,setField] = useState<K>(fields[0])
  return <div className="ap-color-editor">
    <div className="ap-fields">
      {fields.map(key=><button type="button" key={key} data-token={key} aria-pressed={key===field}
        onClick={()=>setField(key)}>
        <i aria-hidden style={{backgroundColor:colors[key]}}/>
        <span>{t(key)}</span>
        {key===field&&<Check size={15} aria-hidden/>}
      </button>)}
    </div>
    <div className="ap-current">
      <strong>{t(field)}</strong>
      <Channels key={field} value={colors[field]} onChange={value=>onChange({...colors,[field]:value})} t={t}/>
    </div>
  </div>
}
