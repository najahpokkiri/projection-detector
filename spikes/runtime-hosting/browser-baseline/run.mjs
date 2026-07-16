import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const directory = dirname(fileURLToPath(import.meta.url))
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }
const server = createServer(async (request, response) => {
  const requestedPath = new URL(request.url, 'http://localhost').pathname
  const pathname = requestedPath === '/' ? '/index.html' : requestedPath
  try {
    const body = await readFile(join(directory, pathname.replace(/^\/+/, '')))
    response.writeHead(200, { 'content-type': types[extname(pathname)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    response.end(body)
  } catch {
    response.writeHead(404).end('not found')
  }
})

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
const { port } = server.address()
let browser
try {
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const browserErrors = []
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(`console: ${message.text()}`)
  })
  page.on('pageerror', error => browserErrors.push(`pageerror: ${error.message}`))
  await page.goto(`http://127.0.0.1:${port}/?count=100000`, { waitUntil: 'load' })
  try {
    await page.waitForFunction(() => document.title.endsWith('complete'), null, { timeout: 30_000 })
  } catch (error) {
    throw new Error(`${error.message}; result=${await page.locator('#result').textContent()}; ${browserErrors.join(' | ') || 'no browser error emitted'}`)
  }
  console.log(await page.locator('#result').textContent())
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
