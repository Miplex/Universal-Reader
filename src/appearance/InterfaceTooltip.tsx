import {useEffect, useLayoutEffect, useRef, useState} from 'react'

// Browser-owned title popups ignore the app scale. A single overlay serves
// dynamic controls too; their accessible names remain on the controls.
export function InterfaceTooltip() {
  const [target, setTarget] = useState<HTMLElement>()
  const tip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let anchor: HTMLElement|undefined
    let timer: number|undefined
    let keyboard = false
    const hide = () => {
      clearTimeout(timer)
      if (anchor) setTarget(undefined)
      anchor = undefined
    }
    const show = (event:PointerEvent|FocusEvent) => {
      if ('pointerType' in event ? event.pointerType !== 'mouse' : !keyboard) return
      const node = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-ui-hint]') : null
      if (!node?.dataset.uiHint || node === anchor || node.closest('[data-section-content]')) return
      hide()
      anchor = node
      timer = window.setTimeout(() => { if (node.isConnected) setTarget(node) }, keyboard ? 0 : 400)
    }
    const leave = (event:PointerEvent|FocusEvent) => {
      if (anchor && !(event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))) hide()
    }
    const key = () => { keyboard = true; hide() }
    const press = () => { keyboard = false; hide() }
    document.addEventListener('pointerover',show)
    document.addEventListener('pointerout',leave)
    document.addEventListener('focusin',show)
    document.addEventListener('focusout',leave)
    document.addEventListener('keydown',key,true)
    document.addEventListener('pointerdown',press,true)
    document.addEventListener('scroll',hide,true)
    window.addEventListener('resize',hide)
    window.addEventListener('blur',hide)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover',show)
      document.removeEventListener('pointerout',leave)
      document.removeEventListener('focusin',show)
      document.removeEventListener('focusout',leave)
      document.removeEventListener('keydown',key,true)
      document.removeEventListener('pointerdown',press,true)
      document.removeEventListener('scroll',hide,true)
      window.removeEventListener('resize',hide)
      window.removeEventListener('blur',hide)
    }
  },[])
  useLayoutEffect(() => {
    const el = tip.current
    if (!target || !el) return
    const {clientWidth:w,clientHeight:h} = document.documentElement
    const {top,left,bottom,width} = target.getBoundingClientRect()
    const x = Math.min(w-el.offsetWidth-8,left+(width-el.offsetWidth)/2)
    const y = top > el.offsetHeight+14 ? top-el.offsetHeight-6 : Math.min(bottom+6,h-el.offsetHeight-8)
    el.style.left = Math.max(8,x)+'px'
    el.style.top = Math.max(8,y)+'px'
  },[target])
  return target ? <div role="tooltip" className="ui-hint" dir="auto" ref={tip}>{target.dataset.uiHint}</div> : null
}
