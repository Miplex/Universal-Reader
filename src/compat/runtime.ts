/**
 * Feature checks, not a device or Android-version allowlist. This runs in
 * the UI and in each parser's own realm, before any reader or PDF.js code.
 * Keep this dependency-free: pdf/assets.mjs also bundles it for static workers.
 */
function missingMethod(target: object, key: string, method: Function) {
  if (typeof Reflect.get(target, key) !== 'function') {
    Object.defineProperty(target, key, { value: method, writable: true, configurable: true })
  }
}

missingMethod(AbortSignal.prototype, 'throwIfAborted', function throwIfAborted(this: AbortSignal) {
  if (!this.aborted) return
  if ('reason' in this) throw this.reason
  throw new DOMException('Aborted', 'AbortError')
})

missingMethod(Object, 'hasOwn', function hasOwn(object: object, key: PropertyKey) {
  return Object.prototype.hasOwnProperty.call(object, key)
})

// The PDF.js legacy build still uses this for every document loading task,
// renderer, transport and worker message. Preserve Promise subclasses.
missingMethod(Promise, 'withResolvers', function withResolvers(this: PromiseConstructor) {
  let resolve!: (value: unknown) => void
  let reject!: (reason?: unknown) => void
  const promise = new this((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
})

// PDF font/encoding tables and the adaptive layout worker use relative indexes.
function at(this: ArrayLike<unknown>, index: number) {
  const offset = Math.trunc(+index) || 0
  const i = offset < 0 ? this.length + offset : offset
  return i < 0 || i >= this.length ? undefined : this[i]
}
for (const proto of [Array.prototype, String.prototype, Object.getPrototypeOf(Uint8Array.prototype)]) {
  missingMethod(proto, 'at', at)
}
export {}
