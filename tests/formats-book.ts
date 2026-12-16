import { zipSync, strToU8 } from 'fflate'

// Original test-only TrueType: one hand-drawn glyph A and .notdef, 1000 units/em.
// Not a third-party font. Intended only to exercise parsing, registration and cleanup.
const glyph = Buffer.from('AAEAAAAKAIAAAwAgT1MvMkVTRSAAAAEoAAAAYGNtYXAADACUAAABkAAAADRnbHlmYug8iwAAAcwAAAA0aGVhZDC4OVgAAACsAAAANmhoZWEGYAKXAAAA5AAAACRobXR4BkoAMgAAAYgAAAAIbG9jYQAaAAAAAAHEAAAABm1heHAABQANAAABCAAAACBuYW1lcaYPBAAAAgAAAAD5cG9zdAAoAAAAAAL8AAAAJgABAAAAAQAA9msAdl8PPPUAAwPoAAAAAOdF+rYAAAAA50X6tgAyAAAC5AMMAAAAAwACAAAAAAAAAAEAAANI/y4AAAM0ADIAMgLkAAEAAAAAAAAAAAAAAAAAAAACAAEAAAACAAsAAgAAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAwMlAZAABQAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAPz8/PwAAAEEAQQNI/y4AAANIANIAAAAAAAAAAAAAAAAAAAAgAAADNAAAAxYAMgAAAAIAAAADAAAAFAADAAEAAAAUAAQAIAAAAAQABAABAAAAQf//AAAAQf///8AAAQAAAAAAAAAAABoAAAACADIAAALkAwwABwAKAAAzATMBIychBxMhAzIBNkYBNmJU/rpUdAEGgwMM/PTOzgEiAVoAAAAIAGYAAQAAAAAAAQAJAAAAAQAAAAAAAgAHAAkAAQAAAAAABAARABAAAQAAAAAABgAQACEAAwABBAkAAQASADEAAwABBAkAAgAOAEMAAwABBAkABAAiAFEAAwABBAkABgAgAHNVUiBTYW1wbGVSZWd1bGFyVVIgU2FtcGxlIFJlZ3VsYXJVUlNhbXBsZS1SZWd1bGFyAFUAUgAgAFMAYQBtAHAAbABlAFIAZQBnAHUAbABhAHIAVQBSACAAUwBhAG0AcABsAGUAIABSAGUAZwB1AGwAYQByAFUAUgBTAGEAbQBwAGwAZQAtAFIAZQBnAHUAbABhAHIAAAAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAJAAA','base64')
export const text = strToU8
export function fontBook(extra: Record<string,Uint8Array> = {}) {
  return zipSync({
    'mimetype':text('application/epub+zip'),
    'META-INF/container.xml':text('<container><rootfiles><rootfile full-path="library/read.opf"/></rootfiles></container>'),
    'library/read.opf':text('<package><metadata><dc:title>Type specimen</dc:title></metadata><manifest><item id="a" href="chapter/p.xhtml" media-type="application/xhtml+xml"/><item id="b" href="style.css" media-type="text/css"/><item id="t" href="font.ttf" media-type="font/ttf"/></manifest><spine><itemref idref="a"/></spine></package>'),
    'library/chapter/p.xhtml':text('<html><head><link rel="stylesheet" href="../style.css"/></head><body><p class="custom">A sample letter</p><p>Plain text</p></body></html>'),
    'library/style.css':text('@font-face{font-family:"Specimen";src:url("./font.ttf")}p.custom{font-family:Specimen;font-style:normal}'),
    'library/font.ttf':glyph, ...extra
  })
}
