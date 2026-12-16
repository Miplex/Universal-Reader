import { afterEach, describe, expect, it, vi } from 'vitest'
import { BackLayers, ExitConfirmation, exitMessage, listenNativeBack } from '../src/platform/back'

describe('Back priority', () => {
  it('only the topmost layer is called; mounts with equal priority use LIFO', () => {
    const stack = new BackLayers()
    const calls: string[] = []
    const mount = (name: string, priority: number) => stack.register({
      priority, close: () => calls.push(name),
    })
    const dialog = mount('dialog', 110)
    const panel = mount('panel', 50)
    const subpage = mount('editor', 75)
    const popup = mount('popup', 110)
    for (const dispose of [popup, dialog, subpage, panel]) {
      expect(stack.dismiss()).toBe(true)
      dispose()
    }
    expect(calls).toEqual(['popup', 'dialog', 'editor', 'panel'])
    expect(stack.dismiss()).toBe(false)
  })

  it('a busy dialog consumes the event even when it cannot be dismissed', () => {
    const stack = new BackLayers()
    const parent = vi.fn()
    stack.register({priority: 50, close: parent})
    stack.register({priority: 110, close: () => {}})
    expect(stack.dismiss()).toBe(true)
    expect(stack.visible).toBe(true)
    expect(parent).not.toHaveBeenCalled()
  })
})

describe('Home exit confirmation', () => {
  afterEach(() => vi.useRealTimers())

  it('first press only shows a localized snackbar; a second after 1999 ms confirms once', () => {
    vi.useFakeTimers()
    const shown = vi.fn()
    const gate = new ExitConfirmation(shown)
    expect(gate.press()).toBe(false)
    expect(shown).toHaveBeenLastCalledWith(true)
    expect(exitMessage.en).toBe('Press back again to exit')
    expect(new Set(Object.values(exitMessage)).size).toBe(4)
    vi.advanceTimersByTime(1999)
    expect(gate.press()).toBe(true)
    expect(shown).toHaveBeenLastCalledWith(false)
    expect(vi.getTimerCount()).toBe(0)
    expect(gate.press()).toBe(false)
    gate.reset()
  })

  it.each([2000, 2300])('expiration at %i ms requires a new confirmation', delay => {
    vi.useFakeTimers()
    const shown = vi.fn()
    const gate = new ExitConfirmation(shown)
    expect(gate.press()).toBe(false)
    vi.advanceTimersByTime(delay)
    expect(shown).toHaveBeenLastCalledWith(false)
    expect(gate.press()).toBe(false)
    expect(shown).toHaveBeenLastCalledWith(true)
    gate.reset()
  })

  it('respects a custom interval and allows cancel on navigation or backgrounding', () => {
    vi.useFakeTimers()
    const gate = new ExitConfirmation(vi.fn(), 500)
    expect(gate.press()).toBe(false)
    vi.advanceTimersByTime(600)
    expect(gate.press()).toBe(false)
    gate.reset()
    expect(vi.getTimerCount()).toBe(0)
    expect(gate.press()).toBe(false)
    vi.advanceTimersByTime(400)
    expect(gate.press()).toBe(true)
  })
})

describe('Capacitor App listener lifetime', () => {
  it('unregisters once and ignores events after disposal, even with a late handle', async () => {
    let deliver!: () => void
    let complete!: (handle: {remove(): Promise<void>}) => void
    const remove = vi.fn(async () => {})
    const press = vi.fn()
    const dispose = listenNativeBack(callback => {
      deliver = callback
      return new Promise(resolve => { complete = resolve })
    }, press)
    deliver()
    expect(press).toHaveBeenCalledTimes(1)
    dispose()
    deliver()
    expect(press).toHaveBeenCalledTimes(1)
    complete({ remove })
    await Promise.resolve()
    expect(remove).toHaveBeenCalledTimes(1)
  })
})
