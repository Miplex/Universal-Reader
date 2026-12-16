import type { Locator } from './model'
import { clamp } from './reader-position'

export type Direction = -1 | 1
export type PageLayout = 'single' | 'continuous' | 'spread'
export type ReaderMode = PageLayout | 'adaptive' | 'flow'
export type ReadingState = {
  id: string
  mode: ReaderMode
  count: number
  overlay: 'drawer' | 'thumbnails' | 'modal' | undefined
  selecting: boolean
}
export type Destination = { locator: Locator; quote?: string; near?: number }
export type NavigationRequest =
  | { type: 'turn'; via: 'button' | 'swipe' | 'hardware' | 'keyboard'; step: Direction; byScreen?: boolean }
  | ({ type: 'jump'; via: 'drawer' | 'content' | 'thumbnail' } & Destination)
  | { type: 'scroll'; locator: Locator }

export function canTurn(state: ReadingState) {
  return !!state.id && state.count > 0 && !state.overlay && !state.selecting
}

/**
 * The only route from a navigation request to a new reader locator. Rejected
 * steps are no-ops, not clamps: e.g. Next on the last page must not reset
 * its scroll position. A scroll report records a position, never scrolls again.
 */
export function resolveNavigation(
  state: ReadingState,
  current: Locator,
  request: NavigationRequest,
  // Flow documents can use viewport steps rather than skipping a long chapter.
  flowStep?: (direction: Direction) => Locator,
): Destination | undefined {
  if (!state.id || !state.count) return
  let target: Destination
  if (request.type === 'turn') {
    if (!canTurn(state)) return
    if (request.via === 'swipe' && (state.mode === 'continuous' || state.mode === 'spread')) return
    const byScreen = state.mode === 'flow' &&
      (request.via === 'hardware' || (request.via === 'keyboard' && request.byScreen)) && flowStep
    target = { locator: byScreen ? byScreen(request.step) : {section: current.section + request.step, ratio: 0} }
  } else if (request.type === 'jump') {
    // The active surface may issue its own explicit jump. Never allow an
    // obscured document or a shortcut to move behind a drawer or a note.
    const surface = request.via === 'drawer' ? 'drawer' : request.via === 'thumbnail' ? 'thumbnails' : undefined
    if (surface !== state.overlay) return
    target = {locator: request.locator, quote: request.quote, near: request.near}
  } else {
    target = {locator: request.locator}
  }
  const {section, ratio} = target.locator
  if (!Number.isInteger(section) || section < 0 || section >= state.count || !Number.isFinite(ratio)) return
  if (request.type === 'scroll' && section === current.section &&
      Math.abs(ratio - current.ratio) <= .001 && target.locator.anchor === current.anchor) return
  return {...target, locator: {...target.locator, ratio: clamp(ratio)}}
}

export type Sensitivity = 'low' | 'normal' | 'high'
const threshold = {low: 96, normal: 64, high: 40}

type Point = {x: number; y: number}
type Sample = Point & {id: number; time: number}

/** One contact, one possible decision on release. Numbers are CSS px and ms.
 * Reject a vertical start or a substantial reversal even if the final vector
 * is horizontal. A longer deliberate drag can finish slower than a flick.
 */
export class PageSwipe {
  private start?: Sample
  private furthest = 0

  begin(sample: Sample, width: number) {
    this.start = sample.x > 24 && sample.x < width - 24 ? sample : undefined
    this.furthest = 0
  }

  cancel() { this.start = undefined }

  track(sample: Sample) {
    const start = this.start
    if (!start) return
    const dx = sample.x - start.x
    const vertical = Math.abs(sample.y - start.y)
    if (sample.id !== start.id || sample.time - start.time > 1800 ||
        vertical > Math.max(18, Math.abs(dx) * .55) ||
        (Math.abs(this.furthest) > 24 && (this.furthest - dx) * Math.sign(this.furthest) > 24)) {
      this.cancel()
      return
    }
    if (Math.abs(dx) > Math.abs(this.furthest)) this.furthest = dx
  }

  release(sample: Sample, sensitivity: Sensitivity): Direction | undefined {
    this.track(sample)
    const start = this.start
    this.cancel()
    if (!start) return
    const dx = sample.x - start.x
    const duration = sample.time - start.time
    const distance = Math.abs(dx)
    const minimum = threshold[sensitivity]
    if (duration < 0 || distance < minimum) return
    const velocity = distance / Math.max(1, duration)
    if (velocity < (distance >= minimum * 1.5 ? .075 : .16)) return
    return dx < 0 ? 1 : -1
  }
}
