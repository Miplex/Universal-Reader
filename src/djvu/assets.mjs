/** Copy only local resources. Native Android packaging strips .gz; keep the
 * traineddata bytes identical across web, Android and desktop here instead. */
import {copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gunzipSync} from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const modules = resolve(root, 'node_modules')
const output = resolve(root, 'public/ur-pdf')
mkdirSync(resolve(output, 'djvu'), {recursive:true})
mkdirSync(resolve(output, 'ocr'), {recursive:true})
// Vite emits both hashed WASM variants and resolves them relative to the
// worker. Clear stale copies from early development builds only.
for (const variant of ['scalar','simd128']) {
  rmSync(resolve(output, 'djvu', variant + '.wasm'),{force:true})
}
for (const file of ['LICENSE', 'THIRD_PARTY_NOTICES']) {
  copyFileSync(resolve(modules, 'djvu-rs', file), resolve(output, 'djvu', file))
}
// eng and the shared worker/core are already provided by pdf/assets.mjs.
for (const language of ['rus', 'tur', 'ara']) {
  const data = resolve(modules, '@tesseract.js-data', language)
  const compressed = readFileSync(resolve(data, '4.0.0_best_int', language + '.traineddata.gz'))
  writeFileSync(resolve(output, 'ocr', language + '.traineddata'), gunzipSync(compressed))
  copyFileSync(resolve(data, 'package.json'), resolve(output, 'ocr', language + '.package.json'))
}
