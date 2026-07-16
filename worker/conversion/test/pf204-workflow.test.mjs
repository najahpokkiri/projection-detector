import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/repository/job-repository.ts', import.meta.url), 'utf8')
const domain = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const migration = `${await readFile(new URL('../migrations/0001_pf202_job_state_repository.sql', import.meta.url), 'utf8')}\n${await readFile(new URL('../migrations/0004_pf301_job_lifecycle.sql', import.meta.url), 'utf8')}`
const workflowSource = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8')
const domainUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(domain, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`
const repositoryUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source.replaceAll("'../domain/pf202'", `'${domainUrl}'`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`
const { ConversionJobRepository, RepositoryConflict } = await import(repositoryUrl)
const transpile = (value) => ts.transpileModule(value, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const protocolSource = await readFile(new URL('../src/execution/protocol.ts', import.meta.url), 'utf8')
const executionSource = await readFile(new URL('../src/execution/service.ts', import.meta.url), 'utf8')
const protocolUrl = `data:text/javascript;base64,${Buffer.from(transpile(protocolSource.replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const executionUrl = `data:text/javascript;base64,${Buffer.from(transpile(executionSource.replace("from './protocol'", `from '${protocolUrl}'`))).toString('base64')}`
const containersUrl = `data:text/javascript;base64,${Buffer.from('export class Container {}').toString('base64')}`
const workersUrl = `data:text/javascript;base64,${Buffer.from('export class WorkflowEntrypoint { constructor(env) { this.env = env } }').toString('base64')}`
const workflowModuleUrl = `data:text/javascript;base64,${Buffer.from(transpile(workflowSource
  .replace("from '@cloudflare/containers'", `from '${containersUrl}'`)
  .replace("from 'cloudflare:workers'", `from '${workersUrl}'`)
  .replace("from './execution/protocol'", `from '${protocolUrl}'`)
  .replace("from './execution/service'", `from '${executionUrl}'`)
  .replace("from './repository/job-repository'", `from '${repositoryUrl}'`)
  .replace("import { finalizeSucceededAttempt, rollbackFinalization } from './receipt/finalize'", "const finalizeSucceededAttempt = async () => { throw new Error('unexpected PF205 test call') }; const rollbackFinalization = async () => {}")
  .replace("import { verifyObjectBytes } from './receipt/service'", 'const verifyObjectBytes = async () => false')
  .replace(/export \{ inspectPrivateArtifact, inspectionCapabilities \} from '.\/inspection\/service'\n/, '')
  .replace(/export \{ PF204_LIMITS, PF204_PROTOCOL_VERSION, validateExecutionPlan \} from '.\/execution\/protocol'\n/, '')
  .replace(/export \{ canonicalJson, canonicalJsonWithSha256 \} from '.\/receipt\/canonical'\n/, '')
  .replace(/export \{ validateManifest, validateReceipt \} from '.\/receipt\/validation'\n/, '')
  .replace(/export \{ finalizeSucceededAttempt \} from '.\/receipt\/finalize'\n/, '')
  .replace(/export \{ executePrivateVectorPlan \} from '.\/execution\/service'\n/, ''))).toString('base64')}`
const { ProjectionFinderConversionWorkflow } = await import(workflowModuleUrl)
const hash = (character) => character.repeat(64)
const jobId = '11111111-1111-1111-1111-111111111111'; const capabilityHash = hash('b'); const at = '2026-07-16T00:00:00.000Z'

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null }
  async all() { return { results: this.db.sqlite.prepare(this.sql).all(...this.values) } }
  async run() { const result = this.db.sqlite.prepare(this.sql).run(...this.values); return { success: true, meta: { changes: Number(result.changes) } } }
}
class SQLiteD1 {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); this.sqlite.exec('PRAGMA foreign_keys = ON'); this.sqlite.exec(migration) }
  prepare(sql) { return new Statement(this, sql) }
  async batch(statements) { this.sqlite.exec('BEGIN IMMEDIATE'); try { const result = []; for (const statement of statements) result.push(await statement.run()); this.sqlite.exec('COMMIT'); return result } catch (error) { this.sqlite.exec('ROLLBACK'); throw error } }
}
const id = (character) => `${character.repeat(8)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(12)}`
const transition = (revision, from, to, character, actor = 'api', extra = {}) => ({ id: id(character), jobId, capabilityHash, expectedRevision: revision, attemptNo: 1, from, to, transitionKeyHash: hash(character), requestHash: hash(character), actor, occurredAt: `2026-07-16T00:${String(revision + 1).padStart(2, '0')}:00.000Z`, ...extra })

async function queued() {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db)
  await repository.createJob({ id: jobId, capabilityHash, idempotencyHash: hash('c'), requestHash: hash('d'), operationSummary: ['convert'], correlationId: id('2'), createdAt: at, expiresAt: '2026-07-19T00:00:00.000Z' })
  await repository.transition(transition(0, 'CREATED', 'UPLOADING', '3')); await repository.transition(transition(1, 'UPLOADING', 'READY', '4')); await repository.transition(transition(2, 'READY', 'INSPECTING', '5')); await repository.transition(transition(3, 'INSPECTING', 'NEEDS_CONFIRMATION', '6')); await repository.transition(transition(4, 'NEEDS_CONFIRMATION', 'QUEUED', '7'))
  db.sqlite.prepare('INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES (?, ?, 1, ?, ?, ?, 1, ?, ?, ?, ?, ?)').run(id('8'), jobId, 'input', `${jobId}/input/upload`, 'application/geo+json', hash('a'), 'GeoJSON', 'upload', '2026-07-19T00:00:00.000Z', at)
  db.sqlite.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'success_retention', '2026-07-19T00:01:00.000Z', ?)").run(id('0'), jobId, id('8'), at)
  return { db, repository }
}
async function leaseAndRun(repository) {
  const lease = await repository.acquireExecutionLease({ jobId, capabilityHash, attemptNo: 1, expectedLeaseRevision: 0, ownerHash: hash('1'), tokenHash: hash('2'), acquiredAt: '2026-07-16T00:06:00.000Z', expiresAt: '2026-07-16T00:10:00.000Z' })
  const workflow = { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: lease }
  await repository.transition(transition(5, 'QUEUED', 'RUNNING', '9', 'workflow', workflow)); return { lease, workflow }
}
const output = (workflow) => ({ id: id('a'), jobId, capabilityHash, attemptNo: 1, role: 'output', objectKey: `${jobId}/output/attempt-1.geojson`, mimeType: 'application/geo+json', byteCount: 2, sha256: hash('e'), driver: 'GeoJSON', accessPurpose: 'download', relation: 'pf204:pf-204-v1', expiresAt: '2026-07-19T00:00:00.000Z', createdAt: '2026-07-16T00:07:00.000Z', cleanupId: id('b'), cleanupReason: 'success_retention', cleanupDueAt: '2026-07-19T00:00:00.000Z', ...workflow })

class WorkflowStepStub {
  constructor(stopAt) { this.stopAt = stopAt }
  outputs = new Map()
  rollbacks = new Map()
  async do(name, configOrCallback, callbackOrRollback, maybeRollback) {
    if (name === this.stopAt) throw new Error('stop-after-execute')
    const callback = typeof configOrCallback === 'function' ? configOrCallback : callbackOrRollback
    const rollback = typeof configOrCallback === 'function' ? callbackOrRollback : maybeRollback
    const result = await callback({ step: { name, count: 1 }, attempt: 1, config: {} })
    this.outputs.set(name, result)
    if (rollback) this.rollbacks.set(name, rollback)
    return result
  }
}

function workflowPayload() {
  return {
    kind: 'pf204-vector-execution', jobId, capabilityHash, expectedRevision: 5, expectedLeaseRevision: 0,
    leaseOwnerHash: hash('1'), leaseTokenHash: hash('2'), plan: { version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GeoJSON' }] },
    artifact: { id: id('a'), cleanupId: id('b'), expiresAt: '2026-07-19T00:00:00.000Z', cleanupDueAt: '2026-07-19T00:00:00.000Z' },
    transitions: {
      running: { id: id('9'), transitionKeyHash: hash('9'), requestHash: hash('9') },
      validating: { id: id('c'), transitionKeyHash: hash('c'), requestHash: hash('c') },
      succeeded: { id: id('d'), transitionKeyHash: hash('d'), requestHash: hash('d') },
      failed: { id: id('e'), transitionKeyHash: hash('e'), requestHash: hash('e') },
    },
  }
}

test('PF-204 orchestration uses the canonical current attempt and a replay-safe lease/output artifact', async () => {
  const { db, repository } = await queued()
  assert.deepEqual(await repository.loadCurrentExecutionInput(jobId, capabilityHash, '2026-07-16T00:05:30.000Z'), { jobId, artifactId: id('8'), objectKey: `${jobId}/input/upload`, mimeType: 'application/geo+json', bytes: 1, sha256: hash('a'), driver: 'GeoJSON', correlationId: id('2'), cleanupDueAt: '2026-07-19T00:01:00.000Z' })
  const { workflow } = await leaseAndRun(repository)
  await repository.recordArtifactWithCleanup(output(workflow)); await assert.rejects(repository.recordArtifactWithCleanup(output(workflow)), RepositoryConflict)
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_artifacts WHERE role = 'output'").get().count, 1)
  await repository.transition(transition(6, 'RUNNING', 'VALIDATING', 'c', 'workflow', workflow))
  assert.equal(db.sqlite.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(jobId).state, 'VALIDATING')
})

test('PF-204 cancellation and stale CAS before or after execution prevent late success and output recording', async () => {
  const before = await queued(); await before.repository.transition(transition(5, 'QUEUED', 'CANCELLING', 'a', 'system')); await before.repository.transition(transition(6, 'CANCELLING', 'CANCELLED', 'b', 'system'))
  assert.equal(await before.repository.loadCurrentExecutionInput(jobId, capabilityHash, '2026-07-16T00:08:00.000Z'), null); await assert.rejects(leaseAndRun(before.repository), RepositoryConflict)
  const after = await queued(); const { workflow } = await leaseAndRun(after.repository)
  await after.repository.transition(transition(6, 'RUNNING', 'CANCELLING', 'e', 'system')); await after.repository.transition(transition(7, 'CANCELLING', 'CANCELLED', 'f', 'system'))
  await assert.rejects(after.repository.transition(transition(6, 'RUNNING', 'VALIDATING', 'c', 'workflow', workflow)), RepositoryConflict)
  await assert.rejects(after.repository.recordArtifactWithCleanup(output(workflow)), RepositoryConflict)
  assert.equal(after.db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_artifacts WHERE role = 'output'").get().count, 0)
  assert.match(workflowSource, /CONVERSION_PRIVATE\.delete\(outcome\.output\.objectKey\)/)
})

test('PF-204 retry produces a fresh canonical attempt and cannot use a prior attempt output', async () => {
  const { db, repository } = await queued(); const { workflow } = await leaseAndRun(repository)
  await repository.transition(transition(6, 'RUNNING', 'FAILED', 'c', 'workflow', workflow))
  await repository.retry({ id: id('d'), jobId, capabilityHash, expectedRevision: 7, previousAttemptNo: 1, correlationId: id('e'), transitionKeyHash: hash('d'), requestHash: hash('e'), occurredAt: '2026-07-16T00:09:00.000Z' })
  assert.deepEqual(db.sqlite.prepare('SELECT attempt_no, state FROM conversion_job_attempts WHERE job_id = ? ORDER BY attempt_no').all(jobId).map((row) => ({ ...row })), [{ attempt_no: 1, state: 'FAILED' }, { attempt_no: 2, state: 'QUEUED' }])
  assert.equal(await repository.loadCurrentExecutionInput(jobId, capabilityHash, '2026-07-16T00:10:00.000Z'), null)
})

test('PF-301 reconciliation renews an expired owned lease before atomically recording failure and loses to cancellation', async () => {
  const expired = await queued(); await leaseAndRun(expired.repository)
  expired.db.sqlite.prepare("UPDATE conversion_job_attempts SET lease_expires_at = '2026-07-01T00:00:00.000Z' WHERE job_id = ? AND attempt_no = 1").run(jobId)
  const workflow = new ProjectionFinderConversionWorkflow({ CONVERSION_JOBS: expired.db })
  await workflow.failClosedExecution(workflowPayload())
  const reconciled = expired.db.sqlite.prepare('SELECT state, revision FROM conversion_jobs WHERE id = ?').get(jobId)
  assert.deepEqual({ state: reconciled.state, revision: reconciled.revision }, { state: 'FAILED', revision: 7 })
  assert.equal(expired.db.sqlite.prepare('SELECT code FROM conversion_attempt_failures WHERE job_id = ? AND attempt_no = 1').get(jobId).code, 'EXECUTION_UNAVAILABLE')
  assert.equal(expired.db.sqlite.prepare('SELECT lease_revision FROM conversion_job_attempts WHERE job_id = ? AND attempt_no = 1').get(jobId).lease_revision, 2)

  const cancelled = await queued(); const { workflow: leased } = await leaseAndRun(cancelled.repository)
  await cancelled.repository.transition(transition(6, 'RUNNING', 'CANCELLING', 'e', 'system')); await cancelled.repository.transition(transition(7, 'CANCELLING', 'CANCELLED', 'f', 'system'))
  await new ProjectionFinderConversionWorkflow({ CONVERSION_JOBS: cancelled.db }).failClosedExecution(workflowPayload())
  const cancellationWinner = cancelled.db.sqlite.prepare('SELECT state, revision FROM conversion_jobs WHERE id = ?').get(jobId)
  assert.deepEqual({ state: cancellationWinner.state, revision: cancellationWinner.revision }, { state: 'CANCELLED', revision: 8 })
  assert.equal(cancelled.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_attempt_failures WHERE job_id = ?').get(jobId).count, 0)
  assert.equal(leased.executionLeaseRevision, 1)
})

test('PF-204 workflow rollback deletes only its persisted output, cleanup obligation, and cleanup claims idempotently', async () => {
  const { db, repository } = await queued()
  const inputBytes = new Uint8Array([1])
  const outputBytes = new TextEncoder().encode('{"type":"FeatureCollection","features":[]}')
  const outputKey = `${jobId}/output/attempt-1.geojson`
  const deleted = []
  const objects = new Map([[`${jobId}/input/upload`, { body: new Response(inputBytes).body, size: inputBytes.byteLength }]])
  const env = {
    CONVERSION_JOBS: db,
    CONVERSION_PRIVATE: {
      get: async (key) => objects.get(key) ?? null,
      put: async (key, value) => { objects.set(key, { body: new Response(value).body, size: value.byteLength }) },
      delete: async (key) => { deleted.push(key); objects.delete(key) },
    },
    CONVERSION_CONTAINER: { getByName: () => ({ startAndWaitForPorts: async () => {}, fetch: async () => new Response(outputBytes, { headers: { 'content-type': 'application/geo+json', 'x-pf204-output-bytes': String(outputBytes.byteLength), 'x-pf204-output-sha256': 'ed778c73ea51338d6576fb5992b189f2b94d9f3d5e199f46c1af520d6b0b3e6c', 'x-pf204-driver': 'GeoJSON', 'x-pf204-gdal-version': 'GDAL 3.13.1', 'x-pf204-proj-version': '9.4.0', 'x-pf204-geos-version': '3.12.0', 'x-pf204-duration-ms': '1', 'x-pf204-peak-memory-bytes': '1', 'x-pf204-peak-disk-bytes': '1', 'x-pf204-input-layer-count': '1', 'x-pf204-input-band-count': '0', 'x-pf204-crs-status': 'known', 'x-pf204-axis-order': 'xy', 'x-pf204-confirmed-source-crs': 'EPSG:4326', 'x-pf204-effective-operations': JSON.stringify([{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }]), 'x-pf204-used-proj-grids': '[]', 'x-pf204-fidelity': JSON.stringify({ tier: 'F1', passed: true, metrics: { finite: true, valid: true }, losses: [] }) } }) }) },
    CONVERSION_SERVICE: {}, CONVERSION_WORKFLOW: {}, PUBLIC_INGRESS_ENABLED: '0', PF302_SERVER_ENABLED: '1', SERVER_SUBMISSIONS_ENABLED: '0', SMOKE_PROTOCOL_VERSION: 'pf201-v1',
    INSPECTION_GEOJSON_ENABLED: '1', INSPECTION_SHAPEFILE_ZIP_ENABLED: '0', INSPECTION_GEOTIFF_ENABLED: '0', PF204_ASSIGN_CRS_ENABLED: '0', PF204_REPAIR_ENABLED: '0', PF204_REPROJECT_ENABLED: '0', PF204_CONVERT_ENABLED: '1', PF204_PACKAGE_ENABLED: '0',
  }
  const step = new WorkflowStepStub('pf204-transition-validating'); const workflow = new ProjectionFinderConversionWorkflow(env)
  await assert.rejects(workflow.run({ payload: workflowPayload(), timestamp: new Date(), instanceId: 'test', workflowName: 'test' }, step), /stop-after-execute/)
  objects.set(outputKey, { body: new Response(outputBytes).body, size: outputBytes.byteLength })
  deleted.length = 0
  // PF-301 closes the injected workflow exception to FAILED before rollback;
  // its state fence intentionally prevents a late artifact record.
  const rollback = step.rollbacks.get('pf204-execute-and-persist-verified-output')
  assert.ok(rollback)
  assert.deepEqual(rollback.rollbackConfig, { retries: { limit: 2, delay: '1 second', backoff: 'constant' } })
  await rollback.rollback({ output: step.outputs.get('pf204-execute-and-persist-verified-output'), error: new Error('terminated'), ctx: {}, stepName: 'pf204-execute-and-persist-verified-output' })
  await rollback.rollback({ output: step.outputs.get('pf204-execute-and-persist-verified-output'), error: new Error('retry'), ctx: {}, stepName: 'pf204-execute-and-persist-verified-output' })
  assert.deepEqual(deleted, [outputKey, outputKey])
  assert.equal(objects.has(outputKey), false)
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_artifacts WHERE role = 'output'").get().count, 0)
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_cleanup_obligations').get().count, 1)
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_cleanup_claims').get().count, 0)
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_artifacts WHERE role = 'input'").get().count, 1)
})
