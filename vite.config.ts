import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'

const { version } = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'))

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { target: 'chrome140' },
  // The installer carries no node_modules.
  ssr: { noExternal: true, external: ['electron'] },
})
