import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..')

// This deliberately serves the real source Worker without product-hosting
// headers, so the three-engine measurement observes Worker behavior rather
// than an unrelated COEP/CORP deployment policy.
export default defineConfig({
  root,
  resolve: { alias: { '@': resolve(root, 'src') } },
})
