import type { FlowDoc } from '../core/model'

export function registerFonts(doc: FlowDoc): () => void {
  const faces: FontFace[] = []
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return () => undefined
  for (const font of doc.fonts || []) {
    if (!/^URBook[1-8]$/.test(font.alias)) continue
    try {
      const face = new FontFace(font.alias, font.bytes.slice().buffer, {
        style: font.style, weight: font.weight, display: 'swap'
      })
      // Constructor receives bytes, never a source URL or document CSS.
      // A browser rejecting the font simply leaves the reader fallback active.
      face.loaded.catch(() => undefined)
      document.fonts.add(face)
      faces.push(face)
    } catch { /* a single unusable optional font must not interrupt reading */ }
  }
  return () => { for (const face of faces) document.fonts.delete(face) }
}
