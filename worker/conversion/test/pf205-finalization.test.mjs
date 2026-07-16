import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const root = new URL('..', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const domainSource = await read('src/domain/pf202.ts')
const domainUrl = `data:text/javascript;base64,${Buffer.from(transpile(domainSource)).toString('base64')}`
const protocolSource = await read('src/execution/protocol.ts')
const protocolUrl = `data:text/javascript;base64,${Buffer.from(transpile(protocolSource.replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const canonicalSource = await read('src/receipt/canonical.ts')
const canonicalUrl = `data:text/javascript;base64,${Buffer.from(transpile(canonicalSource)).toString('base64')}`
const validationSource = await read('src/receipt/validation.ts')
const validationUrl = `data:text/javascript;base64,${Buffer.from(transpile(validationSource.replace("from '../execution/protocol'", `from '${protocolUrl}'`).replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const serviceSource = await read('src/receipt/service.ts')
const serviceUrl = `data:text/javascript;base64,${Buffer.from(transpile(serviceSource.replace("from './canonical'", `from '${canonicalUrl}'`).replace("from './validation'", `from '${validationUrl}'`).replace("from '../execution/protocol'", `from '${protocolUrl}'`))).toString('base64')}`
const repositorySource = await read('src/repository/job-repository.ts')
const repositoryUrl = `data:text/javascript;base64,${Buffer.from(transpile(repositorySource.replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const finalizationSource = await read('src/receipt/finalize.ts')
const finalizationUrl = `data:text/javascript;base64,${Buffer.from(transpile(finalizationSource.replace("from '../repository/job-repository'", `from '${repositoryUrl}'`).replace("from './service'", `from '${serviceUrl}'`))).toString('base64')}`
const cleanupSource = await read('src/receipt/cleanup.ts')
const cleanupUrl = `data:text/javascript;base64,${Buffer.from(transpile(cleanupSource)).toString('base64')}`
const { canonicalJson, canonicalJsonWithSha256, sha256Hex } = await import(canonicalUrl)
const { validateManifest, validateReceipt } = await import(validationUrl)
const { buildFinalizationDocuments, verifyObjectBytes } = await import(serviceUrl)
const { finalizeSucceededAttempt, rollbackFinalization } = await import(finalizationUrl)
const { reconcileJobOrphans } = await import(cleanupUrl)

const jobId = '11111111-1111-4111-8111-111111111111'
const artifact = (id, role, key, hash, driver = 'GeoJSON') => ({ id, role, objectKey: key, mimeType: 'application/geo+json', bytes: 2, sha256: hash, driver, accessPurpose: role === 'input' ? 'upload' : role === 'output' ? 'download' : 'evidence', relation: role === 'input' ? null : 'converted-from-input', expiresAt: '2026-07-18T00:00:00.000Z' })

const id = (character) => `${character.repeat(8)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(12)}`
const hash = (character) => character.repeat(64)

class R2Fake {
  constructor() { this.objects = new Map(); this.puts = []; this.deletes = []; this.pages = [] }
  async get(key) {
    const value = this.objects.get(key)
    return value ? { body: new Response(value).body, size: value.byteLength } : null
  }
  async put(key, value, options) {
    this.puts.push(key)
    if (options?.onlyIf?.etagDoesNotMatch === '*' && this.objects.has(key)) return null
    const bytes = value instanceof ArrayBuffer ? new Uint8Array(value) : new Uint8Array(value)
    this.objects.set(key, new Uint8Array(bytes))
    return { etag: await sha256Hex(bytes) }
  }
  async delete(key) { this.deletes.push(key); this.objects.delete(key) }
  async list({ prefix, cursor }) {
    if (this.pages.length === 0) return { objects: [...this.objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }
    const page = this.pages[cursor === undefined ? 0 : Number(cursor)]
    return page
  }
}

class FinalizationRepositoryFake {
  constructor({ removeResult = false, commitThenThrow = false } = {}) { this.persisted = null; this.removeResult = removeResult; this.commitThenThrow = commitThenThrow; this.removeCalls = [] }
  async recordFinalizationArtifacts(input) {
    if (this.persisted) throw new Error('duplicate finalization')
    this.persisted = input
    if (this.commitThenThrow) throw new Error('response failed after commit')
  }
  async hasExactFinalizationArtifacts(input) {
    if (!this.persisted) return false
    return ['output', 'manifest', 'receipt'].every((role) => {
      const expected = input[role]; const actual = this.persisted[role]
      return expected.id === actual.id && expected.cleanupId === actual.cleanupId && expected.objectKey === actual.objectKey && expected.sha256 === actual.sha256
    })
  }
  async removeFinalizationArtifactsWithCleanup(input) { this.removeCalls.push(input); return this.removeResult }
}

async function finalizationFixture({ inputCleanupDueAt = '2026-07-16T02:00:00.000Z', removeResult = false, commitThenThrow = false } = {}) {
  const inputBytes = new TextEncoder().encode('input-vector')
  const outputBytes = new TextEncoder().encode('output-vector')
  const inputKey = `${jobId}/input/upload`
  const outputKey = `${jobId}/output/attempt-1.geojson`
  const expiresAt = '2026-07-18T00:00:00.000Z'
  const createdAt = '2026-07-16T00:00:00.000Z'
  const [inputSha, outputSha] = await Promise.all([sha256Hex(inputBytes), sha256Hex(outputBytes)])
  const input = { id: id('2'), role: 'input', objectKey: inputKey, mimeType: 'application/geo+json', bytes: inputBytes.byteLength, sha256: inputSha, driver: 'GeoJSON', accessPurpose: 'upload', relation: null, expiresAt }
  const output = { id: id('3'), role: 'output', objectKey: outputKey, mimeType: 'application/geo+json', bytes: outputBytes.byteLength, sha256: outputSha, driver: 'GeoJSON', accessPurpose: 'download', relation: 'pf204:pf-204-v1', expiresAt }
  const lease = { executionLeaseOwnerHash: hash('1'), executionLeaseTokenHash: hash('2'), executionLeaseRevision: 1 }
  const outputRecord = { id: output.id, jobId, capabilityHash: hash('b'), attemptNo: 1, role: 'output', objectKey: output.objectKey, mimeType: output.mimeType, byteCount: output.bytes, sha256: output.sha256, driver: output.driver, accessPurpose: 'download', relation: output.relation, expiresAt, createdAt, cleanupId: id('4'), cleanupReason: 'success_retention', cleanupDueAt: expiresAt, ...lease }
  const manifest = { id: id('5'), cleanupId: id('6'), jobId, capabilityHash: hash('b'), attemptNo: 1, objectKey: `${jobId}/receipt/attempt-1.manifest.json`, expiresAt, createdAt, cleanupReason: 'success_retention', cleanupDueAt: expiresAt, ...lease }
  const receipt = { id: id('7'), cleanupId: id('8'), jobId, capabilityHash: hash('b'), attemptNo: 1, objectKey: `${jobId}/receipt/attempt-1.receipt.json`, expiresAt, createdAt, cleanupReason: 'success_retention', cleanupDueAt: expiresAt, ...lease }
  const context = { jobId, attempt: 1, correlationId: id('9'), input, output, plan: { version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GeoJSON' }] }, operations: [{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }], createdAt, expiresAt, inputCleanupDueAt, inspection: { driver: 'GeoJSON', layers: 1, bands: 0, crsStatus: 'known', axisOrder: 'xy' }, confirmedSourceCrs: 'EPSG:4326', toolchain: { gdal: '3.13.1', proj: '9.4', geos: '3.12', imageDigest: `sha256:${'c'.repeat(64)}`, drivers: ['GeoJSON'], grids: [] }, resources: { durationMs: 1, peakMemoryBytes: 1, peakDiskBytes: 1, retries: 0 }, fidelity: { tier: 'F1', passed: true, metrics: {}, losses: [] } }
  const bucket = new R2Fake(); bucket.objects.set(inputKey, inputBytes); bucket.objects.set(outputKey, outputBytes)
  return { bucket, repository: new FinalizationRepositoryFake({ removeResult, commitThenThrow }), context, output: outputRecord, manifest, receipt, inputKey, outputKey }
}

test('PF-205 canonical JSON is deterministic and contract goldens pass semantic validation', async () => {
  assert.equal(canonicalJson({ z: [true, { b: 2, a: 1 }], a: null }), '{"a":null,"z":[true,{"a":1,"b":2}]}')
  const one = await canonicalJsonWithSha256({ b: 1, a: 2 }); const two = await canonicalJsonWithSha256({ a: 2, b: 1 })
  assert.equal(one.canonical, two.canonical); assert.equal(one.sha256, two.sha256)
  assert.equal(validateManifest(JSON.parse(await read('../../contracts/projectionfinder/examples/artifact-manifest.json'))), true)
  assert.equal(validateReceipt(JSON.parse(await read('../../contracts/projectionfinder/examples/receipt-succeeded-vector.json'))), true)
})

test('PF-205 generates a receipt with a two hour input deadline and rejects fidelity failure', async () => {
  const input = artifact('11111111-1111-4111-8111-111111111112', 'input', `${jobId}/input/upload`, 'a'.repeat(64))
  const output = artifact('11111111-1111-4111-8111-111111111113', 'output', `${jobId}/output/attempt-1.geojson`, 'b'.repeat(64))
  const context = { jobId, attempt: 1, correlationId: '11111111-1111-4111-8111-111111111119', input, output, plan: { version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GeoJSON' }] }, operations: [{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }], createdAt: '2026-07-16T00:00:00.000Z', expiresAt: '2026-07-18T00:00:00.000Z', inputCleanupDueAt: '2026-07-16T02:00:00.000Z', inspection: { driver: 'GeoJSON', layers: 1, bands: 0, crsStatus: 'known', axisOrder: 'xy' }, confirmedSourceCrs: 'EPSG:4326', toolchain: { gdal: '3.13.1', proj: '9.4', geos: '3.12', imageDigest: `sha256:${'c'.repeat(64)}`, drivers: ['GeoJSON'], grids: [] }, resources: { durationMs: 1, peakMemoryBytes: 1, peakDiskBytes: 1, retries: 0 }, fidelity: { tier: 'F1', passed: true, metrics: {}, losses: [] } }
  const finalization = await buildFinalizationDocuments(context)
  assert.equal(finalization.receiptDocument.deletionDueAt, '2026-07-16T02:00:00.000Z')
  assert.equal(validateReceipt({ ...finalization.receiptDocument, fidelity: { ...context.fidelity, passed: false } }), false)
})

test('PF-205 migration blocks incomplete success and makes succeeded evidence immutable', () => {
  const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON')
  const migration = `${requireText('migrations/0001_pf202_job_state_repository.sql')}\n${requireText('migrations/0002_pf205_finalization.sql')}`
  db.exec(migration)
  const now = '2026-07-16T00:00:00.000Z'; const hash = 'a'.repeat(64)
  db.prepare("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'VALIDATING', 0, 1, '[\"convert\"]', ?, ?, '2026-07-19T00:00:00.000Z')").run(jobId, hash, 'b'.repeat(64), 'c'.repeat(64), now, now)
  db.prepare("INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, 'VALIDATING', ?, ?)").run(jobId, '11111111-1111-4111-8111-111111111119', now)
  assert.throws(() => db.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 1, updated_at = '2026-07-16T00:01:00.000Z' WHERE id = ?").run(jobId), /PF205_SUCCESS_REQUIRES_OUTPUT_MANIFEST_RECEIPT/)
  for (const [id, cleanupId, role, key] of [['11111111-1111-4111-8111-111111111112', '21111111-1111-4111-8111-111111111112', 'input', `${jobId}/input/upload`], ['11111111-1111-4111-8111-111111111113', '21111111-1111-4111-8111-111111111113', 'output', `${jobId}/output/a.geojson`], ['11111111-1111-4111-8111-111111111114', '21111111-1111-4111-8111-111111111114', 'manifest', `${jobId}/receipt/a.manifest.json`], ['11111111-1111-4111-8111-111111111115', '21111111-1111-4111-8111-111111111115', 'receipt', `${jobId}/receipt/a.receipt.json`]]) {
    db.prepare('INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES (?, ?, 1, ?, ?, ?, 1, ?, ?, ?, ?, ?)').run(id, jobId, role, key, 'application/json', hash, 'GeoJSON', role === 'input' ? 'upload' : 'evidence', '2026-07-18T00:00:00.000Z', now)
    db.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'success_retention', ?, ?)").run(cleanupId, jobId, id, role === 'input' ? '2026-07-16T02:00:00.000Z' : '2026-07-18T00:00:00.000Z', now)
  }
  db.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 1, updated_at = '2026-07-16T00:01:00.000Z' WHERE id = ?").run(jobId)
  assert.throws(() => db.prepare("DELETE FROM conversion_artifacts WHERE role = 'receipt'").run(), /PF205_EVIDENCE_IMMUTABLE/)
})

test('PF-205 finalization uses conditional immutable writes and exact replay', async () => {
  const fixture = await finalizationFixture()
  const first = await finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture)
  assert.deepEqual(first.createdKeys, [fixture.manifest.objectKey, fixture.receipt.objectKey])
  assert.equal(fixture.bucket.objects.has(fixture.manifest.objectKey), true)
  assert.equal(fixture.bucket.objects.has(fixture.receipt.objectKey), true)

  const replay = await finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture)
  assert.deepEqual(replay.createdKeys, [])
  assert.equal(fixture.bucket.puts.filter((key) => key === fixture.manifest.objectKey).length, 2)
  assert.equal(fixture.bucket.puts.filter((key) => key === fixture.receipt.objectKey).length, 2)
})

test('PF-205 reconciles a D1 commit observed as a failed response before terminal rollback', async () => {
  const fixture = await finalizationFixture({ commitThenThrow: true, removeResult: false })
  const finalization = await finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture)
  assert.equal(finalization.recordOwnership, 'unknown')
  assert.equal(finalization.createdRecords, false)
  assert.deepEqual(finalization.createdKeys, [])
  assert.ok(fixture.repository.persisted)
  fixture.bucket.objects.set(fixture.manifest.objectKey, new TextEncoder().encode('tampered after commit'))

  // The terminal fence lost the race to cancellation/tamper. Because the D1
  // rows are still the ownership authority, their evidence must remain.
  await rollbackFinalization(fixture.bucket, fixture.repository, {
    jobId, capabilityHash: hash('b'), attemptNo: 1,
    artifacts: [
      { id: fixture.output.id, cleanupId: fixture.output.cleanupId, objectKey: fixture.output.objectKey, role: 'output' },
      { id: fixture.manifest.id, cleanupId: fixture.manifest.cleanupId, objectKey: fixture.manifest.objectKey, role: 'manifest' },
      { id: fixture.receipt.id, cleanupId: fixture.receipt.cleanupId, objectKey: fixture.receipt.objectKey, role: 'receipt' },
    ],
    createdKeys: finalization.createdKeys, removeRecords: finalization.createdRecords,
  })
  assert.deepEqual(fixture.bucket.deletes, [])
  assert.deepEqual(fixture.repository.removeCalls, [])
  assert.equal(fixture.bucket.objects.has(fixture.manifest.objectKey), true)
  assert.equal(fixture.bucket.objects.has(fixture.receipt.objectKey), true)
})

test('PF-205 preserves a concurrent exact finalizer when duplicate D1 response ownership is unknown', async () => {
  const winner = await finalizationFixture()
  await finalizeSucceededAttempt(winner.bucket, winner.repository, winner)

  // The contender has its own R2 writes but observes the winner's exact D1
  // rows after its duplicate insert response. It must not roll either side
  // back while the winner can still advance the terminal state.
  const contender = await finalizationFixture({ removeResult: true })
  contender.repository.persisted = winner.repository.persisted
  const finalization = await finalizeSucceededAttempt(contender.bucket, contender.repository, contender)
  assert.equal(finalization.recordOwnership, 'unknown')
  assert.deepEqual(finalization.createdKeys, [])
  await rollbackFinalization(contender.bucket, contender.repository, {
    jobId, capabilityHash: hash('b'), attemptNo: 1,
    artifacts: [
      { id: contender.output.id, cleanupId: contender.output.cleanupId, objectKey: contender.output.objectKey, role: 'output' },
      { id: contender.manifest.id, cleanupId: contender.manifest.cleanupId, objectKey: contender.manifest.objectKey, role: 'manifest' },
      { id: contender.receipt.id, cleanupId: contender.receipt.cleanupId, objectKey: contender.receipt.objectKey, role: 'receipt' },
    ],
    createdKeys: finalization.createdKeys, removeRecords: finalization.createdRecords,
  })
  assert.deepEqual(contender.bucket.deletes, [])
  assert.deepEqual(contender.repository.removeCalls, [])
  assert.equal(contender.bucket.objects.has(contender.manifest.objectKey), true)
  assert.equal(contender.bucket.objects.has(contender.receipt.objectKey), true)
  assert.equal(contender.repository.persisted, winner.repository.persisted)
})

test('PF-205 rejects an immutable-write conflict when an existing evidence object differs', async () => {
  const fixture = await finalizationFixture()
  fixture.bucket.objects.set(fixture.manifest.objectKey, new TextEncoder().encode('different canonical bytes'))
  await assert.rejects(finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture), /PF205_FINALIZATION_CONFLICT/)
  assert.equal(fixture.bucket.objects.has(fixture.receipt.objectKey), false)
  assert.deepEqual(fixture.bucket.deletes, [])
  assert.equal(fixture.repository.removeCalls.length, 0)
})

test('PF-205 post-write evidence tamper fails the terminal exact-bytes fence and rolls back owned evidence', async () => {
  const fixture = await finalizationFixture({ removeResult: true })
  const finalization = await finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture)
  assert.equal(await verifyObjectBytes(await fixture.bucket.get(finalization.manifest.objectKey), { bytes: finalization.manifest.byteCount, sha256: finalization.manifest.sha256 }), true)
  fixture.bucket.objects.set(finalization.manifest.objectKey, new TextEncoder().encode('tampered after write'))
  assert.equal(await verifyObjectBytes(await fixture.bucket.get(finalization.manifest.objectKey), { bytes: finalization.manifest.byteCount, sha256: finalization.manifest.sha256 }), false)
  await rollbackFinalization(fixture.bucket, fixture.repository, {
    jobId, capabilityHash: hash('b'), attemptNo: 1,
    artifacts: [
      { id: fixture.output.id, cleanupId: fixture.output.cleanupId, objectKey: fixture.output.objectKey, role: 'output' },
      { id: fixture.manifest.id, cleanupId: fixture.manifest.cleanupId, objectKey: fixture.manifest.objectKey, role: 'manifest' },
      { id: fixture.receipt.id, cleanupId: fixture.receipt.cleanupId, objectKey: fixture.receipt.objectKey, role: 'receipt' },
    ],
    createdKeys: finalization.createdKeys, removeRecords: true,
  })
  assert.deepEqual(fixture.bucket.deletes, [fixture.manifest.objectKey, fixture.receipt.objectKey])
  assert.equal(fixture.bucket.objects.has(fixture.outputKey), true)
})

test('PF-205 finalization refuses an input cleanup deadline beyond two hours before writing evidence', async () => {
  const fixture = await finalizationFixture({ inputCleanupDueAt: '2026-07-16T02:00:00.001Z' })
  await assert.rejects(finalizeSucceededAttempt(fixture.bucket, fixture.repository, fixture), /PF205_INPUT_CLEANUP_DEADLINE_DENIED/)
  assert.deepEqual(fixture.bucket.puts, [])
  assert.equal(fixture.repository.persisted, null)
})

test('PF-205 rollback respects the ownership fence and deletes only owned created keys', async () => {
  const terminal = await finalizationFixture({ removeResult: false })
  const foreignKey = `${jobId}/receipt/foreign.receipt.json`
  for (const key of [terminal.outputKey, terminal.manifest.objectKey, terminal.receipt.objectKey, foreignKey]) terminal.bucket.objects.set(key, new Uint8Array([1]))
  const rollbackInput = {
    jobId, capabilityHash: hash('b'), attemptNo: 1,
    artifacts: [
      { id: terminal.output.id, cleanupId: terminal.output.cleanupId, objectKey: terminal.output.objectKey, role: 'output' },
      { id: terminal.manifest.id, cleanupId: terminal.manifest.cleanupId, objectKey: terminal.manifest.objectKey, role: 'manifest' },
      { id: terminal.receipt.id, cleanupId: terminal.receipt.cleanupId, objectKey: terminal.receipt.objectKey, role: 'receipt' },
    ],
    createdKeys: [terminal.output.objectKey, terminal.manifest.objectKey, terminal.receipt.objectKey],
  }
  await rollbackFinalization(terminal.bucket, terminal.repository, { ...rollbackInput, removeRecords: true })
  assert.deepEqual(terminal.bucket.deletes, [])

  const owner = await finalizationFixture({ removeResult: true })
  for (const key of [owner.outputKey, owner.manifest.objectKey, owner.receipt.objectKey, foreignKey]) owner.bucket.objects.set(key, new Uint8Array([1]))
  await rollbackFinalization(owner.bucket, owner.repository, { ...rollbackInput, removeRecords: true })
  assert.deepEqual(owner.bucket.deletes, [owner.outputKey, owner.manifest.objectKey, owner.receipt.objectKey])
  assert.equal(owner.bucket.objects.has(foreignKey), true)
})

test('PF-205 orphan reconciliation paginates and reports both deleted orphans and missing active keys', async () => {
  const orphanJob = id('a'); const foreignJob = id('b')
  const active = `${orphanJob}/output/attempt-1.geojson`; const missing = `${orphanJob}/receipt/attempt-1.receipt.json`
  const orphanOne = `${orphanJob}/preview/orphan-one`; const orphanTwo = `${orphanJob}/output/orphan-two`
  const bucket = new R2Fake()
  for (const key of [active, orphanOne, orphanTwo, `${foreignJob}/output/foreign`]) bucket.objects.set(key, new Uint8Array([1]))
  bucket.pages = [
    { objects: [{ key: active }, { key: orphanOne }, { key: `${foreignJob}/output/foreign` }], truncated: true, cursor: '1' },
    { objects: [{ key: orphanTwo }], truncated: false },
  ]
  const result = await reconcileJobOrphans(bucket, { listActiveArtifactKeysForJob: async (job) => { assert.equal(job, orphanJob); return [active, missing] } }, orphanJob)
  assert.deepEqual(result.deleted, [orphanOne, orphanTwo])
  assert.deepEqual(result.missing, [missing])
  assert.deepEqual(bucket.deletes, [orphanOne, orphanTwo])
  assert.equal(bucket.objects.has(`${foreignJob}/output/foreign`), true)
})

test('PF-205 migration succeeds only when all evidence and cleanup metadata are present', () => {
  const db = new DatabaseSync(':memory:'); db.exec('PRAGMA foreign_keys = ON')
  db.exec(`${requireText('migrations/0001_pf202_job_state_repository.sql')}\n${requireText('migrations/0002_pf205_finalization.sql')}`)
  const now = '2026-07-16T00:00:00.000Z'; const late = '2026-07-16T03:00:00.000Z'; const migrationJob = id('c')
  db.prepare("INSERT INTO conversion_jobs (id, capability_hash, idempotency_hash, request_hash, state, revision, current_attempt, operation_summary_json, created_at, updated_at, expires_at) VALUES (?, ?, ?, ?, 'VALIDATING', 0, 1, '[\"convert\"]', ?, ?, '2026-07-19T00:00:00.000Z')").run(migrationJob, hash('d'), hash('e'), hash('f'), now, now)
  db.prepare('INSERT INTO conversion_job_attempts (job_id, attempt_no, state, correlation_id, created_at) VALUES (?, 1, \'VALIDATING\', ?, ?)').run(migrationJob, id('d'), now)
  const artifactRows = [
    [id('e'), 'input', `${migrationJob}/input/upload`, 'upload', '2026-07-16T03:00:00.000Z'],
    [id('f'), 'output', `${migrationJob}/output/attempt-1.geojson`, 'download', '2026-07-18T00:00:00.000Z'],
    [id('1'), 'manifest', `${migrationJob}/receipt/attempt-1.manifest.json`, 'evidence', '2026-07-18T00:00:00.000Z'],
    [id('2'), 'receipt', `${migrationJob}/receipt/attempt-1.receipt.json`, 'evidence', '2026-07-18T00:00:00.000Z'],
  ]
  for (const [artifactId, role, key, purpose, dueAt] of artifactRows) {
    db.prepare('INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, expires_at, created_at) VALUES (?, ?, 1, ?, ?, ?, 1, ?, ?, ?, ?, ?)').run(artifactId, migrationJob, role, key, 'application/json', hash('a'), 'GeoJSON', purpose, '2026-07-18T00:00:00.000Z', now)
    db.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'success_retention', ?, ?)").run(id(role === 'input' ? '3' : role === 'output' ? '4' : role === 'manifest' ? '5' : '6'), migrationJob, artifactId, dueAt, now)
  }
  assert.throws(() => db.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 1, updated_at = '2026-07-16T00:01:00.000Z' WHERE id = ?").run(migrationJob), /PF205_SUCCESS_REQUIRES_INPUT_CLEANUP_DEADLINE/)
  db.prepare('UPDATE conversion_cleanup_obligations SET due_at = ? WHERE job_id = ? AND artifact_id = (SELECT id FROM conversion_artifacts WHERE job_id = ? AND role = \'input\')').run('2026-07-16T02:00:00.000Z', migrationJob, migrationJob)
  db.prepare("UPDATE conversion_jobs SET previous_state = state, state = 'SUCCEEDED', revision = 1, updated_at = '2026-07-16T00:01:00.000Z' WHERE id = ?").run(migrationJob)
  assert.equal(db.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(migrationJob).state, 'SUCCEEDED')
})

function requireText(path) { return globalThis.__pf205Files?.[path] ?? '' }
globalThis.__pf205Files = {
  'migrations/0001_pf202_job_state_repository.sql': await read('migrations/0001_pf202_job_state_repository.sql'),
  'migrations/0002_pf205_finalization.sql': await read('migrations/0002_pf205_finalization.sql'),
}
