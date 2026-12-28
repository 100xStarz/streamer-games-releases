import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'))

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  // The page may only fetch files, and the smallest colour pictures would become data addresses.
  build: { target: 'chrome140', assetsInlineLimit: (file) => (file.includes('/colors/') ? false : undefined) },
  // The installer carries no node_modules.
  ssr: { noExternal: true, external: ['electron'] },
})
