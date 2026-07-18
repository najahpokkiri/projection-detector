#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, firefox, webkit } from '@playwright/test'

const root = resolve(new URL('.', import.meta.url).pathname, '../..')
const spikeDir = resolve(root, 'spikes/pf500-browser-worker')
const outputPath = resolve(process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : `${spikeDir}/results/latest.json`)
const repeat = Number(process.argv.find((arg) => arg.startsWith('--repeat='))?.split('=')[1] ?? 3)
const requestedEngine = process.argv.find((arg) => arg.startsWith('--engine='))?.split('=')[1] ?? 'all'
const engines = { chromium, firefox, webkit }
const selectedEngines = requestedEngine === 'all' ? Object.keys(engines) : [requestedEngine]
if (!Number.isInteger(repeat) || repeat < 1 || repeat > 5) throw new Error('--repeat must be an integer from 1 to 5')
if (selectedEngines.some((name) => !engines[name])) throw new Error('unknown --engine; use chromium, firefox, webkit, or all')

async function waitForVite(server, port) {
  const started = Date.now()
  let lastError = null
  while (Date.now() - started < 30_000) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/spikes/pf500-browser-worker/index.html`)
      if (response.ok) return
      lastError = new Error(`HTTP ${response.status}`)
    } catch (error) { lastError = error }
    await delay(100)
  }
  throw new Error(`Vite did not become ready: ${lastError?.message ?? 'unknown error'}`)
}

function percentile(values, fraction) {
  const sorted = values.filter((value) => typeof value === 'number').sort((a, b) => a - b)
  return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))].toFixed(3)) : null
}

function summarize(results) {
  const groups = new Map()
  for (const result of results) {
    const key = `${result.browser}/${result.id}`
    const group = groups.get(key) ?? { browser: result.browser, id: result.id, operation: result.operation, runs: [] }
    group.runs.push(result)
    groups.set(key, group)
  }
  return [...groups.values()].map((group) => ({
    browser: group.browser,
    id: group.id,
    operation: group.operation,
    runCount: group.runs.length,
    outcomes: [...new Set(group.runs.map((run) => run.outcome))],
    inputTransferBytes: { median: percentile(group.runs.map((run) => run.inputTransferBytes), 0.5), max: Math.max(...group.runs.map((run) => run.inputTransferBytes)) },
    outputTransferBytes: { median: percentile(group.runs.map((run) => run.outputTransferBytes), 0.5), max: Math.max(...group.runs.map((run) => run.outputTransferBytes)) },
    elapsedMs: { median: percentile(group.runs.map((run) => run.elapsedMs), 0.5), p95: percentile(group.runs.map((run) => run.elapsedMs), 0.95) },
    maxFrameIntervalMs: Math.max(...group.runs.map((run) => run.frame?.maxFrameIntervalMs ?? 0)),
    framesOver50ms: Math.max(...group.runs.map((run) => run.frame?.framesOver50ms ?? 0)),
    hardCancellationMs: { median: percentile(group.runs.map((run) => run.elapsedToTerminationMs), 0.5), p95: percentile(group.runs.map((run) => run.elapsedToTerminationMs), 0.95) },
    memoryBytes: group.runs.every((run) => run.memoryBytes === null) ? null : group.runs.map((run) => run.memoryBytes),
    rssBytes: null,
  }))
}

// Keep clear of the product preview and other concurrently running spikes.
const port = 48155
const vite = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), '--config', 'spikes/pf500-browser-worker/vite.config.mjs', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
let viteStderr = ''
vite.stderr.on('data', (chunk) => { viteStderr += String(chunk).slice(-2000) })
const allResults = []
const engineRuns = []
try {
  await waitForVite(vite, port)
  for (const browserName of selectedEngines) {
    const browserType = engines[browserName]
    let browser
    try {
      browser = await browserType.launch({ headless: true })
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      const pageErrors = []
      const consoleErrors = []
      page.on('pageerror', (error) => pageErrors.push(error.message))
      page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
      await page.goto(`http://127.0.0.1:${port}/spikes/pf500-browser-worker/index.html`, { waitUntil: 'load' })
      await page.waitForFunction(() => typeof window.runBenchmark === 'function')
      // Vite may finish its first module-graph optimization immediately after
      // load; settle that development-server behavior before timing the Worker.
      await page.waitForTimeout(500)
      const payload = await page.evaluate(async ({ repeat: count }) => window.runBenchmark({ repeat: count }), { repeat })
      for (const result of payload.results) {
        // The raw response buffer is deliberately inspected in the browser to
        // derive transfer counts, then omitted from the JSON evidence artifact.
        const { output: _output, ...record } = result
        allResults.push({ browser: browserName, ...record })
      }
      const failures = payload.results.filter((result) => result.outcome !== 'ok' && result.outcome !== 'cancelled')
      engineRuns.push({ browser: browserName, status: pageErrors.length || consoleErrors.length || failures.length ? 'failed' : 'completed', pageErrors, consoleErrors, failures: failures.length })
      await page.close()
    } catch (error) {
      engineRuns.push({ browser: browserName, status: 'failed', error: String(error?.stack ?? error).slice(0, 2000) })
    } finally { await browser?.close() }
  }
} finally {
  vite.kill('SIGTERM')
  await Promise.race([once(vite, 'exit'), delay(1000)])
  if (vite.exitCode === null && vite.signalCode === null) {
    vite.kill('SIGKILL')
    await Promise.race([once(vite, 'exit'), delay(100)])
  }
}

const report = {
  schemaVersion: 'projectionfinder-pf500-browser-worker/v1',
  generatedAt: new Date().toISOString(),
  command: `node spikes/pf500-browser-worker/run.mjs --engine=${requestedEngine} --repeat=${repeat} --out ${outputPath}`,
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  methodology: {
    actualOperation: 'The real src/workers/conversion.worker.ts module Worker executes every implemented paired conversion direction using PF-005 source or a direct conversion derivative.',
    transfer: 'Each request input ArrayBuffer and successful response data ArrayBuffer are posted with transfer lists. Reported byte counts are the buffers at those boundaries.',
    responsiveness: 'requestAnimationFrame intervals are measured on the page while each dedicated Worker runs. Frame samples can be empty for an operation completing before the first frame.',
    cancellation: 'A deterministic 3,000-point input is sent to a dedicated Worker and that Worker is hard-terminated after 1 ms. This is a cancellation control, not a cooperative parser cancellation claim.',
    limits: 'Feature and coordinate ceilings are exercised exactly at 3,000. The 1 MiB input, 2 MiB output, and 128-property values are enforced safety guards; byte ceilings are above the largest observed valid case and are not near-ceiling measurement claims.',
    memory: 'performance.measureUserAgentSpecificMemory() is recorded only when exposed. Browser RSS has no standard page API and remains null; null is not a pass condition.',
  },
  engines: engineRuns,
  summaries: summarize(allResults),
  results: allResults,
  recommendations: {
    'geojson-to-shapefile': { inputGuardBytes: 1048576, outputGuardBytes: 2097152, featuresMeasured: 3000, coordinatesMeasured: 3000, propertiesGuard: 128, status: 'F1 conversion evidence only; byte values are guard ceilings, no F2 reprojection claim' },
    'shapefile-to-geojson': { inputGuardBytes: 1048576, outputGuardBytes: 2097152, featuresMeasured: 3000, coordinatesMeasured: 3000, propertiesGuard: 128, status: 'F1 conversion evidence only; byte values are guard ceilings, no F2 reprojection claim' },
    'csv-to-geojson': { inputGuardBytes: 1048576, outputGuardBytes: 2097152, featuresMeasured: 3000, coordinatesMeasured: 3000, propertiesGuard: 128, status: 'F1 conversion evidence only; byte values are guard ceilings, no F2 reprojection claim' },
    'geojson-to-csv': { inputGuardBytes: 1048576, outputGuardBytes: 2097152, featuresMeasured: 3000, coordinatesMeasured: 3000, propertiesGuard: 128, status: 'F1 conversion evidence only; byte values are guard ceilings, no F2 reprojection claim' },
  },
  limitations: [
    'CSV output and Shapefile-to-GeoJSON are restricted to explicit EPSG:4326 sources; projected inputs fail closed because the display parser normalizes decoded Shapefile geometry.',
    'No direction is exposed or accepted for F2 reprojection by this proof.',
    'Headless timing is machine-dependent. Thresholds are safety ceilings derived from the guarded measured envelope, not latency guarantees.',
    'Memory/RSS values may remain null and are not used as a passing assertion.',
  ],
}
await mkdir(resolve(outputPath, '..'), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`)
const failed = engineRuns.filter((run) => run.status !== 'completed')
console.log(JSON.stringify({ outputPath, engines: engineRuns, summaryCount: report.summaries.length, resultCount: report.results.length, viteStderr: viteStderr.trim() || null }, null, 2))
if (failed.length) process.exitCode = 1
