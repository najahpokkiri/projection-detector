import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import Ajv from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import ts from 'typescript'

const root = new URL('..', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const data = (source) => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
const domainUrl = data(transpile(await read('src/domain/pf202.ts')))
const repositoryUrl = data(transpile(await read('src/repository/job-repository.ts')).replace("from '../domain/pf202'", `from '${domainUrl}'`))
const inspectionUrl = data('export const inspectPrivateArtifact = async () => ({ ok: false });')
const inspectionProtocolUrl = data('export const isInspectionResult = () => false;')
const receiptValidationUrl = data('export const validateReceipt = () => false;')
const receiptServiceUrl = data('export const verifyObjectBytes = async () => false;')
const executionUrl = data("export const validateExecutionPlan = (value) => value?.version === 'pf-204-v1' && Array.isArray(value.operations) && value.operations.length ? { ok: true, plan: value } : { ok: false }; export const capabilitiesFromEnv = () => ({});")
const awsUrl = data('export class AwsClient { async sign() { return { url: "https://signed.invalid" } } }')
const publicSource = transpile(await read('src/public-api.ts'))
  .replace("from './inspection/service'", `from '${inspectionUrl}'`)
  .replace("from './inspection/protocol'", `from '${inspectionProtocolUrl}'`)
  .replace("from './repository/job-repository'", `from '${repositoryUrl}'`)
  .replace("from './receipt/validation'", `from '${receiptValidationUrl}'`)
  .replace("from './receipt/service'", `from '${receiptServiceUrl}'`)
  .replace("from './execution/protocol'", `from '${executionUrl}'`)
  .replace("from 'aws4fetch'", `from '${awsUrl}'`)
const { handlePublicApi, PF300_PROTOCOL_VERSION } = await import(data(publicSource))
const { ConversionJobRepository } = await import(repositoryUrl)
const migrations = await Promise.all(['0001_pf202_job_state_repository.sql', '0002_pf205_finalization.sql', '0003_pf300_public_job_api.sql', '0004_pf301_job_lifecycle.sql'].map((name) => read(`migrations/${name}`)))
const jobSchema = JSON.parse(await read('../../contracts/projectionfinder/job.v1.schema.json'))
const progressSchema = JSON.parse(await read('../../contracts/projectionfinder/progress-event.v1.schema.json'))
const errorSchema = JSON.parse(await read('../../contracts/projectionfinder/error.v1.schema.json'))
const ajv = new Ajv({ strict: false }); addFormats(ajv); ajv.addSchema(progressSchema); ajv.addSchema(errorSchema)
const validateJob = ajv.compile(jobSchema); const validateError = ajv.compile(errorSchema)
const jobId = '11111111-1111-4111-8111-111111111111'; const ownerHash = 'a'.repeat(64); const now = () => new Date().toISOString(); const future = () => new Date(Date.now() + 86_400_000).toISOString()
const hash = async (value) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map((b) => b.toString(16).padStart(2, '0')).join('')

class Statement {
  constructor(db, query) { this.db = db; this.query = query; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.query).get(...this.values) ?? null }
  async run() { const result = this.db.sqlite.prepare(this.query).run(...this.values); return { success: true, meta: { changes: Number(result.changes) } } }
}
class D1 {
  constructor() { this.sqlite = new DatabaseSync(':memory:'); this.sqlite.exec('PRAGMA foreign_keys = ON'); for (const migration of migrations) this.sqlite.exec(migration) }
  prepare(query) { return new Statement(this, query) }
  async batch(statements) { this.sqlite.exec('BEGIN IMMEDIATE'); try { const out = []; for (const statement of statements) out.push(await statement.run()); this.sqlite.exec('COMMIT'); return out } catch (error) { this.sqlite.exec('ROLLBACK'); throw error } }
}
function seed(db, { state, revision, attempt = 1, prior = 'NEEDS_CONFIRMATION' }) {
  const at = now(); const expires = future()
  db.sqlite.prepare('INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, previous_state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(jobId, ownerHash, 'b'.repeat(64), 'c'.repeat(64), state, prior, revision, attempt, '["convert"]', at, at, expires)
  for (let n = 1; n <= attempt; n += 1) db.sqlite.prepare('INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, ?, ?, ?, ?)').run(jobId, n, n === attempt ? state : 'FAILED', `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, at)
  db.sqlite.prepare('INSERT INTO conversion_upload_expectations (job_id, artifact_id, byte_count, sha256, content_type, upload_expires_at, operation_summary_json) VALUES (?, ?, 1, ?, ?, ?, ?)').run(jobId, '22222222-2222-4222-8222-222222222222', 'd'.repeat(64), 'application/geo+json', expires, '["convert"]')
  if (state === 'QUEUED') db.sqlite.prepare("INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at) VALUES (?, ?, ?, ?, 'NEEDS_CONFIRMATION', 'QUEUED', ?, ?, 'api', ?)").run('33333333-3333-4333-8333-333333333333', jobId, attempt, revision, 'e'.repeat(64), 'f'.repeat(64), at)
  return { at, expires }
}
function env(db, workflow, extra = {}) {
  return { CONVERSION_JOBS: db, CONVERSION_WORKFLOW: workflow, CONVERSION_PRIVATE: {}, CONVERSION_CONTAINER: {}, R2_ACCESS_KEY_ID: '', R2_SECRET_ACCESS_KEY: '', R2_S3_ENDPOINT: 'https://r2.invalid', R2_BUCKET_NAME: 'private', PF300_PUBLIC_API_ORIGIN: 'https://api.invalid', PF302_SERVER_ENABLED: '1', SERVER_SUBMISSIONS_ENABLED: '1', PF205_FINALIZATION_ENABLED: '1', PF205_IMAGE_DIGEST: `sha256:${'1'.repeat(64)}`, PF301_CANCEL_ENABLED: '1', PF301_RETRY_ENABLED: '1', PF204_ASSIGN_CRS_ENABLED: '1', PF204_REPAIR_ENABLED: '1', PF204_REPROJECT_ENABLED: '1', PF204_CONVERT_ENABLED: '1', PF204_PACKAGE_ENABLED: '1', INSPECTION_GEOJSON_ENABLED: '1', INSPECTION_SHAPEFILE_ZIP_ENABLED: '0', INSPECTION_GEOTIFF_ENABLED: '0', ...extra }
}
function request(route, body = {}) { return new Request('https://conversion.internal/internal/pf300', { method: 'POST', headers: { 'content-type': 'application/json', 'x-projectionfinder-internal-protocol': PF300_PROTOCOL_VERSION }, body: JSON.stringify({ version: PF300_PROTOCOL_VERSION, route, ownerHash, body: { jobId, ...body } }) }) }
const body = async (response) => response.status === 304 ? null : response.json()

test('PF-301 internal API projects ETags and joins duplicate cancellation on the one queued workflow', async () => {
  const db = new D1(); seed(db, { state: 'QUEUED', revision: 5 }); const terminated = []; let terminationEffects = 0; let terminatedOnce = false
  const workflow = { async create() {}, async get(id) { return { async status() { return { status: 'running' } }, async terminate(options) { terminated.push({ id, options }); if (!terminatedOnce) { terminatedOnce = true; terminationEffects += 1 } } } } }
  const runtime = env(db, workflow)
  const first = await handlePublicApi(request('status'), runtime); assert.equal(first.status, 200); assert.equal(first.headers.get('etag'), '"5"'); const firstJob = await body(first); assert.ok(validateJob(firstJob), JSON.stringify(validateJob.errors))
  const unchanged = await handlePublicApi(request('status', { etag: '"5"' }), runtime); assert.equal(unchanged.status, 304); assert.equal(unchanged.headers.get('cache-control'), 'no-store')
  const [cancelA, cancelB] = await Promise.all([handlePublicApi(request('cancel'), runtime), handlePublicApi(request('cancel'), runtime)])
  assert.deepEqual([cancelA.status, cancelB.status].sort(), [202, 202]); assert.ok(terminated.length >= 1 && terminated.length <= 2); assert.equal(terminationEffects, 1); assert.ok(terminated.every((call) => call.id === `pf300-${jobId}-1-5` && call.options.rollback === true))
  assert.equal(db.sqlite.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(jobId).state, 'CANCELLED')
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_job_transitions WHERE job_id = ? AND to_state IN ('CANCELLING', 'CANCELLED')").get(jobId).count, 2)
  const changed = await handlePublicApi(request('status', { etag: '"5"' }), runtime); assert.equal(changed.status, 200); assert.equal(changed.headers.get('etag'), '"7"'); const cancelled = await body(changed); assert.ok(validateJob(cancelled), JSON.stringify(validateJob.errors)); assert.deepEqual({ stage: cancelled.progress.stage, cancellable: cancelled.cancellable, progressCancellable: cancelled.progress.cancellable }, { stage: 'cancel', cancellable: false, progressCancellable: false })
  const repository = new ConversionJobRepository(db)
  await assert.rejects(repository.recordArtifactWithCleanup({ id: '44444444-4444-4444-8444-444444444444', jobId, capabilityHash: ownerHash, attemptNo: 1, role: 'output', objectKey: `${jobId}/output/attempt-1.geojson`, mimeType: 'application/geo+json', byteCount: 1, sha256: '1'.repeat(64), driver: 'GeoJSON', accessPurpose: 'download', expiresAt: future(), createdAt: now(), cleanupId: '55555555-5555-4555-8555-555555555555', cleanupReason: 'failure_retention', cleanupDueAt: future(), executionLeaseOwnerHash: '2'.repeat(64), executionLeaseTokenHash: '3'.repeat(64), executionLeaseRevision: 1 }))
})

test('PF-301 rejects too-late owned terminal cancellation and private route gates', async () => {
  for (const state of ['SUCCEEDED', 'FAILED']) {
    const db = new D1(); seed(db, { state, revision: 8, prior: 'VALIDATING' }); const response = await handlePublicApi(request('cancel'), env(db, { async get() { throw new Error('must not terminate') } })); assert.equal(response.status, 409); assert.ok(validateError(await body(response)), JSON.stringify(validateError.errors))
  }
  const db = new D1(); seed(db, { state: 'QUEUED', revision: 5 }); const response = await handlePublicApi(request('cancel'), env(db, { async get() { throw new Error('must not terminate') } }, { PF301_CANCEL_ENABLED: '0' })); assert.equal(response.status, 404)
  const retryDisabled = await handlePublicApi(request('retry', { idempotencyKey: 'retry-key-0000001' }), env(db, { async get() { throw new Error('must not create') } }, { PF301_RETRY_ENABLED: '0' })); assert.equal(retryDisabled.status, 404)
  const cancelling = new D1(); seed(cancelling, { state: 'CANCELLING', revision: 6, prior: 'QUEUED' })
  const projection = await body(await handlePublicApi(request('status'), env(cancelling, { async get() { throw new Error('unused') } })))
  assert.ok(validateJob(projection), JSON.stringify(validateJob.errors)); assert.deepEqual({ cancellable: projection.cancellable, progressCancellable: projection.progress.cancellable, stage: projection.progress.stage }, { cancellable: false, progressCancellable: false, stage: 'cancel' })
})

test('PF-301 exposes a failed ETag revision only with its atomic safe error', async () => {
  const db = new D1(); seed(db, { state: 'QUEUED', revision: 5 }); const repository = new ConversionJobRepository(db); const at = now()
  await repository.failWithEvidence({ id: '99999999-9999-4999-8999-999999999999', jobId, capabilityHash: ownerHash, expectedRevision: 5, attemptNo: 1, from: 'QUEUED', to: 'FAILED', transitionKeyHash: 'a'.repeat(64), requestHash: 'b'.repeat(64), actor: 'system', occurredAt: at, evidence: { code: 'EXECUTION_UNAVAILABLE', stage: 'execute', retryable: true, userAction: 'retry', correlationId: '00000000-0000-4000-8000-000000000001' } })
  const response = await handlePublicApi(request('status', { etag: '"5"' }), env(db, { async get() { throw new Error('unused') } }))
  assert.equal(response.status, 200); assert.equal(response.headers.get('etag'), '"6"'); const projected = await body(response); assert.equal(projected.error.code, 'EXECUTION_UNAVAILABLE'); assert.equal(projected.error.stage, 'execute')
})

test('PF-301 retries durable canonical plans without duplicating an earlier idempotency key', async () => {
  const db = new D1(); const { expires } = seed(db, { state: 'FAILED', revision: 6, prior: 'RUNNING' }); const planJson = '{"operations":[{"driver":"GeoJSON","operation":"convert"}],"version":"pf-204-v1"}'; const planHash = await hash(planJson)
  db.sqlite.prepare('INSERT INTO conversion_execution_plans (job_id, canonical_plan_json, plan_hash, accepted_revision, created_at) VALUES (?, ?, ?, 5, ?)').run(jobId, planJson, planHash, now())
  db.sqlite.prepare('INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES (?, ?, 1, ?, ?, ?, 1, ?, ?, ?, ?, ?)').run('66666666-6666-4666-8666-666666666666', jobId, 'input', `${jobId}/input/upload`, 'application/geo+json', '7'.repeat(64), 'GeoJSON', 'upload', expires, now())
  const created = []; const workflow = { async create(definition) { created.push(definition.id) }, async get() { return { async status() { return { status: 'running' } } } } }; const runtime = env(db, workflow); const key = 'retry-key-0000001'
  const first = await handlePublicApi(request('retry', { idempotencyKey: key }), runtime); assert.equal(first.status, 202); const retried = await body(first); assert.ok(validateJob(retried), JSON.stringify(validateJob.errors)); assert.equal(retried.attempt, 2); assert.deepEqual(created, [`pf300-${jobId}-2-7`])
  const replay = await handlePublicApi(request('retry', { idempotencyKey: key }), runtime); assert.equal(replay.status, 202); assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts WHERE job_id = ?').get(jobId).count, 2); assert.equal(created.length, 1); assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_artifacts WHERE job_id = ? AND attempt_no = 1').get(jobId).count, 1)
  const conflict = await handlePublicApi(request('retry', { idempotencyKey: 'retry-key-0000002' }), runtime); assert.equal(conflict.status, 409)
  const failedAttemptAt = now()
  db.sqlite.prepare("UPDATE conversion_job_attempts SET state = 'FAILED' WHERE job_id = ? AND attempt_no = 2").run(jobId)
  db.sqlite.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'FAILED', revision = 8, updated_at = ? WHERE id = ?").run(failedAttemptAt, jobId)
  db.sqlite.prepare("INSERT INTO conversion_job_transitions (id, job_id, attempt_no, revision, from_state, to_state, transition_key_hash, request_hash, actor_kind, occurred_at) VALUES (?, ?, 2, 8, 'QUEUED', 'FAILED', ?, ?, 'api', ?)").run('77777777-7777-4777-8777-777777777777', jobId, '8'.repeat(64), '9'.repeat(64), failedAttemptAt)
  const failedReplay = await handlePublicApi(request('retry', { idempotencyKey: key }), runtime); assert.equal(failedReplay.status, 202); assert.equal((await body(failedReplay)).attempt, 2); assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts WHERE job_id = ?').get(jobId).count, 2); assert.equal(created.length, 1)
  const secondKey = 'retry-key-0000002'
  const second = await handlePublicApi(request('retry', { idempotencyKey: secondKey }), runtime); assert.equal(second.status, 202); const secondRetry = await body(second); assert.equal(secondRetry.attempt, 3); assert.deepEqual(created, [`pf300-${jobId}-2-7`, `pf300-${jobId}-3-9`])
  assert.equal((await handlePublicApi(request('retry', { idempotencyKey: key }), runtime)).status, 409)
  const secondReplay = await handlePublicApi(request('retry', { idempotencyKey: secondKey }), runtime); assert.equal(secondReplay.status, 202); assert.equal((await body(secondReplay)).attempt, 3); assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts WHERE job_id = ?').get(jobId).count, 3); assert.equal(created.length, 2)
  const failedDispatch = new D1(); seed(failedDispatch, { state: 'FAILED', revision: 6, prior: 'RUNNING' }); failedDispatch.sqlite.prepare('INSERT INTO conversion_execution_plans (job_id, canonical_plan_json, plan_hash, accepted_revision, created_at) VALUES (?, ?, ?, 5, ?)').run(jobId, planJson, planHash, now())
  let creates = 0; const broken = { async create() { creates += 1; throw new Error('network loss') }, async get() { return { async status() { return { status: 'unknown' } } } } }; const brokenEnv = env(failedDispatch, broken)
  assert.equal((await handlePublicApi(request('retry', { idempotencyKey: key }), brokenEnv)).status, 503)
  const dispatchReplay = await handlePublicApi(request('retry', { idempotencyKey: key }), brokenEnv); assert.equal(dispatchReplay.status, 202); assert.equal((await body(dispatchReplay)).attempt, 2)
  assert.equal((await handlePublicApi(request('retry', { idempotencyKey: 'retry-key-0000002' }), brokenEnv)).status, 503)
  assert.equal(creates, 2); assert.equal(failedDispatch.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_attempts WHERE job_id = ?').get(jobId).count, 3)
})
