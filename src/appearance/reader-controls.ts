import {useSyncExternalStore} from 'react'

export const readerControlsKey = 'ur.reader-controls.v1'
export const swipeSensitivities = ['low', 'normal', 'high'] as const
export type SwipeSensitivity = typeof swipeSensitivities[number]
export type ReaderControls = Readonly<{
  swipeEnabled: boolean
  swipeSensitivity: SwipeSensitivity
  haptics: boolean
}>

export const defaultReaderControls: ReaderControls = Object.freeze({
  swipeEnabled: true,
  swipeSensitivity: 'normal',
  haptics: false,
})

export function normalizeReaderControls(input: unknown): ReaderControls {
  const value = input && typeof input === 'object' ? input as Partial<ReaderControls> : {}
  return Object.freeze({
    swipeEnabled: typeof value.swipeEnabled === 'boolean' ? value.swipeEnabled : defaultReaderControls.swipeEnabled,
    swipeSensitivity: value.swipeSensitivity && swipeSensitivities.includes(value.swipeSensitivity)
      ? value.swipeSensitivity : defaultReaderControls.swipeSensitivity,
    haptics: typeof value.haptics === 'boolean' ? value.haptics : defaultReaderControls.haptics,
  })
}

function decode(raw: string | null): ReaderControls {
  try { return raw ? normalizeReaderControls(JSON.parse(raw)) : defaultReaderControls }
  catch { return defaultReaderControls }
}

let snapshot: ReaderControls | undefined
let persisted = true
const listeners = new Set<() => void>()
function getSnapshot() {
  if (snapshot) return snapshot
  try { snapshot = decode(localStorage.getItem(readerControlsKey)) }
  catch { snapshot = defaultReaderControls; persisted = false }
  return snapshot
}

function receive(event: StorageEvent) {
  if (event.key !== readerControlsKey && event.key !== null) return
  snapshot = decode(event.newValue)
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener('storage', receive)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      window.removeEventListener('storage', receive)
      // Preserve session-only choices where localStorage was unavailable.
      if (persisted) snapshot = undefined
    }
  }
}

export function useReaderControls() {
  return useSyncExternalStore(subscribe, getSnapshot, () => defaultReaderControls)
}

/** Return false when the current change is only available until this page closes. */
export function updateReaderControls(patch: Partial<ReaderControls>): boolean {
  snapshot = normalizeReaderControls({...getSnapshot(), ...patch})
  try { localStorage.setItem(readerControlsKey, JSON.stringify(snapshot)); persisted = true }
  catch { persisted = false }
  listeners.forEach(listener => listener())
  return persisted
}

export const resetReaderControls = () => updateReaderControls(defaultReaderControls)
