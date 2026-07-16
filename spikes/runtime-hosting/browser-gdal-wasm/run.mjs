import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'

const port = 4175
const vite = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: new URL('.', import.meta.url),
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
vite.stdout.on('data', chunk => { output += chunk })
vite.stderr.on('data', chunk => { output += chunk })
let browser
try {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`)
      if (response.ok) break
    } catch {}
    await delay(100)
  }
  browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()
  const browserErrors = []
  const failedRequests = []
  page.on('console', message => {
    if (message.type() === 'error') browserErrors.push(message.text())
  })
  page.on('requestfailed', request => failedRequests.push({ url: request.url(), error: request.failure()?.errorText }))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded', timeout: 10_000 })
  let completed = true
  try {
    await page.waitForFunction(() => document.title.endsWith('complete'), null, { timeout: 20_000 })
  } catch {
    completed = false
  }
  const report = {
    completed,
    result: await page.locator('#result').textContent(),
    browserErrors,
    failedRequests,
    elapsedMs: 20_000,
  }
  await writeFile(new URL('./last-result.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`)
  console.log(JSON.stringify(report))
  // The third-party Wasm worker can remain active after the bounded probe;
  // exiting here prevents an experiment from retaining a local preview server.
  process.exit(0)
} finally {
  await browser?.close()
  vite.kill('SIGTERM')
  await Promise.race([new Promise(resolve => vite.once('exit', resolve)), delay(5_000)])
  if (vite.exitCode === null) vite.kill('SIGKILL')
  if (vite.exitCode !== 0 && vite.exitCode !== null && !output.includes('Local:')) console.error(output)
}
