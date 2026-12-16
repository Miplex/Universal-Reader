import {useLayoutEffect, useRef, useState, type HTMLAttributes} from 'react'
import {PageSwipe, type Direction, type Sensitivity} from '../core/navigation'

export type SwipeBinding = {
  enabled: boolean
  sensitivity: Sensitivity
  reverse: boolean
  index: number
  turn: (step: Direction) => boolean
}

type Contact = {identifier: number; clientX: number; clientY: number}
const sample = (point: Contact, time: number) => ({
  id: point.identifier, x: point.clientX, y: point.clientY, time,
})
function available(pane: HTMLDivElement) {
  return !document.hidden && (window.visualViewport?.scale ?? 1) <= 1.01 &&
    pane.scrollWidth <= pane.clientWidth + 1 && (window.getSelection()?.isCollapsed ?? true)
}

/**
 * Attach only to the reading surface, never to the toolbar. No preventDefault:
 * keep native text selection, pinch zoom, vertical scrolling and browser Back.
 * When the page overflows horizontally, panning has exclusive ownership.
 */
export function usePageSwipe(binding: SwipeBinding, surface: 'page' | 'flow' | 'off'): HTMLAttributes<HTMLDivElement> {
  const {enabled, index, sensitivity, reverse, turn} = binding
  const [gesture] = useState(() => new PageSwipe())
  const top = useRef(0)
  useLayoutEffect(() => {
    const cancel = () => gesture.cancel()
    const selection = () => { if (window.getSelection()?.isCollapsed === false) cancel() }
    cancel()
    if (!enabled || surface === 'off') return
    document.addEventListener('selectionchange', selection)
    document.addEventListener('visibilitychange', cancel)
    window.addEventListener('blur', cancel)
    window.addEventListener('resize', cancel)
    return () => {
      cancel()
      document.removeEventListener('selectionchange', selection)
      document.removeEventListener('visibilitychange', cancel)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('resize', cancel)
    }
  }, [enabled, surface, gesture, index, sensitivity, reverse])

  if (!enabled || surface === 'off') return {}
  const style = surface === 'page' ? {touchAction: 'pan-y pinch-zoom'} : undefined
  function begin(pane: HTMLDivElement, target: EventTarget, contact: Contact, time: number) {
    if (!available(pane) || !(target instanceof Element) ||
        target.closest('a,button,select,input,textarea,[contenteditable],table,pre')) return gesture.cancel()
    top.current = pane.scrollTop
    gesture.begin(sample(contact, time), window.innerWidth)
  }
  function end(pane: HTMLDivElement, contact: Contact, time: number) {
    if (!available(pane) || Math.abs(top.current - pane.scrollTop) > 6) return gesture.cancel()
    const step = gesture.release(sample(contact, time), sensitivity)
    if (step) turn(reverse ? (step === 1 ? -1 : 1) : step)
  }

  // Use exactly one input stream. Some touch laptops only expose PointerEvents.
  if (!('ontouchstart' in window)) {
    const point = (e: {pointerId: number; clientX: number; clientY: number}) =>
      ({identifier: e.pointerId, clientX: e.clientX, clientY: e.clientY})
    return {
      style,
      onPointerDown: e => {
        if (!e.isPrimary || e.pointerType !== 'touch') return gesture.cancel()
        begin(e.currentTarget, e.target, point(e), e.timeStamp)
      },
      onPointerMove: e => { if (e.pointerType === 'touch') gesture.track(sample(point(e), e.timeStamp)) },
      onPointerUp: e => { if (e.pointerType === 'touch') end(e.currentTarget, point(e), e.timeStamp) },
      onPointerCancel: () => gesture.cancel(),
    }
  }
  return {
    style,
    onTouchStart: e => {
      if (e.touches.length !== 1) return gesture.cancel()
      begin(e.currentTarget, e.target, e.touches[0], e.timeStamp)
    },
    onTouchMove: e => {
      if (e.touches.length !== 1) return gesture.cancel()
      gesture.track(sample(e.touches[0], e.timeStamp))
    },
    onTouchEnd: e => {
      if (e.touches.length || e.changedTouches.length !== 1) return gesture.cancel()
      end(e.currentTarget, e.changedTouches[0], e.timeStamp)
    },
    onTouchCancel: () => gesture.cancel(),
  }
}
