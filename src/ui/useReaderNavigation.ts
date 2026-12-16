import {useCallback, useLayoutEffect, useRef, useState, type RefObject} from 'react'
import {canTurn, resolveNavigation, type Destination, type Direction, type NavigationRequest, type ReadingState} from '../core/navigation'
import type {Locator} from '../core/model'
import {allowDomPageKey, readingWindow, usePageKeys} from '../platform/pageKeys'
import {useReaderControls} from '../appearance/reader-controls'
import type {SwipeBinding} from './usePageSwipe'

type Input = {
  state: ReadingState
  position: RefObject<Locator>
  index: number
  rtl: boolean
  // Existing DjVu and flow swipes follow UI direction; original PDF uses
  // physical left = forward in every locale.
  reverseSwipe: boolean
  commit: (to: Destination, observed: boolean) => void
  flowStep: (step: Direction) => Locator
  search: () => void
}

function editing(element: EventTarget | null) {
  return element instanceof Element && !!element.closest('input,textarea,select,[contenteditable],[role="textbox"],[role="slider"]')
}
function keyStep(key: string, rtl: boolean): Direction | undefined {
  if (key === '[' || key === 'PageUp') return -1
  if (key === ']' || key === 'PageDown') return 1
  if (key === 'ArrowLeft') return rtl ? 1 : -1
  if (key === 'ArrowRight') return rtl ? -1 : 1
}

/** Single owner for shortcuts, button steps, adapter jumps, gestures and scroll
 * reports. Unmount/route changes invalidate the session, including queued
 * native callbacks. Use the last committed locator, not a stale render index,
 * when multiple deliberate presses arrive before React paints.
 */
export function useReaderNavigation(input: Input) {
  const prefs = useReaderControls()
  const latest = useRef({input, prefs})
  const live = useRef(false)
  const [cue, setCue] = useState(0)
  useLayoutEffect(() => { latest.current = {input, prefs} })
  useLayoutEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [input.state.id])

  const dispatch = useCallback((request: NavigationRequest) => {
    if (!live.current) return false
    const {input: current, prefs} = latest.current
    if (request.type !== 'scroll' && document.hidden) return false
    if (request.type === 'turn') {
      if ((request.via === 'hardware' || request.via === 'keyboard') && !readingWindow()) return false
      if (request.via === 'swipe' && !prefs.swipeEnabled) return false
      if (window.getSelection()?.isCollapsed === false) return false
    }
    const from = current.position.current
    const target = resolveNavigation(current.state, from, request, current.flowStep)
    if (!target) return false
    current.commit(target, request.type === 'scroll')
    if (request.type === 'turn' && from.section !== target.locator.section) {
      setCue(n => n + 1)
      if (request.via === 'swipe' && prefs.haptics) {
        try { navigator.vibrate?.(12) } catch { /* Optional; never affect a turn. */ }
      }
    }
    return true
  }, [])
  const hardware = useCallback((step: Direction) => dispatch({type: 'turn', via: 'hardware', step}), [dispatch])
  const choose = useCallback((section: number) => dispatch({
    type: 'jump', via: 'content', locator: {section, ratio: 0},
  }), [dispatch])
  const thumbnail = useCallback((section: number) => dispatch({
    type: 'jump', via: 'thumbnail', locator: {section, ratio: 0},
  }), [dispatch])
  const observe = useCallback((section: number, ratio: number, anchor?: string) =>
    dispatch({type: 'scroll', locator: {section, ratio, ...(anchor ? {anchor} : {})}}), [dispatch])
  const enabled = canTurn(input.state)
  usePageKeys(enabled, hardware)
  useLayoutEffect(() => {
    const held = new Set<string>()
    const clear = () => held.clear()
    const release = (ev: KeyboardEvent) => { held.delete(ev.code || ev.key) }
    const press = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || ev.isComposing ||
          editing(ev.target) || !readingWindow()) return
      const {input: current} = latest.current
      if (!canTurn(current.state) || window.getSelection()?.isCollapsed === false) return
      const step = keyStep(ev.key, current.rtl)
      if (!step && ev.key !== '/') return
      if (step && !allowDomPageKey(ev)) return
      ev.preventDefault()
      const code = ev.code || ev.key
      if (ev.repeat || held.has(code)) return
      held.add(code)
      if (step) dispatch({type: 'turn', via: 'keyboard', step, byScreen: ev.key.startsWith('Page')})
      else current.search()
    }
    window.addEventListener('keydown', press)
    window.addEventListener('keyup', release)
    window.addEventListener('blur', clear)
    document.addEventListener('visibilitychange', clear)
    return () => {
      window.removeEventListener('keydown', press)
      window.removeEventListener('keyup', release)
      window.removeEventListener('blur', clear)
      document.removeEventListener('visibilitychange', clear)
    }
  }, [dispatch])
  const swipe: SwipeBinding = {
    enabled: enabled && prefs.swipeEnabled,
    index: input.index,
    sensitivity: prefs.swipeSensitivity,
    reverse: input.reverseSwipe,
    turn: step => dispatch({type: 'turn', via: 'swipe', step}),
  }
  return {
    swipe, choose, thumbnail, observe, cue, enabled,
    follow: (section: number, anchor?: string) =>
      dispatch({type: 'jump', via: 'content', locator: {section, ratio: 0, ...(anchor ? {anchor} : {})}}),
    step: (step: Direction) => dispatch({type: 'turn', via: 'button', step}),
    go: (section: number, ratio = 0, anchor?: string, quote?: string, near?: number) =>
      dispatch({type: 'jump', via: 'drawer',
        locator: {section, ratio, ...(anchor ? {anchor} : {})}, quote, near}),
  }
}
