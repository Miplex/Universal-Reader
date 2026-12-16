import { Capacitor, registerPlugin } from '@capacitor/core'

interface BackupSink {
  begin(options: { name: string; size: number }): Promise<{ cancelled: boolean }>
  write(options: { offset: number; data: string }): Promise<void>
  finish(): Promise<void>
  abort(): Promise<void>
}

const sink = registerPlugin<BackupSink>('ReaderBackup')
const CHUNK = 384 * 1024
export const diagnosticFile = 'reader-import-diagnostics.json'

function encode(part: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(reader.error)
    reader.onabort = () => reject(new Error('aborted'))
    reader.readAsDataURL(part)
  })
}

/** On Android the native system picker supplies the destination, never a path from a book. */
export async function saveFile(filename: string, data: Blob): Promise<boolean> {
  if (data.size > 2 ** 31) throw new Error('tooLarge')
  const diagnostic = filename === diagnosticFile && data.size <= CHUNK && data.type === 'application/json'
  if (!data.size || (!diagnostic && !/^[^/\\\x00-\x1f]{1,150}\.uread$/i.test(filename))) throw new Error('invalidBackup')
  if (Capacitor.getPlatform() === 'android') {
    if ((await sink.begin({ name: filename, size: data.size })).cancelled) return false
    try {
      // Wait for each native write: bound both bridge payloads and queued memory.
      for (let offset = 0; offset < data.size; offset += CHUNK) {
        await sink.write({ offset, data: await encode(data.slice(offset, offset + CHUNK)) })
      }
      await sink.finish()
      return true
    } catch (error) {
      await sink.abort().catch(() => undefined)
      throw error
    }
  }

  const link = document.createElement('a')
  link.href = URL.createObjectURL(data)
  link.download = filename
  link.hidden = true
  document.body.appendChild(link)
  try {
    link.click()
    // The browser owns the final download dialog; this means "requested", not "written".
    return true
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  }
}
