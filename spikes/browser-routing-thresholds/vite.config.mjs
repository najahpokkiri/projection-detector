import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..')

// Keep this parser benchmark independent of product hosting headers. The
// product Vite config's isolation policy makes WebKit reject this module-Worker
// import graph, which would measure hosting policy rather than parser behavior.
export default defineConfig({
  root,
  resolve: { alias: { '@': resolve(root, 'src') } },
})
