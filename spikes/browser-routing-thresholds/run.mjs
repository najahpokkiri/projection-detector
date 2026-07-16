#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { resolve } from 'node:path'
import { chromium, firefox, webkit } from '@playwright/test'

const root = resolve(new URL('.', import.meta.url).pathname, '../..')
const spikeDir = resolve(root, 'spikes/browser-routing-thresholds')
const outputPath = resolve(process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : `${spikeDir}/results/latest.json`)
const repeat = Number(process.argv.find((arg) => arg.startsWith('--repeat='))?.split('=')[1] ?? 3)
const requestedEngine = process.argv.find((arg) => arg.startsWith('--engine='))?.split('=')[1] ?? 'all'
const engines = { chromium, firefox, webkit }
const selectedEngines = requestedEngine === 'all' ? Object.keys(engines) : [requestedEngine]
if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10) throw new Error('--repeat must be an integer from 1 to 10')
if (selectedEngines.some((name) => !engines[name])) throw new Error(`unknown --engine; use chromium, firefox, webkit, or all`)

async function waitForVite(server, port) {
  const started = Date.now()
  let lastError = null
  while (Date.now() - started < 30_000) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/spikes/browser-routing-thresholds/index.html`)
      if (response.ok) return
      lastError = new Error(`HTTP ${response.status}`)
    } catch (error) {
      lastError = error
    }
    await delay(100)
  }
  throw new Error(`Vite did not become ready: ${lastError?.message ?? 'unknown error'}`)
}

function summarize(results) {
  const groups = new Map()
  for (const result of results) {
    const key = `${result.browserName}/${result.id}`
    const group = groups.get(key) ?? { browser: result.browserName, id: result.id, synthetic: result.synthetic, source: result.source, runs: [] }
    group.runs.push(result)
    groups.set(key, group)
  }
  const percentile = (values, fraction) => {
    const sorted = values.filter((value) => typeof value === 'number').sort((a, b) => a - b)
    return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))].toFixed(3)) : null
  }
  return [...groups.values()].map((group) => {
    const successful = group.runs.filter((run) => run.outcome === 'ok')
    const allFidelityPass = group.runs.every((run) => run.fidelity?.status === 'pass' || run.fidelity?.status === 'not-applicable')
    return {
      browser: group.browser,
      id: group.id,
      synthetic: group.synthetic,
      source: group.source,
      inputBytes: group.runs[0].inputBytes,
      featureCount: successful[0]?.featureCount ?? null,
      coordinateCount: successful[0]?.coordinateCount ?? null,
      repeatCount: group.runs.length,
      outcomes: [...new Set(group.runs.map((run) => run.outcome))],
      fidelity: allFidelityPass ? 'pass' : 'fail',
      elapsedMs: { median: percentile(group.runs.map((run) => run.elapsedMs), 0.5), p95: percentile(group.runs.map((run) => run.elapsedMs), 0.95) },
      workerComputeMs: { median: percentile(group.runs.map((run) => run.workerComputeMs), 0.5), p95: percentile(group.runs.map((run) => run.workerComputeMs), 0.95) },
      maxFrameIntervalMs: Math.max(...group.runs.map((run) => run.frame.maxFrameIntervalMs ?? 0)),
      maxFramesOver50ms: Math.max(...group.runs.map((run) => run.frame.framesOver50ms)),
      memoryBytes: group.runs.every((run) => run.memoryBytes === null) ? null : group.runs.map((run) => run.memoryBytes),
      rssBytes: null,
      crashes: group.runs.filter((run) => run.workerCrashed || run.outcome === 'worker-error').length,
      repeatable: new Set(group.runs.map((run) => `${run.outcome}/${run.fidelity?.status}`)).size === 1,
    }
  })
}

const port = 4174
const vite = spawn(process.execPath, [resolve(root, 'node_modules/vite/bin/vite.js'), '--config', 'spikes/browser-routing-thresholds/vite.config.mjs', '--host', '127.0.0.1', '--port', String(port)], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'pipe'],
})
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
      console.error(`[pg01] launching ${browserName}`)
      browser = await browserType.launch({ headless: true })
      console.error(`[pg01] ${browserName} launched`)
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      const pageErrors = []
      const consoleErrors = []
      page.on('pageerror', (error) => pageErrors.push(error.message))
      page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
      await page.goto(`http://127.0.0.1:${port}/spikes/browser-routing-thresholds/index.html`, { waitUntil: 'load' })
      console.error(`[pg01] ${browserName} page loaded`)
      const payload = await page.evaluate(async ({ repeat: count }) => window.runBenchmark({ repeat: count }), { repeat })
      console.error(`[pg01] ${browserName} benchmark complete`)
      for (const result of payload.results) allResults.push({ browserName, ...result })
      const failedResults = payload.results.filter((result) => result.workerCrashed || result.outcome === 'worker-error')
      engineRuns.push({
        browser: browserName,
        status: pageErrors.length || consoleErrors.length || failedResults.length ? 'failed' : 'completed',
        pageErrors,
        consoleErrors,
        failedResults: failedResults.length,
      })
      await page.close()
    } catch (error) {
      engineRuns.push({ browser: browserName, status: 'unavailable', error: String(error?.message ?? error).slice(0, 1000) })
    } finally {
      await browser?.close()
    }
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
  schemaVersion: 'projectionfinder-pg01-browser-routing/v1',
  generatedAt: new Date().toISOString(),
  command: `node spikes/browser-routing-thresholds/run.mjs --engine=${requestedEngine} --repeat=${repeat} --out ${outputPath}`,
  runtime: { node: process.version, platform: process.platform, arch: process.arch },
  methodology: {
    actualOperation: 'PF-005 GeoJSON and CSV accepted parser operations run inside a real module Web Worker; no product source is changed.',
    syntheticControls: 'Deterministic Point FeatureCollections are generated in the page at approximately 1 KiB, 64 KiB, 512 KiB, and 4 MiB; they are not accepted product files.',
    transfer: 'The UTF-8 input ArrayBuffer is transferred to the Worker and a compact JSON summary is transferred back. inputBytes and outputTransferBytes are measured byte-for-byte.',
    responsiveness: 'requestAnimationFrame intervals are sampled on the page while the Worker runs; no frame is synthesized when the operation completes before the first sample.',
    memory: 'performance.measureUserAgentSpecificMemory() is used only when exposed and successful; browser RSS is not exposed and remains null.',
    cancellation: 'A 1 ms hard Worker termination control is measured for the 4 MiB synthetic case. This is not cooperative parser cancellation.',
    repeat: 'Each case is run sequentially three times by default in each available engine; medians and p95 are descriptive observations.',
  },
  engines: engineRuns,
  summaries: summarize(allResults),
  results: allResults,
  limitations: [
    'PF-005 accepted files are small; larger size classes are deterministic synthetic controls, not representative production files.',
    'No Shapefile ZIP, GeoTIFF, GeoPackage, XLSX, archive extraction, transform, or export operation is claimed by this spike.',
    'Headless browser timing is machine- and scheduler-dependent; thresholds are conservative bounds, not performance guarantees.',
    'Memory may remain null even when the browser supports no standard RSS API; null is not zero.',
    'The existing product 100 MB temporary local safety limit is not replaced by this spike; PF-105 must gate by operation and measured envelope.',
  ],
}
await mkdir(resolve(outputPath, '..'), { recursive: true })
await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`)
console.log(JSON.stringify({ outputPath, engines: engineRuns, summaryCount: report.summaries.length, resultCount: report.results.length, viteStderr: viteStderr.trim() || null }, null, 2))
