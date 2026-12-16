import type { PluginListenerHandle } from '@capacitor/core'
import { useLayoutEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { Lang } from '../core/model'

export const exitMessage: Record<Lang, string> = {
  en: 'Press back again to exit',
  ru: 'Нажмите «Назад» ещё раз для выхода',
  tr: 'Çıkmak için tekrar geri tuşuna basın',
  ar: 'اضغط على زر الرجوع مرة أخرى للخروج',
}

type Layer = { priority: number; close: () => void }

/** One action per press; equal-priority overlays close in reverse opening order. */
export class BackLayers {
  private readonly active = new Set<Layer>()
  changed?: () => void

  register(layer: Layer) {
    this.active.add(layer)
    this.changed?.()
    return () => {
      this.active.delete(layer)
      this.changed?.()
    }
  }

  get visible() { return this.active.size > 0 }

  dismiss() {
    let top: Layer | undefined
    for (const layer of this.active) {
      if (!top || layer.priority >= top.priority) top = layer
    }
    if (!top) return false
    // A dialog in the middle of a write may deliberately refuse dismissal.
    top.close()
    return true
  }
}

const layers = new BackLayers()

// Do not re-order layers when their owner re-renders with a new callback.
export function useBackLayer(active: boolean, close: () => void, priority = 100) {
  const latest = useRef(close)
  useLayoutEffect(() => { latest.current = close })
  useLayoutEffect(() => {
    if (active) return layers.register({ priority, close: () => latest.current() })
  }, [active, priority])
}

export function cancelDialog(event: {preventDefault(): void}) {
  event.preventDefault()
  layers.dismiss()
}

export class ExitConfirmation {
  private deadline = 0
  private timeout?: ReturnType<typeof setTimeout>

  constructor(private message: (shown: boolean) => void, private interval = 2000) {}

  press() {
    const now = performance.now()
    const confirmed = now < this.deadline
    this.reset()
    if (!confirmed) {
      this.deadline = now + this.interval
      this.message(true)
      this.timeout = setTimeout(this.reset, this.interval)
    }
    return confirmed
  }

  reset = () => {
    if (!this.deadline) return
    clearTimeout(this.timeout)
    this.deadline = 0
    this.message(false)
  }
}

/** Capacitor may still be registering when React tears the root down. */
export function listenNativeBack(register: (press: () => void) => Promise<PluginListenerHandle>, press: () => void) {
  let live = true
  const subscription = register(() => { if (live) press() })
  const report = (error: unknown) => console.error('Android Back listener', error)
  void subscription.catch(report)
  return () => {
    live = false
    void subscription.then(handle => handle.remove(), () => {}).catch(report)
  }
}

type Entry = { path: string; from?: string; overlay?: boolean }
const path = () => location.hash.slice(1) || 'home'

/**
 * Section history is shared by browser, PWA and native Android. One temporary
 * same-URL entry protects all open web overlays. It is re-armed after each
 * user Back while a layer remains. Native uses the App event instead; never
 * listen for Cordova's extra 'backbutton' event or call WebView.goBack too.
 */
export class BackController {
  // Check the bridge injected by the Android shell before importing the JS
  // SDK. Browser/PWA and other hosts must not initialize the native runtime.
  private readonly native = (window as Window & {
    Capacitor?: {getPlatform?(): string}
  }).Capacitor?.getPlatform?.() === 'android'
  private readonly exit: ExitConfirmation
  private current!: Entry
  private mounted = false
  private traversing = false
  private queued?: string

  constructor(private onRoute: () => void, showPrompt: (shown: boolean) => void) {
    this.exit = new ExitConfirmation(showPrompt)
  }

  private write(entry: Entry, replace = false) {
    const state = { ...history.state, universalReader: entry }
    const url = path() === entry.path ? location.href : '#' + entry.path
    if (replace) history.replaceState(state, '', url)
    else history.pushState(state, '', url)
    this.current = entry
  }

  private read(): Entry | undefined {
    const entry = history.state?.universalReader
    return entry?.path === path() ? entry : undefined
  }

  mount() {
    this.mounted = true
    const entry = this.read()
    // A direct URL to a book still needs a safe destination for Reader Back.
    if (!entry && path().startsWith('read/')) {
      const book = path()
      this.write({path: 'library'}, true)
      this.write({path: book, from: 'library'})
    } else {
      this.write(entry ?? {path: path()}, true)
    }
    layers.changed = this.syncLayers
    this.syncLayers()
    window.addEventListener('popstate', this.restore)
    window.addEventListener('hashchange', this.restore)
    window.addEventListener('keydown', this.keyboard, true)
    window.addEventListener('pagehide', this.exit.reset)
    document.addEventListener('visibilitychange', this.exit.reset)
    const stop = this.native
      ? listenNativeBack(
          cb => import('@capacitor/app').then(({ App }) => App.addListener('backButton', cb)),
          () => this.back(true),
        )
      : undefined
    return () => {
      this.mounted = false
      layers.changed = undefined
      stop?.()
      this.exit.reset()
      window.removeEventListener('popstate', this.restore)
      window.removeEventListener('hashchange', this.restore)
      window.removeEventListener('keydown', this.keyboard, true)
      window.removeEventListener('pagehide', this.exit.reset)
      document.removeEventListener('visibilitychange', this.exit.reset)
    }
  }

  private traverse(delta: number) {
    if (this.traversing) return
    this.traversing = true
    history.go(delta)
  }

  private syncLayers = () => {
    this.exit.reset()
    if (this.native) return
    // Coalesce layout-effect cleanup/setup when changing drawers or opening
    // a nested editor, rather than growing a stack of stale history entries.
    queueMicrotask(() => {
      if (!this.mounted || this.traversing || path() !== this.current.path) return
      if (layers.visible && !this.current.overlay) this.write({...this.current, overlay: true})
      else if (!layers.visible && this.current.overlay) this.traverse(-1)
    })
  }

  private restore = () => {
    const previous = this.current
    const internal = this.traversing
    this.traversing = false
    this.current = this.read() ?? {path: path(), from: previous.path}
    if (previous.path !== this.current.path) {
      this.exit.reset()
      if (!this.read()) this.write(this.current, true)
      this.onRoute()
    } else if (previous.overlay && !this.current.overlay && !internal) {
      // Synchronously observe whether the action closed a layer or was
      // intentionally blocked (e.g. a restore transaction in progress).
      flushSync(() => layers.dismiss())
      this.syncLayers()
    }
    // Forward may reach a dismissed overlay's URL after a manual close.
    // Its draft is intentionally not persisted. Return to the real section
    // rather than leaving the next Back press on a phantom dialog.
    if (this.current.overlay && !layers.visible) this.syncLayers()
    if (this.queued) {
      const next = this.queued
      this.queued = undefined
      this.navigate(next)
    }
  }

  navigate(next: string) {
    if (this.traversing) { this.queued = next; return }
    if (next === this.current.path) return
    this.exit.reset()
    // Even books opened from Notes/Home should go back to the Library.
    if (next.startsWith('read/') && this.current.path !== 'library') {
      this.write({path: 'library', from: this.current.path}, this.current.overlay)
    }
    this.write({path: next, from: this.current.path}, this.current.overlay)
    this.onRoute()
  }

  closeReader = () => {
    if (this.current.from === 'library') this.traverse(this.current.overlay ? -2 : -1)
    else {
      this.write({path: 'library'}, true)
      this.onRoute()
    }
  }

  private keyboard = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
    if (!layers.visible && this.current.path === 'home') return
    e.preventDefault()
    if (!e.repeat) this.back(false)
  }

  private back(native: boolean) {
    if (this.traversing || layers.dismiss()) return
    if (this.current.path.startsWith('read/')) this.closeReader()
    else if (this.current.path !== 'home') {
      if (this.current.from) this.traverse(-1)
      else {
        this.write({path: 'home'}, true)
        this.onRoute()
      }
    } else if (native && this.exit.press()) {
      void import('@capacitor/app').then(({ App }) => App.exitApp()).catch(error => console.error('Android exit', error))
    }
  }
}
