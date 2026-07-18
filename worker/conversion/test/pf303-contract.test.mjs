import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../../', import.meta.url)
const matrixUrl = new URL('../../../fixtures/projectionfinder/e2e-matrix.v1.json', import.meta.url)
const capabilityUrl = new URL('../../../contracts/projectionfinder/capability-matrix.v1.json', import.meta.url)
const manifestUrl = new URL('../../../fixtures/projectionfinder/manifest.v1.json', import.meta.url)
const { validateMatrix, validateCurrentMatrix } = await import(new URL('../../../scripts/pf303-contract-validator.mjs', import.meta.url))
const { dryPlan, executeStaging, failureTablePass, runLifecycle, settleLifecycleBatch, stagingTarget } = await import(new URL('../../../scripts/pf303-staging-suite.mjs', import.meta.url))
const { validateReport } = await import(new URL('../../../scripts/pf303-report-validator.mjs', import.meta.url))

const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'))

test('PF-303 matrix covers every current capability and binds accepted fixtures', async () => {
  assert.deepEqual(await validateCurrentMatrix(), { cells: 13, accepted: 2, gated: 11, failures: 5, failureIds: ['container-timeout', 'duplicate-submit', 'late-success-after-cancel', 'resource-denial', 'tampered-output'] })
  const [matrix, capabilities, manifest] = await Promise.all([readJson(matrixUrl), readJson(capabilityUrl), readJson(manifestUrl)])
  const changed = structuredClone(matrix)
  changed.cells.find((cell) => cell.capabilityId === 'geojson.inspect.local').inputSha256 = '0'.repeat(64)
  assert.match(validateMatrix(changed, capabilities, manifest).join('\n'), /fixture hash drift geojson.inspect.local/)
})

test('PF-303 staging runner is dry by default and validates its report', async () => {
  const report = dryPlan()
  assert.equal(await validateReport(report), true)
  assert.deepEqual(report.loadPlan, { concurrentJobs: 8, requiredCompletions: 8, p95WorkflowStartToEndMs: 2_000, authority: 'ADR-007' })
  assert.deepEqual(report.classification, { retries: 0, flakes: 0, deterministicFailures: 0 })
  assert.equal(report.results.find((entry) => entry.id === 'cold-warm-observations').status, 'observed-only')
  assert.equal(report.results.find((entry) => entry.id === 'cost').status, 'observed-only')
})

test('PF-303 execution rejects production and requires its acknowledgement before any request', () => {
  assert.throws(() => stagingTarget('https://api.projectionfinder.com', 'https://api.projectionfinder.com'), /refuses production/)
  assert.throws(() => stagingTarget('https://candidate.workers.dev', 'https://candidate.workers.dev'), /refuses production/)
  assert.throws(() => stagingTarget('https://contest.projectionfinder.com', 'https://contest.projectionfinder.com'), /refuses production/)
  assert.throws(() => stagingTarget('https://test.attacker.example', 'https://test.attacker.example'), /refuses production/)
  assert.throws(() => stagingTarget('https://api.staging.projectionfinder.com', 'https://other.staging.projectionfinder.com'), /exactly match/)
  assert.equal(stagingTarget('https://api.staging.projectionfinder.com', 'https://api.staging.projectionfinder.com'), 'https://api.staging.projectionfinder.com')
  const run = spawnSync(process.execPath, ['scripts/pf303-staging-suite.mjs', '--execute'], { cwd: root, encoding: 'utf8' })
  assert.notEqual(run.status, 0)
  assert.match(run.stderr, /PF303_STAGING_ACK/)
})

test('PF-303 execution without the PF-304 cleanup adapter is incomplete and schema-valid', async () => {
  const origin = 'https://api.staging.projectionfinder.com'
  const report = await executeStaging(origin, undefined, { approvedOrigin: origin })
  assert.equal(report.status, 'incomplete')
  assert.equal(report.cleanup.invoked, false)
  assert.equal(await validateReport(report), true)
  const falsePass = { ...report, status: 'passed' }
  await assert.rejects(validateReport(falsePass), /report invalid/)
})

test('PF-303 publishes a schema-valid redacted report when the first lifecycle fails', async () => {
  const origin = 'https://api.staging.projectionfinder.com'
  const adapter = {
    async cleanup() {},
    async readback() { return { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 } },
    async verifyFailureTable() { return [] },
    async measureCost() { return { D1Rows: 0, R2ObjectHours: 0, monthlyUsdForecast: 0 } },
  }
  const report = await executeStaging(origin, undefined, { approvedOrigin: origin, fetchFn: async () => new Response(null, { status: 503 }), cleanupAdapter: adapter })
  assert.equal(report.status, 'failed')
  assert.equal(report.evidence[0]?.kind, 'lifecycle-failure')
  assert.equal(await validateReport(report), true)
})

test('PF-303 rejects forged passed reports and adapter evidence without exact zero-residue failure rows', async () => {
  const ids = ['container-timeout', 'duplicate-submit', 'late-success-after-cancel', 'resource-denial', 'tampered-output']
  const row = (id) => ({ id, passed: true, readback: { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 } })
  assert.equal(failureTablePass(ids.map(row), ids), true)
  assert.equal(failureTablePass(ids.map(row).with(0, row('forged')), ids), false)
  assert.equal(failureTablePass(ids.map(row).with(0, { ...row(ids[0]), readback: { orphanObjects: 1, duplicateArtifacts: 0, unresolvedJobs: 0 } }), ids), false)
  const forged = { ...dryPlan(), mode: 'staging-execute', status: 'passed', target: 'https://staging-origin.redacted', cleanup: { invoked: true, readback: { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 } }, evidence: [{}] }
  await assert.rejects(validateReport(forged), /non-passing results|lacks passed result/)
  const metric = { orphanObjects: 0, duplicateArtifacts: 0, unresolvedJobs: 0 }
  const evidenceForge = {
    ...dryPlan(), mode: 'staging-execute', status: 'passed', target: 'https://staging-origin.redacted', cleanup: { invoked: true, readback: metric },
    results: [
      { id: 'contract-and-fixture-matrix', status: 'passed', detail: 'x', metrics: {} },
      { id: 'api-r2-d1-workflow-container', status: 'passed', detail: 'x', metrics: { runs: 10 } },
      { id: 'injected-failures', status: 'passed', detail: 'x', metrics: { cases: 5 } },
      { id: 'cold-warm-observations', status: 'observed-only', detail: 'x', metrics: { coldMs: 1, warmMs: 1 } },
      { id: 'load-backpressure', status: 'passed', detail: 'x', metrics: { completed: 8, p95WorkflowStartToEndMs: 1 } },
      { id: 'cost', status: 'observed-only', detail: 'x', metrics: { jobs: 10, inputBytes: 1, outputBytes: 1, containerRuntimeMs: 1, workflowDurationMs: 1, D1Rows: 1, R2ObjectHours: 1, monthlyUsdForecast: 1 } },
      { id: 'cleanup-readback', status: 'passed', detail: 'x', metrics: metric },
    ],
    evidence: Array.from({ length: 5 }, () => ({ kind: 'failure', id: 'forged', passed: true, readback: metric })),
  }
  await assert.rejects(validateReport(evidenceForge), /five exact zero-residue failure proofs/)
})

test('PF-303 registers a private cleanup identity immediately after create even when upload fails', async () => {
  const seen = []
  const fetchFn = async (url) => {
    if (String(url) === 'https://api.staging.projectionfinder.com/v1/conversions') return new Response(JSON.stringify({ job: { id: '11111111-1111-4111-8111-111111111111', artifacts: ['22222222-2222-4222-8222-222222222222'] }, ownerCapability: 'a'.repeat(64), upload: { url: 'https://upload.staging.projectionfinder.com/put', headers: {} } }), { status: 201, headers: { 'content-type': 'application/json' } })
    return new Response(null, { status: 500 })
  }
  await assert.rejects(runLifecycle('https://api.staging.projectionfinder.com', { requestTimeoutMs: 1_000, pollTimeoutMs: 1_000 }, { fetchFn, onCreated: async (identity) => { seen.push(identity) } }), /signed upload failed/)
  assert.deepEqual(seen, [{ jobId: '11111111-1111-4111-8111-111111111111', ownerCapability: 'a'.repeat(64), inputArtifactId: '22222222-2222-4222-8222-222222222222' }])
})

test('PF-303 awaits every concurrent lifecycle before surfacing a load failure', async () => {
  const completed = []
  const first = Promise.reject(new Error('load create failed'))
  const second = new Promise((resolve) => setTimeout(() => { completed.push('late sibling'); resolve('ok') }, 10))
  await assert.rejects(settleLifecycleBatch([first, second]), /load create failed/)
  assert.deepEqual(completed, ['late sibling'])
})
