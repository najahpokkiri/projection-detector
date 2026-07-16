#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const corpusDir = resolve(root, 'fixtures/projectionfinder')
const manifestPath = resolve(corpusDir, 'manifest.v1.json')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

function generate() {
  const result = spawnSync(process.execPath, [resolve(root, 'scripts/fixture-generate.mjs')], {
    cwd: root,
    encoding: 'utf8',
  })
  assert(result.status === 0, `fixture generator failed: ${result.stderr || result.stdout}`)
}

async function archiveAssertions(byId) {
  const bytesFor = async (id) => readFile(resolve(corpusDir, byId.get(id).path))
  assert(
    (await bytesFor('archive-traversal')).includes(Buffer.from('../escape.txt')),
    'traversal probe lost unsafe member'
  )
  assert(
    (await bytesFor('archive-absolute')).includes(Buffer.from('/tmp/escape.txt')),
    'absolute-path probe lost unsafe member'
  )
  assert(
    ((await bytesFor('archive-encrypted')).readUInt16LE(6) & 1) === 1,
    'encrypted probe flag missing'
  )
  assert(
    (await bytesFor('archive-nested')).includes(Buffer.from('nested/inner.zip')),
    'nested archive marker missing'
  )
  assert(
    (await bytesFor('archive-expansion-ratio')).readUInt32LE(22) === 1048576,
    'expansion-ratio declaration changed'
  )
  assert((await bytesFor('archive-truncated')).length === 24, 'truncated archive length changed')
  const symlink = await bytesFor('archive-symlink')
  assert(
    symlink.includes(Buffer.from('dataset/link')) && symlink.includes(Buffer.from([0xff, 0xa1])),
    'symlink metadata marker missing'
  )
}

export async function verifyCorpus({ regenerate = true } = {}) {
  if (regenerate) generate()
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  assert(
    manifest.schemaVersion === 'projectionfinder-fixture-manifest/v1',
    'unexpected manifest schema'
  )
  assert(
    manifest.defaultProvenance?.license === 'CC0-1.0',
    'default fixture license must be CC0-1.0'
  )
  assert(
    Array.isArray(manifest.fixtures) && manifest.fixtures.length >= 20,
    'corpus unexpectedly incomplete'
  )
  const ids = new Set()
  const paths = new Set()
  const byId = new Map()
  const checked = []
  for (const fixture of manifest.fixtures) {
    assert(!ids.has(fixture.id), `duplicate fixture id: ${fixture.id}`)
    assert(!paths.has(fixture.path), `duplicate fixture path: ${fixture.path}`)
    assert(/^[a-f0-9]{64}$/.test(fixture.sha256), `invalid checksum: ${fixture.id}`)
    assert(
      Array.isArray(fixture.invariants) && fixture.invariants.length > 0,
      `missing invariants: ${fixture.id}`
    )
    assert(/^F[0-3]$/.test(fixture.fidelityTier), `invalid fidelity tier: ${fixture.id}`)
    assert(
      typeof fixture.expectedOutcome === 'string' && fixture.expectedOutcome.length > 0,
      `missing outcome: ${fixture.id}`
    )
    const bytes = await readFile(resolve(corpusDir, fixture.path))
    assert(sha256(bytes) === fixture.sha256, `checksum mismatch: ${fixture.id}`)
    ids.add(fixture.id)
    paths.add(fixture.path)
    byId.set(fixture.id, fixture)
    checked.push({
      id: fixture.id,
      bytes: bytes.length,
      sha256: fixture.sha256,
      expectedOutcome: fixture.expectedOutcome,
      fidelityTier: fixture.fidelityTier,
    })
  }
  for (const id of [
    'vector-wgs84-mixed',
    'vector-utm33n',
    'vector-axis-order',
    'vector-antimeridian-polar',
    'vector-invalid-bow-tie',
    'vector-unknown-crs',
    'missing-grid-request',
  ]) {
    JSON.parse(await readFile(resolve(corpusDir, byId.get(id).path), 'utf8'))
  }
  let nonFiniteRejected = false
  try {
    JSON.parse(await readFile(resolve(corpusDir, byId.get('vector-nonfinite').path), 'utf8'))
  } catch {
    nonFiniteRejected = true
  }
  assert(nonFiniteRejected, 'non-finite GeoJSON must remain invalid JSON')
  await archiveAssertions(byId)
  const tierCounts = Object.fromEntries(
    ['F0', 'F1', 'F2', 'F3'].map((tier) => [
      tier,
      checked.filter((entry) => entry.fidelityTier === tier).length,
    ])
  )
  return {
    schemaVersion: manifest.schemaVersion,
    fixtureCount: checked.length,
    tierCounts,
    fixtures: checked.sort((a, b) => a.id.localeCompare(b.id)),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  verifyCorpus()
    .then((report) => process.stdout.write(`${JSON.stringify(report, null, 2)}\n`))
    .catch((error) => {
      process.stderr.write(`${error.stack}\n`)
      process.exitCode = 1
    })
}
