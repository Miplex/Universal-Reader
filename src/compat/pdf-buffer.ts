/**
 * Only loaded with the PDF.js parser. Its font compiler trims a newly
 * allocated, non-shared ArrayBuffer using transferToFixedLength(offset).
 * Without this, older engines silently draw blank pages even though the
 * text layer and page count both look correct. Never copy the source PDF.
 */
if (typeof Reflect.get(ArrayBuffer.prototype, 'transferToFixedLength') !== 'function') {
  Object.defineProperty(ArrayBuffer.prototype, 'transferToFixedLength', {
    configurable: true, writable: true,
    value: function transferToFixedLength(this: ArrayBuffer, length = this.byteLength) {
      const n = Math.trunc(+length) || 0
      if (n < 0 || !Number.isSafeInteger(n)) throw new RangeError('Invalid buffer length')
      const copy = new ArrayBuffer(n)
      new Uint8Array(copy).set(new Uint8Array(this, 0, Math.min(this.byteLength, n)))
      // Passing ownership to a local channel detaches the original even in
      // engines without structuredClone. No message leaves this realm.
      const { port1, port2 } = new MessageChannel()
      try { port1.postMessage(this, [this]) }
      finally { port1.close(); port2.close() }
      return copy
    },
  })
}
export {}
