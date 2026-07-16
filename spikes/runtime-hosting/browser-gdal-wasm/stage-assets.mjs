import { cp, mkdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = join(here, 'node_modules', 'gdal3.js', 'dist', 'package')
const destination = join(here, 'public', 'gdal')
await rm(destination, { recursive: true, force: true })
await mkdir(destination, { recursive: true })
for (const file of ['gdal3.js', 'gdal3WebAssembly.data', 'gdal3WebAssembly.wasm']) {
  await cp(join(source, file), join(destination, file))
}
