import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/repository/job-repository.ts', import.meta.url), 'utf8')
const domain = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const migration = await readFile(new URL('../migrations/0001_pf202_job_state_repository.sql', import.meta.url), 'utf8')
const domainJs = ts.transpileModule(domain, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const domainUrl = `data:text/javascript;base64,${Buffer.from(domainJs).toString('base64')}`
const repositoryJs = ts.transpileModule(source.replaceAll("'../domain/pf202'", `'${domainUrl}'`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { ConversionJobRepository, RepositoryConflict } = await import(`data:text/javascript;base64,${Buffer.from(repositoryJs).toString('base64')}`)

const hash = (char) => char.repeat(64)
const at = '2026-07-16T00:00:00.000Z'
const later = '2026-07-16T00:01:00.000Z'

class D1Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null }
  async run() { const result = this.db.sqlite.prepare(this.sql).run(...this.values); return { success: true, meta: { changes: Number(result.changes) } } }
}

class SQLiteD1 {
  constructor() {
    this.sqlite = new DatabaseSync(':memory:')
    this.sqlite.exec('PRAGMA foreign_keys = ON')
    this.sqlite.exec(migration)
  }
  prepare(sql) { return new D1Statement(this, sql) }
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE')
    try {
      const results = []
      for (const statement of statements) results.push(await statement.run())
      this.sqlite.exec('COMMIT')
      return results
    } catch (error) {
      this.sqlite.exec('ROLLBACK')
      throw error
    }
  }
}

const create = async (repository, id = '11111111-1111-1111-1111-111111111111', overrides = {}) => repository.createJob({
  id,
  capabilityHash: hash('b'),
  idempotencyHash: hash('c'),
  requestHash: hash('9'),
  operationSummary: ['convert'],
  correlationId: '22222222-2222-2222-2222-222222222222',
  createdAt: at,
  expiresAt: '2026-07-19T00:00:00.000Z',
  ...overrides,
})

const transition = (overrides = {}) => ({
  id: '33333333-3333-3333-3333-333333333333',
  jobId: '11111111-1111-1111-1111-111111111111',
  capabilityHash: hash('b'),
  expectedRevision: 0,
  attemptNo: 1,
  from: 'CREATED',
  to: 'UPLOADING',
  transitionKeyHash: hash('d'),
  requestHash: hash('0'),
  actor: 'api',
  occurredAt: later,
  ...overrides,
})

test('PF-202 enforces one owner capability, expiry, and exact create/transition replay', async () => {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db)
  const first = await create(repository)
  assert.equal((await create(repository)).id, first.id)
  await assert.rejects(create(repository, '99999999-9999-9999-9999-999999999999', { requestHash: hash('8') }), RepositoryConflict)
  await assert.rejects(create(repository, '99999999-9999-9999-9999-999999999999', { capabilityHash: hash('8'), idempotencyHash: hash('7'), requestHash: hash('6'), operationSummary: ['bogus'] }), RepositoryConflict)
  assert.equal(await repository.getOwnedJob(first.id, hash('e'), later), null)
  assert.equal(await repository.getOwnedJob(first.id, hash('b'), '2026-07-19T00:00:00.000Z'), null)
  const uploading = await repository.transition(transition())
  assert.deepEqual({ state: uploading.state, revision: uploading.revision }, { state: 'UPLOADING', revision: 1 })
  assert.equal((await repository.transition(transition({ id: '44444444-4444-4444-4444-444444444444' }))).revision, 1)
  await assert.rejects(repository.transition(transition({ id: '44444444-4444-4444-4444-444444444444', requestHash: hash('1') })), RepositoryConflict)
  await assert.rejects(repository.transition(transition({
    id: '55555555-5555-5555-5555-555555555555', expectedRevision: 1, from: 'UPLOADING', to: 'EXPIRED',
    transitionKeyHash: hash('5'), actor: 'cleanup', occurredAt: '2026-07-19T00:00:00.000Z',
  })), RepositoryConflict)
  await repository.transition(transition({
    id: '55555555-5555-5555-5555-555555555555', expectedRevision: 1, from: 'UPLOADING', to: 'READY',
    transitionKeyHash: hash('5'), requestHash: hash('5'), occurredAt: '2026-07-16T00:02:00.000Z',
  }))
  await repository.transition(transition({
    id: '66666666-6666-6666-6666-666666666666', expectedRevision: 2, from: 'READY', to: 'FAILED',
    transitionKeyHash: hash('6'), requestHash: hash('6'), occurredAt: '2026-07-16T00:03:00.000Z',
  }))
  const delayedReplay = await repository.transition(transition({ id: '77777777-7777-7777-7777-777777777777' }))
  assert.deepEqual({ state: delayedReplay.state, revision: delayedReplay.revision, updatedAt: delayedReplay.updated_at }, { state: 'UPLOADING', revision: 1, updatedAt: later })
  await assert.rejects(repository.transition(transition({
    id: '33333333-3333-3333-3333-333333333333', expectedRevision: 3, from: 'FAILED', to: 'EXPIRED',
    transitionKeyHash: hash('7'), requestHash: hash('7'), actor: 'cleanup', occurredAt: '2026-07-19T00:00:00.000Z',
  })), RepositoryConflict)
  assert.equal(db.sqlite.prepare('SELECT state, capability_hash FROM conversion_jobs WHERE id = ?').get(first.id).state, 'FAILED')
  assert.equal(db.sqlite.prepare('SELECT capability_hash FROM conversion_jobs WHERE id = ?').get(first.id).capability_hash, hash('b'))
  await repository.transition(transition({
    id: '88888888-8888-8888-8888-888888888888', expectedRevision: 3, from: 'FAILED', to: 'EXPIRED',
    transitionKeyHash: hash('8'), requestHash: hash('8'), actor: 'cleanup', occurredAt: '2026-07-19T00:00:00.000Z',
  }))
  assert.equal(db.sqlite.prepare('SELECT capability_hash FROM conversion_jobs WHERE id = ?').get(first.id).capability_hash, null)
  assert.equal(await repository.getOwnedJob(first.id, hash('b'), '2026-07-19T00:00:00.000Z'), null)
})

test('PF-202 PF-203 authority read returns only one current, live, canonical input artifact', async () => {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db); const jobId = '11111111-1111-1111-1111-111111111111'
  await create(repository)
  await repository.transition(transition())
  await repository.transition(transition({ id: '44444444-4444-4444-4444-444444444444', expectedRevision: 1, from: 'UPLOADING', to: 'READY', transitionKeyHash: hash('4'), requestHash: hash('4'), occurredAt: '2026-07-16T00:02:00.000Z' }))
  const insert = db.sqlite.prepare(`INSERT INTO conversion_artifacts (id,job_id,attempt_no,role,object_key,mime_type,byte_count,sha256,driver,access_purpose,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
  insert.run('55555555-5555-5555-5555-555555555555', jobId, 1, 'input', `${jobId}/input/upload`, 'application/geo+json', 2, hash('a'), 'GeoJSON', 'upload', '2026-07-19T00:00:00.000Z', '2026-07-16T00:02:00.000Z')
  db.sqlite.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'success_retention', ?, ?)").run('66666666-6666-6666-6666-666666666666', jobId, '55555555-5555-5555-5555-555555555555', '2026-07-16T02:00:00.000Z', '2026-07-16T00:02:00.000Z')
  assert.deepEqual(await repository.loadCurrentInspectionInput(jobId, hash('b'), '2026-07-16T00:03:00.000Z'), { jobId, artifactId: '55555555-5555-5555-5555-555555555555', objectKey: `${jobId}/input/upload`, mimeType: 'application/geo+json', bytes: 2, sha256: hash('a'), driver: 'GeoJSON', correlationId: '22222222-2222-2222-2222-222222222222', cleanupDueAt: '2026-07-16T02:00:00.000Z' })
  assert.equal(await repository.loadCurrentInspectionInput(jobId, hash('c'), '2026-07-16T00:03:00.000Z'), null)
  db.sqlite.prepare(`UPDATE conversion_artifacts SET expires_at = ? WHERE job_id = ?`).run('2026-07-16T00:02:00.000Z', jobId)
  assert.equal(await repository.loadCurrentInspectionInput(jobId, hash('b'), '2026-07-16T00:03:00.000Z'), null)
  db.sqlite.prepare(`UPDATE conversion_artifacts SET expires_at = ? WHERE job_id = ?`).run('2026-07-19T00:00:00.000Z', jobId)
  db.sqlite.prepare(`UPDATE conversion_artifacts SET role = 'sidecar', object_key = ? WHERE job_id = ?`).run(`${jobId}/preview/not-input`, jobId)
  assert.equal(await repository.loadCurrentInspectionInput(jobId, hash('b'), '2026-07-16T00:03:00.000Z'), null)
  db.sqlite.prepare(`UPDATE conversion_jobs SET expires_at = ? WHERE id = ?`).run('2026-07-16T00:02:00.000Z', jobId)
  assert.equal(await repository.loadCurrentInspectionInput(jobId, hash('b'), '2026-07-16T00:03:00.000Z'), null)
})

test('PF-202 rejects illegal and concurrent stale compare-and-swap transitions', async () => {
  const repository = new ConversionJobRepository(new SQLiteD1())
  await create(repository)
  await assert.rejects(repository.transition(transition({ to: 'SUCCEEDED', transitionKeyHash: hash('e') })), RepositoryConflict)
  const results = await Promise.allSettled([
    repository.transition(transition({ transitionKeyHash: hash('f') })),
    repository.transition(transition({ transitionKeyHash: hash('1') })),
  ])
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1)
  assert.equal(results.filter((result) => result.status === 'rejected').length, 1)
})

test('PF-202 retry creates one linked attempt without mutating the failed attempt', async () => {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db); await create(repository)
  await repository.transition(transition())
  await repository.transition(transition({ id: '44444444-4444-4444-4444-444444444444', expectedRevision: 1, from: 'UPLOADING', to: 'READY', transitionKeyHash: hash('4'), requestHash: hash('4'), occurredAt: '2026-07-16T00:02:00.000Z' }))
  await repository.transition(transition({ id: '55555555-5555-5555-5555-555555555555', expectedRevision: 2, from: 'READY', to: 'FAILED', transitionKeyHash: hash('5'), requestHash: hash('5'), occurredAt: '2026-07-16T00:03:00.000Z' }))
  const retry = { id: '77777777-7777-7777-7777-777777777777', jobId: '11111111-1111-1111-1111-111111111111', capabilityHash: hash('b'), expectedRevision: 3, previousAttemptNo: 1, correlationId: '88888888-8888-8888-8888-888888888888', transitionKeyHash: hash('7'), requestHash: hash('8'), occurredAt: '2026-07-16T00:04:00.000Z' }
  const retried = await repository.retry(retry)
  assert.deepEqual({ state: retried.state, revision: retried.revision, attempt: retried.current_attempt }, { state: 'QUEUED', revision: 4, attempt: 2 })
  assert.equal((await repository.retry(retry)).current_attempt, 2)
  assert.deepEqual(db.sqlite.prepare('SELECT attempt_no, state FROM conversion_job_attempts WHERE job_id = ? ORDER BY attempt_no').all(retried.id).map((row) => ({ ...row })), [
    { attempt_no: 1, state: 'FAILED' },
    { attempt_no: 2, state: 'QUEUED' },
  ])
})

test('PF-202 retry cannot succeed from a prior attempt output and accepts only a leased current-attempt output', async () => {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db); await create(repository)
  const step = async (expectedRevision, from, to, idChar, keyChar, occurredAt, attemptNo = 1, extra = {}) => repository.transition(transition({
    id: `${idChar.repeat(8)}-${idChar.repeat(4)}-${idChar.repeat(4)}-${idChar.repeat(4)}-${idChar.repeat(12)}`,
    expectedRevision, attemptNo, from, to, transitionKeyHash: hash(keyChar), requestHash: hash(keyChar), occurredAt, ...extra,
  }))
  await step(0, 'CREATED', 'UPLOADING', '3', 'd', '2026-07-16T00:01:00.000Z')
  await step(1, 'UPLOADING', 'READY', '4', 'e', '2026-07-16T00:02:00.000Z')
  await step(2, 'READY', 'INSPECTING', '5', 'f', '2026-07-16T00:03:00.000Z')
  await step(3, 'INSPECTING', 'NEEDS_CONFIRMATION', '6', '1', '2026-07-16T00:04:00.000Z')
  await step(4, 'NEEDS_CONFIRMATION', 'QUEUED', '7', '2', '2026-07-16T00:05:00.000Z')
  const lease1 = await repository.acquireExecutionLease({ jobId: '11111111-1111-1111-1111-111111111111', capabilityHash: hash('b'), attemptNo: 1, expectedLeaseRevision: 0, ownerHash: hash('1'), tokenHash: hash('2'), acquiredAt: '2026-07-16T00:05:30.000Z', expiresAt: '2026-07-16T00:07:30.000Z' })
  const renewedLease1 = await repository.acquireExecutionLease({ jobId: '11111111-1111-1111-1111-111111111111', capabilityHash: hash('b'), attemptNo: 1, expectedLeaseRevision: lease1, ownerHash: hash('1'), tokenHash: hash('2'), acquiredAt: '2026-07-16T00:05:45.000Z', expiresAt: '2026-07-16T00:07:30.000Z' })
  await assert.rejects(step(5, 'QUEUED', 'RUNNING', '8', '3', '2026-07-16T00:06:00.000Z', 1, { actor: 'system' }), RepositoryConflict)
  await assert.rejects(step(5, 'QUEUED', 'RUNNING', '8', '3', '2026-07-16T00:06:00.000Z', 1, { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('3'), executionLeaseRevision: renewedLease1 }), RepositoryConflict)
  await assert.rejects(step(5, 'QUEUED', 'RUNNING', '8', '3', '2026-07-16T00:06:00.000Z', 1, { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: lease1 }), RepositoryConflict)
  await step(5, 'QUEUED', 'RUNNING', '8', '3', '2026-07-16T00:06:00.000Z', 1, { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: renewedLease1 })
  const artifact = {
    id: '66666666-6666-6666-6666-666666666666', jobId: '11111111-1111-1111-1111-111111111111', capabilityHash: hash('b'),
    attemptNo: 1, role: 'output', objectKey: '11111111-1111-1111-1111-111111111111/output/attempt-1.gpkg',
    mimeType: 'application/geopackage+sqlite3', byteCount: 1, sha256: hash('a'), driver: 'GPKG', accessPurpose: 'download',
    expiresAt: '2026-07-19T00:00:00.000Z', createdAt: '2026-07-16T00:06:30.000Z', cleanupId: '77777777-7777-7777-7777-777777777777',
    cleanupReason: 'success_retention', cleanupDueAt: '2026-07-19T00:00:00.000Z', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: renewedLease1,
  }
  await repository.recordArtifactWithCleanup(artifact)
  await assert.rejects(repository.recordArtifactWithCleanup({
    ...artifact, id: '88888888-8888-8888-8888-888888888888', cleanupId: '99999999-9999-9999-9999-999999999999',
    objectKey: `${artifact.jobId}/output/stale.gpkg`, sha256: hash('2'), createdAt: '2026-07-16T00:07:30.000Z',
  }), RepositoryConflict)
  await step(6, 'RUNNING', 'FAILED', '9', '4', '2026-07-16T00:07:00.000Z', 1, { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: renewedLease1 })
  const retry2 = {
    id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', jobId: artifact.jobId, capabilityHash: hash('b'), expectedRevision: 7,
    previousAttemptNo: 1, correlationId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', transitionKeyHash: hash('5'), requestHash: hash('5'), occurredAt: '2026-07-16T00:08:00.000Z',
  }
  await repository.retry(retry2)
  const lease2 = await repository.acquireExecutionLease({ jobId: artifact.jobId, capabilityHash: hash('b'), attemptNo: 2, expectedLeaseRevision: 0, ownerHash: hash('5'), tokenHash: hash('6'), acquiredAt: '2026-07-16T00:08:30.000Z', expiresAt: '2026-07-16T00:12:00.000Z' })
  const workflow2 = { actor: 'workflow', executionLeaseOwnerHash: hash('5'), executionLeaseTokenHash: hash('6'), executionLeaseRevision: lease2 }
  await step(8, 'QUEUED', 'RUNNING', 'c', '6', '2026-07-16T00:09:00.000Z', 2, workflow2)
  assert.deepEqual(await repository.retry(retry2).then((job) => ({ state: job.state, revision: job.revision })), { state: 'QUEUED', revision: 8 })
  await step(9, 'RUNNING', 'VALIDATING', 'd', '7', '2026-07-16T00:10:00.000Z', 2, workflow2)
  await assert.rejects(step(10, 'VALIDATING', 'SUCCEEDED', 'e', '8', '2026-07-16T00:11:00.000Z', 2, workflow2), RepositoryConflict)
})

test('PF-202 fences artifacts by state/lease and makes cleanup claim replay safe', async () => {
  const db = new SQLiteD1(); const repository = new ConversionJobRepository(db); await create(repository)
  const common = { jobId: '11111111-1111-1111-1111-111111111111', capabilityHash: hash('b'), attemptNo: 1, objectKey: '11111111-1111-1111-1111-111111111111/input/source.zip', mimeType: 'application/zip', byteCount: 1, sha256: hash('a'), driver: 'ESRI Shapefile', accessPurpose: 'upload', expiresAt: '2026-07-19T00:00:00.000Z', createdAt: at, cleanupReason: 'success_retention', cleanupDueAt: at }
  await assert.rejects(repository.recordArtifactWithCleanup({ ...common, id: '33333333-3333-3333-3333-333333333333', cleanupId: '44444444-4444-4444-4444-444444444444', role: 'input', objectKey: `${common.jobId}/output/wrong-prefix.zip` }), RepositoryConflict)
  await repository.recordArtifactWithCleanup({ ...common, id: '55555555-5555-5555-5555-555555555555', cleanupId: '66666666-6666-6666-6666-666666666666', role: 'input' })
  await assert.rejects(repository.recordArtifactWithCleanup({ ...common, id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', cleanupId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', role: 'output', objectKey: `${common.jobId}/output/result.gpkg`, accessPurpose: 'download', executionLeaseOwnerHash: hash('4') }))

  const claim = await repository.claimNextCleanup(hash('2'), hash('3'), later, '2026-07-16T00:02:00.000Z')
  assert.equal((await repository.claimNextCleanup(hash('2'), hash('3'), later, '2026-07-16T00:02:00.000Z')).id, claim.id)
  assert.equal(await repository.completeCleanup(claim.id, hash('2'), hash('4'), claim.claim_revision, later), false)
  assert.equal(await repository.completeCleanup(claim.id, hash('2'), hash('3'), claim.claim_revision, '2026-07-16T00:02:00.000Z'), false)
  const takeover = await repository.claimNextCleanup(hash('4'), hash('5'), '2026-07-16T00:02:00.000Z', '2026-07-16T00:03:00.000Z')
  assert.equal(takeover.claim_revision, claim.claim_revision + 1)
  assert.equal(await repository.completeCleanup(claim.id, hash('2'), hash('3'), claim.claim_revision, '2026-07-16T00:02:30.000Z'), false)
  assert.equal(await repository.completeCleanup(takeover.id, hash('4'), hash('5'), takeover.claim_revision, '2026-07-16T00:02:30.000Z'), true)
})
