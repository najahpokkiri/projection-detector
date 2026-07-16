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

const migrations = await Promise.all(['0001_pf202_job_state_repository.sql', '0002_pf205_finalization.sql', '0003_pf300_public_job_api.sql']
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
