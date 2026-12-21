import { existsSync, realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { mkdirSync, copyFileSync } from 'node:fs'
function copy(from: string, to: string) {
  if (
    existsSync(to) &&
    statSync(from).size === statSync(to).size &&
    statSync(from).mtimeMs <= statSync(to).mtimeMs
  )
    return
  copyFileSync(from, to)
}
const runtime = 'public/runtime'
mkdirSync(runtime, { recursive: true })
const resolveCore = createRequire(realpathSync('node_modules/tesseract.js/package.json'))
const core = dirname(resolveCore.resolve('tesseract.js-core'))
for (const variant of ['', '-simd', '-relaxedsimd']) {
  const name = `tesseract-core${variant}-lstm.wasm.js`
  copy(join(core, name), join(runtime, name))
}
for (const lang of ['rus', 'eng'])
  copy(
    `node_modules/@tesseract.js-data/${lang}/4.0.0_best_int/${lang}.traineddata.gz`,
    join(runtime, lang + '.traineddata.gz'),
  )
copy('node_modules/tesseract.js/dist/worker.min.js', join(runtime, 'worker.min.js'))
copy(
  'node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt',
  join(runtime, 'worker.min.js.LICENSE.txt'),
)
for (const ext of ['mjs', 'wasm']) {
  const name = 'ort-wasm-simd-threaded.' + ext
  copy('node_modules/onnxruntime-web/dist/' + name, join(runtime, name))
}
export default defineConfig({
  plugins: [
    {
      // Dev and fresh checkouts always have the fictional menu. A private build can bundle a verified snapshot.
      name: 'regional-menu',
      apply: 'build',
      enforce: 'pre',
      resolveId(source) {
        if (source !== '../data/demo-menu.json') return
        const local = resolve('data/menu.json')
        if (existsSync(local)) return local
      },
    },
    {
      name: 'telegram-sdk',
      apply: 'build',
      transformIndexHtml() {
        return [
          {
            tag: 'script',
            attrs: { src: 'https://telegram.org/js/telegram-web-app.js?65' },
            injectTo: 'head-prepend' as const,
          },
        ]
      },
    },
  ],
})
