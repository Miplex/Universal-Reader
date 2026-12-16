import {describe, expect, it} from 'vitest'
import {canTurn, PageSwipe, resolveNavigation, type NavigationRequest, type ReadingState} from '../src/core/navigation'

const state: ReadingState = {id: 'active-book', count: 3, mode: 'single', overlay: undefined, selecting: false}
const position = {section: 1, ratio: .35}
const next: NavigationRequest = {type: 'turn', via: 'swipe', step: 1}

describe('unified navigation', () => {
  it('treats a step past either edge as a no-op rather than resetting the scroll ratio', () => {
    expect(resolveNavigation(state, {...position, section: 2}, next)).toBeUndefined()
    expect(resolveNavigation(state, {...position, section: 0}, {...next, step: -1})).toBeUndefined()
  })

  it.each(['button','hardware','keyboard','swipe'] as const)('uses the same page rules for %s', via => {
    expect(resolveNavigation(state, position, {...next, via})?.locator).toEqual({section: 2, ratio: 0})
    expect(resolveNavigation(state, position, {...next, via, step: -1})?.locator).toEqual({section: 0, ratio: 0})
  })

  it('ignores stale or blocked requests; only the active drawer or thumbnail strip may jump', () => {
    for (const patch of [{id: ''}, {count: 0}, {overlay: 'modal'}, {overlay: 'drawer'}, {overlay: 'thumbnails'}, {selecting: true}] as const) {
      const guarded = {...state, ...patch}
      expect(canTurn(guarded)).toBe(false)
      expect(resolveNavigation(guarded, position, next)).toBeUndefined()
    }
    const jump: NavigationRequest = {type: 'jump', via: 'drawer', locator: {section: 2, ratio: .2}, quote: 'term', near: .9}
    expect(resolveNavigation(state, position, jump)).toBeUndefined()
    expect(resolveNavigation({...state, overlay: 'modal'}, position, jump)).toBeUndefined()
    expect(resolveNavigation({...state, overlay: 'drawer'}, position, jump)).toEqual({locator: jump.locator, quote: 'term', near: .9})
    expect(resolveNavigation({...state, overlay: 'drawer'}, position, {...jump, via:'content'})).toBeUndefined()
    expect(resolveNavigation({...state, overlay: 'thumbnails'}, position, {...jump, via:'thumbnail'})?.locator).toEqual(jump.locator)
  })

  it('leaves continuous and spread scrolling native without disabling deliberate jumps', () => {
    for (const mode of ['continuous','spread'] as const) {
      expect(resolveNavigation({...state, mode}, position, next)).toBeUndefined()
      expect(resolveNavigation({...state, mode}, position, {...next, via: 'hardware'})?.locator.section).toBe(2)
    }
  })

  it('rejects invalid page numbers and ignores redundant scroll updates without losing anchors', () => {
    for (const section of [-1, 3, NaN, Infinity, 1.4]) {
      expect(resolveNavigation(state, position, {type: 'jump', via:'content', locator: {section, ratio: 0}})).toBeUndefined()
    }
    const scroll = (ratio: number, anchor?: string) => resolveNavigation(state, position, {
      type: 'scroll', locator: {...position, ratio, anchor},
    })
    expect(scroll(NaN)).toBeUndefined()
    expect(scroll(.3501)).toBeUndefined()
    expect(scroll(.3501, 'b7')?.locator.anchor).toBe('b7')
    expect(scroll(2)?.locator.ratio).toBe(1)
  })

  it('uses a viewport step in a long chapter for hardware/PageDown, not for explicit chapter links', () => {
    const flow = {...state, mode:'flow' as const}
    const byScreen = () => ({...position, ratio:.74})
    expect(resolveNavigation(flow, position, {...next, via:'hardware'}, byScreen)?.locator).toEqual(byScreen())
    expect(resolveNavigation(flow, position, {...next, via:'keyboard', byScreen:true}, byScreen)?.locator).toEqual(byScreen())
    expect(resolveNavigation(flow, position, {...next, via:'button'}, byScreen)?.locator.section).toBe(2)
    expect(resolveNavigation(state, position, {...next, via:'hardware'}, byScreen)?.locator.section).toBe(2)
  })
})

const point = (x:number, time=0, y=150, id=9) => ({x,y,time,id})
function gesture(x=200) {
  const g=new PageSwipe()
  g.begin(point(x),400)
  return g
}
describe('single-contact gesture recognition', () => {
  it('determines physical direction and consumes only one release', () => {
    const g=gesture()
    expect(g.release(point(76,140),'normal')).toBe(1)
    expect(g.release(point(76,141),'normal')).toBeUndefined()
    expect(gesture().release(point(307,130),'normal')).toBe(-1)
  })

  it.each([['low',96],['normal',64],['high',40]] as const)('threshold %s: %i CSS pixels', (sensitivity, minimum) => {
    expect(gesture().release(point(200-minimum,80),sensitivity)).toBe(1)
    expect(gesture().release(point(201-minimum,80),sensitivity)).toBeUndefined()
  })

  it('accepts both quick flicks and deliberate long swipes, not slow drifts or long holds', () => {
    expect(gesture().release(point(120,100),'normal')).toBe(1)
    expect(gesture().release(point(70,1350),'normal')).toBe(1)
    expect(gesture().release(point(120,1200),'normal')).toBeUndefined()
    expect(gesture().release(point(20,1850),'normal')).toBeUndefined()
  })

  it('rejects vertical and reversed paths even if they end at a valid horizontal displacement', () => {
    const g=gesture()
    g.track(point(195,40,192))
    expect(g.release(point(60,160),'normal')).toBeUndefined()
    const reverse=gesture()
    reverse.track(point(258,65))
    expect(reverse.release(point(60,170),'normal')).toBeUndefined()
    expect(gesture().release(point(100,200,275),'normal')).toBeUndefined()
  })

  it('rejects screen edges, touch identity changes and contacts canceled mid-gesture', () => {
    expect(gesture(20).release(point(196,180),'normal')).toBeUndefined()
    expect(gesture(380).release(point(175,240),'normal')).toBeUndefined()
    expect(gesture().release(point(84,200,148,11),'normal')).toBeUndefined()
    const g=gesture()
    g.cancel()
    expect(g.release(point(68,120),'normal')).toBeUndefined()
  })
})
