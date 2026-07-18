#!/usr/bin/env node

import { readFile } from 'node:fs/promises'

const root = new URL('..', import.meta.url)
const readJson = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'))
const SHA256 = /^[a-f0-9]{64}$/

export function validateMatrix(matrix, capabilityMatrix, manifest, proofSources = null) {
  const errors = []
  const capabilities = new Map(capabilityMatrix.capabilities.map((capability) => [capability.id, capability]))
  const fixtures = new Map(manifest.fixtures.map((fixture) => [fixture.id, fixture]))
  if (matrix.schemaVersion !== 'projectionfinder-e2e-matrix/v1') errors.push('unsupported schemaVersion')
  const stateIds = new Set(matrix.stateObligations?.map((obligation) => obligation.id))
  for (const id of ['monotonic-success', 'replay-idempotency', 'cancel-late-success', 'failure-cleanup', 'input-byte-circuit', 'output-byte-circuit', 'runtime-circuit', 'concurrency-circuit', 'memory-disk-circuit', 'terminal-expiry']) {
    if (!stateIds.has(id)) errors.push(`missing state obligation ${id}`)
  }
  if (!Array.isArray(matrix.cells) || matrix.cells.length !== capabilities.size) errors.push('matrix does not have exactly one cell per capability')
  const seen = new Set()
  for (const cell of matrix.cells ?? []) {
    const capability = capabilities.get(cell.capabilityId)
    if (!capability) { errors.push(`unknown capability ${cell.capabilityId}`); continue }
    if (seen.has(cell.capabilityId)) errors.push(`duplicate capability ${cell.capabilityId}`)
    seen.add(cell.capabilityId)
    if (!['accepted', 'denied', 'gated'].includes(cell.disposition)) errors.push(`invalid disposition ${cell.capabilityId}`)
    const expectedDisposition = capability.status === 'accepted' ? 'accepted' : 'gated'
    if (cell.disposition !== expectedDisposition) errors.push(`disposition drift ${cell.capabilityId}`)
    if (cell.capabilityStatus !== capability.status) errors.push(`capability status drift ${cell.capabilityId}`)
    if (cell.fidelityTier !== capability.fidelity) errors.push(`fidelity drift ${cell.capabilityId}`)
    if (cell.disposition === 'accepted') {
      const fixture = fixtures.get(cell.fixtureId)
      if (!fixture) errors.push(`accepted cell missing fixture ${cell.capabilityId}`)
      else if (fixture.sha256 !== cell.inputSha256 || !SHA256.test(cell.inputSha256)) errors.push(`fixture hash drift ${cell.capabilityId}`)
      if (!Array.isArray(cell.semanticInvariants) || cell.semanticInvariants.length === 0) errors.push(`accepted cell missing invariants ${cell.capabilityId}`)
    } else if (cell.fixtureId !== null || cell.inputSha256 !== null || cell.assertNoArtifact !== true) {
      errors.push(`non-accepted cell must assert no artifact ${cell.capabilityId}`)
    }
    if (cell.assertNoArtifact !== true) errors.push(`cell must assert no server artifact ${cell.capabilityId}`)
  }
  for (const capabilityId of capabilities.keys()) if (!seen.has(capabilityId)) errors.push(`missing capability ${capabilityId}`)
  if (!Array.isArray(matrix.failureTable) || matrix.failureTable.length !== 5) errors.push('PF-303 requires exactly five deterministic injected failure cases')
  for (const [kind, rows] of [['state obligation', matrix.stateObligations ?? []], ['failure', matrix.failureTable ?? []]]) {
    for (const row of rows) {
      if (!Array.isArray(row.proofs) || row.proofs.length === 0) { errors.push(`${kind} proof missing ${row.id}`); continue }
      for (const proof of row.proofs) {
        if (typeof proof.file !== 'string' || !proof.file.endsWith('.test.mjs') || typeof proof.test !== 'string' || proof.test.length === 0) {
          errors.push(`${kind} proof invalid ${row.id}`)
          continue
        }
        if (proofSources && !proofSources.get(proof.file)?.includes(`test('${proof.test}'`)) errors.push(`${kind} proof test not found ${row.id}`)
      }
    }
  }
  return errors
}

export async function validateCurrentMatrix() {
  const [matrix, capabilityMatrix, manifest] = await Promise.all([
    readJson('fixtures/projectionfinder/e2e-matrix.v1.json'),
    readJson('contracts/projectionfinder/capability-matrix.v1.json'),
    readJson('fixtures/projectionfinder/manifest.v1.json'),
  ])
  const proofFiles = new Set([...matrix.stateObligations, ...matrix.failureTable].flatMap((row) => row.proofs.map((proof) => proof.file)))
  const proofSources = new Map(await Promise.all([...proofFiles].map(async (file) => [file, await readFile(new URL(`worker/conversion/test/${file}`, root), 'utf8')])))
  const errors = validateMatrix(matrix, capabilityMatrix, manifest, proofSources)
  if (errors.length) throw new Error(`PF-303 matrix invalid: ${errors.join('; ')}`)
  return { cells: matrix.cells.length, accepted: matrix.cells.filter((cell) => cell.disposition === 'accepted').length, gated: matrix.cells.filter((cell) => cell.disposition === 'gated').length, failures: matrix.failureTable.length, failureIds: matrix.failureTable.map((failure) => failure.id).sort() }
}

if (import.meta.url === new URL(process.argv[1], 'file:').href) {
  validateCurrentMatrix().then((summary) => console.log(JSON.stringify({ contract: 'pf303-matrix', status: 'pass', ...summary }))).catch((error) => { console.error(error.message); process.exitCode = 1 })
}
