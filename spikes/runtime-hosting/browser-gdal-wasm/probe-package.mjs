import { readdir, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const packageDirectory = join(here, 'node_modules', 'gdal3.js', 'dist', 'package')
const entries = await readdir(packageDirectory)
const files = []
for (const entry of entries) {
  const info = await stat(join(packageDirectory, entry))
  if (info.isFile()) files.push({ file: entry, bytes: info.size })
}
console.log(JSON.stringify({ packageDirectory, files: files.sort((a, b) => b.bytes - a.bytes) }, null, 2))
