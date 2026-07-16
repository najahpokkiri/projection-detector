import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/repository/job-repository.ts', import.meta.url), 'utf8')
const domain = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const migration = await readFile(new URL('../migrations/0001_pf202_job_state_repository.sql', import.meta.url), 'utf8')
const workflowSource = await readFile(new URL('../src/index.ts', import.meta.url), 'utf8')
const domainUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(domain, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`
const repositoryUrl = `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source.replaceAll("'../domain/pf202'", `'${domainUrl}'`), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString('base64')}`
const { ConversionJobRepository, RepositoryConflict } = await import(repositoryUrl)
const hash = (character) => character.repeat(64)
const jobId = '11111111-1111-1111-1111-111111111111'; const capabilityHash = hash('b'); const at = '2026-07-16T00:00:00.000Z'

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null }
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
  return { db, repository }
}
async function leaseAndRun(repository) {
  const lease = await repository.acquireExecutionLease({ jobId, capabilityHash, attemptNo: 1, expectedLeaseRevision: 0, ownerHash: hash('1'), tokenHash: hash('2'), acquiredAt: '2026-07-16T00:06:00.000Z', expiresAt: '2026-07-16T00:10:00.000Z' })
  const workflow = { actor: 'workflow', executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: lease }
  await repository.transition(transition(5, 'QUEUED', 'RUNNING', '9', 'workflow', workflow)); return { lease, workflow }
}
const output = (workflow) => ({ id: id('a'), jobId, capabilityHash, attemptNo: 1, role: 'output', objectKey: `${jobId}/output/attempt-1.geojson`, mimeType: 'application/geo+json', byteCount: 2, sha256: hash('e'), driver: 'GeoJSON', accessPurpose: 'download', relation: 'pf204:pf-204-v1', expiresAt: '2026-07-19T00:00:00.000Z', createdAt: '2026-07-16T00:07:00.000Z', cleanupId: id('b'), cleanupReason: 'success_retention', cleanupDueAt: '2026-07-19T00:00:00.000Z', ...workflow })

test('PF-204 orchestration uses the canonical current attempt and a replay-safe lease/output artifact', async () => {
  const { db, repository } = await queued()
  assert.deepEqual(await repository.loadCurrentExecutionInput(jobId, capabilityHash, '2026-07-16T00:05:30.000Z'), { jobId, artifactId: id('8'), objectKey: `${jobId}/input/upload`, mimeType: 'application/geo+json', bytes: 1, sha256: hash('a') })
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
