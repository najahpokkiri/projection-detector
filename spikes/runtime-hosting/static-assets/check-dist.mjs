import { readFile, readdir, stat } from 'node:fs/promises'
import { join, relative } from 'node:path'

const root = new URL('../../../dist/', import.meta.url)
const files = []
async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name)
    if (entry.isDirectory()) await walk(full)
    else files.push(full)
  }
}
const dist = root.pathname
await walk(dist)
const records = await Promise.all(files.map(async file => ({ file: relative(dist, file), bytes: (await stat(file)).size })))
const index = await readFile(join(dist, 'index.html'), 'utf8')
const headers = await readFile(join(dist, '_headers'), 'utf8')
const requiredSeo = [
  '<meta name="description"',
  '<link rel="canonical"',
  '<meta name="robots" content="index, follow"',
  'application/ld+json',
]
const requiredHeaders = ['Content-Security-Policy:', 'X-Content-Type-Options:', 'Cache-Control:']
console.log(JSON.stringify({
  dist,
  files: records.length,
  totalBytes: records.reduce((sum, record) => sum + record.bytes, 0),
  largestFiles: records.sort((a, b) => b.bytes - a.bytes).slice(0, 10),
  seo: Object.fromEntries(requiredSeo.map(value => [value, index.includes(value)])),
  headers: Object.fromEntries(requiredHeaders.map(value => [value, headers.includes(value)])),
  spaConfig: 'assets.not_found_handling=single-page-application',
  rollback: 'No production route or DNS is changed; Vercel remains the bounded rollback target until preview parity is accepted.',
}, null, 2))
