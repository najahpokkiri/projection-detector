#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyCorpus } from './fixture-verify.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const corpusDir = resolve(root, 'fixtures/projectionfinder')
const factsOnly = process.argv.includes('--facts-only')
const outputIndex = process.argv.indexOf('--out')
const outputPath = outputIndex >= 0 ? resolve(root, process.argv[outputIndex + 1] ?? '') : null
if (outputIndex >= 0 && !process.argv[outputIndex + 1]) throw new Error('--out requires a path')

const corpus = await verifyCorpus()
const manifest = JSON.parse(await readFile(resolve(corpusDir, 'manifest.v1.json'), 'utf8'))
const pathById = new Map(manifest.fixtures.map((fixture) => [fixture.id, fixture.path]))
const measurements = []
for (const fixture of corpus.fixtures) {
  const start = process.hrtime.bigint()
  const bytes = await readFile(resolve(corpusDir, pathById.get(fixture.id)))
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6
  if (!factsOnly)
    measurements.push({
      id: fixture.id,
      bytesRead: bytes.length,
      latencyMs: Number(elapsedMs.toFixed(3)),
    })
}
const report = {
  schemaVersion: 'projectionfinder-fixture-benchmark/v1',
  deterministicFacts: corpus,
  measurementPolicy:
    'latency and RSS are observational only; they are never assertions or clean-machine comparison keys',
  measurements: factsOnly
    ? undefined
    : {
        entries: measurements,
        peakRss: process.resourceUsage
          ? {
              value: process.resourceUsage().maxRSS,
              unit: process.platform === 'darwin' ? 'bytes' : 'KiB',
            }
          : { value: null, unit: 'unavailable' },
      },
}
if (outputPath) await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`)
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
