/** Offline assets are always rebuilt from the pinned npm dependencies. */
import { mkdirSync, cpSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { transformWithEsbuild } from 'vite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const output = resolve(root, 'public/ur-pdf')
function copy(src, dest) {
  const target = resolve(output, dest)
  mkdirSync(dirname(target), {recursive:true})
  cpSync(resolve(root,'node_modules',src),target,{
    recursive:true,
    // The reader never executes PDF document scripts.
    filter: path => !path.endsWith('quickjs-eval.js') && !path.endsWith('quickjs-eval.wasm'),
  })
}
for (const dir of ['standard_fonts','cmaps','wasm','iccs','LICENSE']) copy('pdfjs-dist/'+dir,dir)
// These assets live under public/ and bypass Vite's build.target. A legacy
// package name alone does not guarantee legacy syntax or APIs. Use Vite's
// existing compiler, keeping exports, license, version and local module URLs.
const target = ['es2022', 'chrome86', 'safari16.4', 'firefox115']
async function prelude(name) {
  const path = resolve(root, 'src/compat', name + '.ts')
  return (await transformWithEsbuild(readFileSync(path,'utf8'), path, {
    target, format:'iife', minify:true, sourcemap:false,
  })).code
}
const runtime = await prelude('runtime')
const buffer = await prelude('pdf-buffer')
for (const worker of ['worker','renderer']) {
  const path = resolve(root,'node_modules/pdfjs-dist/legacy/build/pdf.'+worker+'.min.mjs')
  const source = readFileSync(path,'utf8')
  const notice = source.match(/^\/\*\*[\s\S]*?@licend[\s\S]*?\*\/\s*\/\*\*[\s\S]*?\*\//)?.[0]
  if (!notice) throw new Error('Missing PDF.js worker license/version notice')
  const {code} = await transformWithEsbuild(source, path, {
    target, format:'esm', minify:true, sourcemap:false,
    banner: notice+'\n/* Universal Reader: syntax lowered; WebView compatibility prelude added. */\n'
      + runtime + (worker === 'worker' ? buffer : ''),
  })
  writeFileSync(resolve(output,worker+'.js'),code)
}
copy('tesseract.js/dist/worker.min.js','ocr/worker.min.js')
copy('tesseract.js/dist/worker.min.js.LICENSE.txt','ocr/worker.min.js.LICENSE.txt')
copy('tesseract.js/LICENSE.md','ocr/LICENSE.md')
copy('tesseract.js-core/LICENSE','ocr/LICENSE_CORE')
copy('tesseract.js-core/tesseract-core-lstm.wasm.js','ocr/tesseract-core-lstm.wasm.js')
// AAPT silently removes .gz during APK packaging. Write uncompressed data
// up front so both Android and the browser fetch identical local bytes.
const source=resolve(root,'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')
writeFileSync(resolve(output,'ocr/eng.traineddata'),gunzipSync(readFileSync(source)))
rmSync(resolve(output,'ocr/eng.traineddata.gz'),{force:true})
copy('@tesseract.js-data/eng/package.json','ocr/eng.package.json')
