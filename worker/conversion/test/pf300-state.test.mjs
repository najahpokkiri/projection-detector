import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const data = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
const domainUrl = data(transpile(await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')))
const repositorySource = transpile(await readFile(new URL('../src/repository/job-repository.ts', import.meta.url), 'utf8')).replace("from '../domain/pf202'", `from '${domainUrl}'`)
const repositoryUrl = data(repositorySource)
const inspectionUrl = data('export const inspectPrivateArtifact = async () => ({ ok: false });')
const inspectionProtocolUrl = data('export const isInspectionResult = () => false;')
const receiptValidationUrl = data('export const validateReceipt = () => false;')
const receiptServiceUrl = data('export const verifyObjectBytes = async () => false;')
const executionUrl = data('export const validateExecutionPlan = () => ({ ok: false }); export const capabilitiesFromEnv = () => ({});')
const awsUrl = data('export class AwsClient { async sign() { return { url: "https://signed.invalid" } } }')
const source = transpile(await readFile(new URL('../src/public-api.ts', import.meta.url), 'utf8'))
  .replace("from './inspection/service'", `from '${inspectionUrl}'`)
  .replace("from './inspection/protocol'", `from '${inspectionProtocolUrl}'`)
  .replace("from './repository/job-repository'", `from '${repositoryUrl}'`)
  .replace("from './receipt/validation'", `from '${receiptValidationUrl}'`)
  .replace("from './receipt/service'", `from '${receiptServiceUrl}'`)
  .replace("from './execution/protocol'", `from '${executionUrl}'`)
  .replace("from 'aws4fetch'", `from '${awsUrl}'`)
const { completeUploadState, createUploadState, submitPlan } = await import(data(source))

const migrations = await Promise.all(['0001_pf202_job_state_repository.sql', '0002_pf205_finalization.sql', '0003_pf300_public_job_api.sql', '0004_pf301_job_lifecycle.sql']
  .map((name) => readFile(new URL(`../migrations/${name}`, import.meta.url), 'utf8')))

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null }
  async all() { return { results: this.db.sqlite.prepare(this.sql).all(...this.values) } }
  async run() { const result = this.db.sqlite.prepare(this.sql).run(...this.values); return { success: true, meta: { changes: Number(result.changes) } } }
}
class SQLiteD1 {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); this.sqlite.exec('PRAGMA foreign_keys = ON'); for (const migration of migrations) this.sqlite.exec(migration) }
  prepare(sql) { return new Statement(this, sql) }
  failAt = null
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE')
    try {
      const output = []
      for (let index = 0; index < statements.length; index += 1) {
        if (index === this.failAt) throw new Error('injected batch failure')
        output.push(await statements[index].run())
      }
      this.sqlite.exec('COMMIT')
      return output
    } catch (error) { this.sqlite.exec('ROLLBACK'); throw error }
  }
}

const jobId = '11111111-1111-4111-8111-111111111111'
const artifactId = '22222222-2222-4222-8222-222222222222'
const ownerHash = 'a'.repeat(64)
const expected = { bytes: 2, sha256: 'b'.repeat(64), contentType: 'application/geo+json' }
const createdAt = new Date().toISOString()
const expiresAt = new Date(Date.now() + 86_400_000).toISOString()
const uploadExpiresAt = new Date(Date.now() + 600_000).toISOString()

test('PF-300 create state is one transaction and leaves no unreachable owner on failure', async () => {
  const failed = new SQLiteD1(); failed.failAt = 3
  await assert.rejects(createUploadState({ CONVERSION_JOBS: failed }, { jobId, artifactId, capabilityHash: ownerHash, expected, createdAt, expiresAt, uploadExpiresAt }))
  assert.equal(failed.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_jobs').get().count, 0)
  assert.equal(failed.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts').get().count, 0)
  assert.equal(failed.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_upload_expectations').get().count, 0)

  const db = new SQLiteD1()
  const job = await createUploadState({ CONVERSION_JOBS: db }, { jobId, artifactId, capabilityHash: ownerHash, expected, createdAt, expiresAt, uploadExpiresAt })
  assert.equal(job.state, 'UPLOADING')
  const persisted = db.sqlite.prepare('SELECT state, revision FROM conversion_jobs WHERE id = ?').get(jobId)
  assert.equal(persisted.state, 'UPLOADING'); assert.equal(persisted.revision, 1)
})

test('PF-300 upload completion is atomic and uses a two-hour cleanup deadline', async () => {
  const db = new SQLiteD1()
  const job = await createUploadState({ CONVERSION_JOBS: db }, { jobId, artifactId, capabilityHash: ownerHash, expected, createdAt, expiresAt, uploadExpiresAt })
  const repository = new (await import(repositoryUrl)).ConversionJobRepository(db)
  const access = { repository, job }
  const input = { artifactId, jobId, ownerHash, mimeType: expected.contentType, bytes: expected.bytes, sha256: expected.sha256, driver: 'GeoJSON' }
  db.failAt = 4
  await assert.rejects(completeUploadState({ CONVERSION_JOBS: db }, access, input))
  assert.equal(db.sqlite.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(jobId).state, 'UPLOADING')
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_artifacts').get().count, 0)
  assert.equal(db.sqlite.prepare('SELECT completed_at FROM conversion_upload_expectations WHERE job_id = ?').get(jobId).completed_at, null)

  db.failAt = null
  const ready = await completeUploadState({ CONVERSION_JOBS: db }, access, input)
  assert.equal(ready.state, 'READY')
  const cleanup = db.sqlite.prepare('SELECT due_at, created_at FROM conversion_cleanup_obligations WHERE artifact_id = ?').get(artifactId)
  assert.ok(Date.parse(cleanup.due_at) - Date.parse(cleanup.created_at) <= 2 * 60 * 60_000)
})

test('PF-300 public vector adapter accepts the frozen request shape and rejects ignored options', () => {
  const base = {
    version: '1.0', jobId, inputArtifactId: artifactId, confirmedSourceCrs: 'EPSG:27700', targetCrs: 'EPSG:4326',
    operations: [{ kind: 'reproject', options: {}, confirmed: true }, { kind: 'convert', options: { driver: 'GeoJSON' }, confirmed: true }],
    output: { format: 'geojson', options: {}, package: null, compression: null }, runtime: 'server', cloudConsent: true, clientRevision: 4, idempotencyKey: 'server-vector-0001',
  }
  assert.deepEqual(submitPlan(base, 'EPSG:27700'), [{ operation: 'reproject', sourceCrs: 'EPSG:27700', targetCrs: 'EPSG:4326' }, { operation: 'convert', driver: 'GeoJSON' }])
  assert.equal(submitPlan({ ...base, output: { ...base.output, options: { ignored: true } } }, 'EPSG:27700'), null)
  assert.equal(submitPlan({ ...base, surprise: 'ignored' }, 'EPSG:27700'), null)
})

test('PF-301 atomically persists a canonical plan and replays one linked retry attempt', async () => {
  const db = new SQLiteD1(); const Repository = (await import(repositoryUrl)).ConversionJobRepository
  const repository = new Repository(db); const at = new Date().toISOString(); const planJson = '{"operations":[{"driver":"GeoJSON","operation":"convert"}],"version":"pf-204-v1"}'
  db.sqlite.prepare("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, previous_state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'NEEDS_CONFIRMATION', 'INSPECTING', 4, 1, '[\"convert\"]', ?, ?, ?)").run(jobId, ownerHash, 'c'.repeat(64), 'd'.repeat(64), at, at, expiresAt)
  db.sqlite.prepare("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'NEEDS_CONFIRMATION', ?, ?)").run(jobId, '33333333-3333-4333-8333-333333333333', at)
  db.sqlite.prepare('INSERT INTO conversion_upload_expectations (job_id, artifact_id, byte_count, sha256, content_type, upload_expires_at) VALUES (?, ?, 2, ?, ?, ?)').run(jobId, artifactId, expected.sha256, expected.contentType, uploadExpiresAt)
  const queueInput = { id: '44444444-4444-4444-8444-444444444444', jobId, capabilityHash: ownerHash, expectedRevision: 4, attemptNo: 1, from: 'NEEDS_CONFIRMATION', to: 'QUEUED', transitionKeyHash: 'e'.repeat(64), requestHash: 'f'.repeat(64), actor: 'api', occurredAt: at, canonicalPlanJson: planJson, planHash: '1'.repeat(64), operationSummaryJson: '["convert"]' }
  const queued = await repository.queueWithPlan(queueInput)
  assert.equal(queued.revision, 5)
  const persistedPlan = db.sqlite.prepare('SELECT canonical_plan_json, accepted_revision FROM conversion_execution_plans WHERE job_id = ?').get(jobId)
  assert.equal(persistedPlan.canonical_plan_json, planJson); assert.equal(persistedPlan.accepted_revision, 5)
  await assert.rejects(repository.queueWithPlan({ ...queueInput, canonicalPlanJson: '{"version":"pf-204-v1","operations":[]}' }))
  await repository.transition({ id: '55555555-5555-4555-8555-555555555555', jobId, capabilityHash: ownerHash, expectedRevision: 5, attemptNo: 1, from: 'QUEUED', to: 'FAILED', transitionKeyHash: '2'.repeat(64), requestHash: '3'.repeat(64), actor: 'api', occurredAt: at })
  const retryInput = { id: '66666666-6666-4666-8666-666666666666', jobId, capabilityHash: ownerHash, expectedRevision: 6, previousAttemptNo: 1, correlationId: '77777777-7777-4777-8777-777777777777', transitionKeyHash: '4'.repeat(64), requestHash: '5'.repeat(64), occurredAt: at }
  const retried = await repository.retry(retryInput)
  const replay = await repository.retry(retryInput)
  assert.deepEqual([retried.current_attempt, replay.current_attempt], [2, 2])
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts WHERE job_id = ?').get(jobId).count, 2)
})

test('PF-301 commits failed state, transition, and evidence together while preserving prior-attempt evidence', async () => {
  const db = new SQLiteD1(); const Repository = (await import(repositoryUrl)).ConversionJobRepository
  const repository = new Repository(db); const at = new Date().toISOString()
  db.sqlite.prepare("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, previous_state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'QUEUED', 'NEEDS_CONFIRMATION', 5, 1, '[\"convert\"]', ?, ?, ?)").run(jobId, ownerHash, 'c'.repeat(64), 'd'.repeat(64), at, at, expiresAt)
  db.sqlite.prepare("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'QUEUED', ?, ?)").run(jobId, '33333333-3333-4333-8333-333333333333', at)
  const failure = { id: '44444444-4444-4444-8444-444444444444', jobId, capabilityHash: ownerHash, expectedRevision: 5, attemptNo: 1, from: 'QUEUED', to: 'FAILED', transitionKeyHash: 'e'.repeat(64), requestHash: 'f'.repeat(64), actor: 'system', occurredAt: at, evidence: { code: 'EXECUTION_UNAVAILABLE', stage: 'execute', retryable: true, userAction: 'retry', correlationId: '33333333-3333-4333-8333-333333333333' } }
  db.failAt = 2
  await assert.rejects(repository.failWithEvidence(failure))
  const rolledBack = db.sqlite.prepare('SELECT state, revision FROM conversion_jobs WHERE id = ?').get(jobId)
  assert.deepEqual({ state: rolledBack.state, revision: rolledBack.revision }, { state: 'QUEUED', revision: 5 })
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_transitions WHERE job_id = ? AND to_state = ?').get(jobId, 'FAILED').count, 0)
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_attempt_failures WHERE job_id = ?').get(jobId).count, 0)

  db.failAt = null
  const failed = await repository.failWithEvidence(failure)
  assert.deepEqual({ state: failed.state, revision: failed.revision }, { state: 'FAILED', revision: 6 })
  const evidence = db.sqlite.prepare('SELECT code, stage FROM conversion_attempt_failures WHERE job_id = ? AND attempt_no = 1').get(jobId)
  assert.deepEqual({ code: evidence.code, stage: evidence.stage }, { code: 'EXECUTION_UNAVAILABLE', stage: 'execute' })
  await repository.retry({ id: '55555555-5555-4555-8555-555555555555', jobId, capabilityHash: ownerHash, expectedRevision: 6, previousAttemptNo: 1, correlationId: '66666666-6666-4666-8666-666666666666', transitionKeyHash: '7'.repeat(64), requestHash: '8'.repeat(64), occurredAt: at })
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_attempt_failures WHERE job_id = ? AND attempt_no = 1').get(jobId).count, 1)
  assert.equal(db.sqlite.prepare('SELECT state FROM conversion_job_attempts WHERE job_id = ? AND attempt_no = 1').get(jobId).state, 'FAILED')
})
