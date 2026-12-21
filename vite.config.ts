import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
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
