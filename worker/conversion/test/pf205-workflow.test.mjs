import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import ts from 'typescript'

const root = new URL('..', import.meta.url)
const read = (path) => readFile(new URL(path, root), 'utf8')
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText

const domainUrl = `data:text/javascript;base64,${Buffer.from(transpile(await read('src/domain/pf202.ts'))).toString('base64')}`
const protocolUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/execution/protocol.ts')).replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const canonicalUrl = `data:text/javascript;base64,${Buffer.from(transpile(await read('src/receipt/canonical.ts'))).toString('base64')}`
const validationUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/receipt/validation.ts'))
  .replace("from '../execution/protocol'", `from '${protocolUrl}'`)
  .replace("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const serviceUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/receipt/service.ts'))
  .replace("from './canonical'", `from '${canonicalUrl}'`)
  .replace("from './validation'", `from '${validationUrl}'`)
  .replace("from '../execution/protocol'", `from '${protocolUrl}'`))).toString('base64')}`
const repositoryUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/repository/job-repository.ts'))
  .replaceAll("from '../domain/pf202'", `from '${domainUrl}'`))).toString('base64')}`
const finalizationUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/receipt/finalize.ts'))
  .replace("from '../repository/job-repository'", `from '${repositoryUrl}'`)
  .replace("from './service'", `from '${serviceUrl}'`))).toString('base64')}`
const executionUrl = `data:text/javascript;base64,${Buffer.from(transpile((await read('src/execution/service.ts'))
  .replace("from './protocol'", `from '${protocolUrl}'`))).toString('base64')}`
const containersUrl = `data:text/javascript;base64,${Buffer.from('export class Container {}').toString('base64')}`
const workersUrl = `data:text/javascript;base64,${Buffer.from('export class WorkflowEntrypoint { constructor(env) { this.env = env } }').toString('base64')}`
const workflowSource = await read('src/index.ts')
const workflowUrl = `data:text/javascript;base64,${Buffer.from(transpile(workflowSource
  .replace("from '@cloudflare/containers'", `from '${containersUrl}'`)
  .replace("from 'cloudflare:workers'", `from '${workersUrl}'`)
  .replace("from './execution/protocol'", `from '${protocolUrl}'`)
  .replace("from './execution/service'", `from '${executionUrl}'`)
  .replace("from './repository/job-repository'", `from '${repositoryUrl}'`)
  .replace("from './receipt/finalize'", `from '${finalizationUrl}'`)
  .replace("from './receipt/service'", `from '${serviceUrl}'`)
  .replace(/export \{ inspectPrivateArtifact, inspectionCapabilities \} from '.\/inspection\/service'\n/, '')
  .replace(/export \{ PF204_LIMITS, PF204_PROTOCOL_VERSION, validateExecutionPlan \} from '.\/execution\/protocol'\n/, '')
  .replace(/export \{ canonicalJson, canonicalJsonWithSha256 \} from '.\/receipt\/canonical'\n/, '')
  .replace(/export \{ validateManifest, validateReceipt \} from '.\/receipt\/validation'\n/, '')
  .replace(/export \{ finalizeSucceededAttempt \} from '.\/receipt\/finalize'\n/, '')
  .replace(/export \{ executePrivateVectorPlan \} from '.\/execution\/service'\n/, ''))).toString('base64')}`
const { ProjectionFinderConversionWorkflow } = await import(workflowUrl)
const { validateManifest, validateReceipt } = await import(validationUrl)
const { sha256Hex } = await import(canonicalUrl)

const hash = (character) => character.repeat(64)
const id = (character) => `${character.repeat(8)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(4)}-${character.repeat(12)}`
const jobId = id('1')
const capabilityHash = hash('b')
const plan = { version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GeoJSON' }] }
const outputBytes = new TextEncoder().encode('{"type":"FeatureCollection","features":[]}')
const inputBytes = new TextEncoder().encode('{"type":"FeatureCollection","features":[{"type":"Feature","geometry":null,"properties":{}}]}')
const inputSha = await sha256Hex(inputBytes)
const outputSha = await sha256Hex(outputBytes)

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = [] }
  bind(...values) { this.values = values; return this }
  async first() { return this.db.sqlite.prepare(this.sql).get(...this.values) ?? null }
  async all() { return { results: this.db.sqlite.prepare(this.sql).all(...this.values) } }
  async run() { const result = this.db.sqlite.prepare(this.sql).run(...this.values); return { success: true, meta: { changes: Number(result.changes) } } }
}

class SQLiteD1 {
  constructor(migration) {
    this.sqlite = new DatabaseSync(':memory:')
    this.sqlite.exec('PRAGMA foreign_keys = ON')
    this.sqlite.exec(migration)
  }
  prepare(sql) { return new Statement(this, sql) }
  async batch(statements) {
    this.sqlite.exec('BEGIN IMMEDIATE')
    try {
      const result = []
      for (const statement of statements) result.push(await statement.run())
      this.sqlite.exec('COMMIT')
      return result
    } catch (error) {
      this.sqlite.exec('ROLLBACK')
      throw error
    }
  }
}

class R2Fake {
  constructor({ tamperKey = null, tamperOnGet = 0 } = {}) {
    this.objects = new Map()
    this.puts = []
    this.deletes = []
    this.getCounts = new Map()
    this.tamperKey = tamperKey
    this.tamperOnGet = tamperOnGet
  }
  async get(key) {
    const count = (this.getCounts.get(key) ?? 0) + 1
    this.getCounts.set(key, count)
    if (key === this.tamperKey && count === this.tamperOnGet) this.objects.set(key, new TextEncoder().encode('tampered evidence'))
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
}

class WorkflowStepStub {
  constructor() { this.outputs = new Map(); this.rollbacks = new Map() }
  async do(name, configOrCallback, callbackOrRollback, maybeRollback) {
    const callback = typeof configOrCallback === 'function' ? configOrCallback : callbackOrRollback
    const options = typeof configOrCallback === 'function' ? maybeRollback : maybeRollback
    const result = await callback({ step: { name, count: 1 }, attempt: 1, config: {} })
    this.outputs.set(name, result)
    if (options?.rollback) this.rollbacks.set(name, options)
    return result
  }
}

const migration = `${await read('migrations/0001_pf202_job_state_repository.sql')}\n${await read('migrations/0002_pf205_finalization.sql')}\n${await read('migrations/0004_pf301_job_lifecycle.sql')}`

function timestamps() {
  const base = Date.now() - 60_000
  return {
    createdAt: new Date(base).toISOString(),
    expiresAt: new Date(base + 48 * 60 * 60_000).toISOString(),
    inputCleanupDueAt: new Date(base + 60 * 60_000).toISOString(),
  }
}

function transition(revision, from, to, character, occurredAt, extra = {}) {
  return {
    id: id(character), jobId, capabilityHash, expectedRevision: revision, attemptNo: 1,
    from, to, transitionKeyHash: hash(character), requestHash: hash(character), actor: 'api', occurredAt, ...extra,
  }
}

async function queued({ tamperKey = null, tamperOnGet = 0 } = {}) {
  const times = timestamps()
  const db = new SQLiteD1(migration)
  const repository = new (await import(repositoryUrl)).ConversionJobRepository(db)
  await repository.createJob({ id: jobId, capabilityHash, idempotencyHash: hash('c'), requestHash: hash('d'), operationSummary: ['convert'], correlationId: id('2'), createdAt: times.createdAt, expiresAt: times.expiresAt })
  const at = (offset) => new Date(Date.parse(times.createdAt) + offset).toISOString()
  await repository.transition(transition(0, 'CREATED', 'UPLOADING', '3', at(1_000)))
  await repository.transition(transition(1, 'UPLOADING', 'READY', '4', at(2_000)))
  await repository.transition(transition(2, 'READY', 'INSPECTING', '5', at(3_000)))
  await repository.transition(transition(3, 'INSPECTING', 'NEEDS_CONFIRMATION', '6', at(4_000)))
  await repository.transition(transition(4, 'NEEDS_CONFIRMATION', 'QUEUED', '7', at(5_000)))
  const inputArtifactId = id('8')
  const inputCleanupId = id('9')
  db.sqlite.prepare('INSERT INTO conversion_artifacts (id, job_id, attempt_no, role, object_key, mime_type, byte_count, sha256, driver, access_purpose, relation, expires_at, created_at) VALUES (?, ?, 1, \'input\', ?, ?, ?, ?, ?, \'upload\', NULL, ?, ?)').run(inputArtifactId, jobId, `${jobId}/input/upload`, 'application/geo+json', inputBytes.byteLength, inputSha, 'GeoJSON', times.expiresAt, times.createdAt)
  db.sqlite.prepare("INSERT INTO conversion_cleanup_obligations (id, job_id, artifact_id, target_kind, reason, due_at, created_at) VALUES (?, ?, ?, 'artifact', 'success_retention', ?, ?)").run(inputCleanupId, jobId, inputArtifactId, times.inputCleanupDueAt, times.createdAt)
  const bucket = new R2Fake({ tamperKey, tamperOnGet })
  bucket.objects.set(`${jobId}/input/upload`, new Uint8Array(inputBytes))
  const containerCalls = []
  const env = {
    CONVERSION_JOBS: db,
    CONVERSION_PRIVATE: bucket,
    CONVERSION_CONTAINER: {
      getByName: (name) => ({
        startAndWaitForPorts: async () => {},
        fetch: async (request) => {
          containerCalls.push({ name, request, body: await new Response(request.body).arrayBuffer() })
          const headers = request.headers
          assert.equal(headers.get('x-pf204-protocol'), 'pf-204-v1')
          assert.equal(headers.get('x-pf204-job-id'), jobId)
          assert.equal(headers.get('x-pf204-input-sha256'), inputSha)
          assert.equal(headers.get('content-length'), String(inputBytes.byteLength))
          assert.deepEqual(JSON.parse(headers.get('x-pf204-plan')), plan)
          return new Response(outputBytes, {
            headers: {
              'content-type': 'application/geo+json',
              'x-pf204-output-bytes': String(outputBytes.byteLength),
              'x-pf204-output-sha256': outputSha,
              'x-pf204-driver': 'GeoJSON',
              'x-pf204-gdal-version': 'GDAL 3.13.1',
              'x-pf204-proj-version': 'PROJ 9.4.0',
              'x-pf204-geos-version': 'GEOS 3.12.0',
              'x-pf204-duration-ms': '17',
              'x-pf204-peak-memory-bytes': '4096',
              'x-pf204-peak-disk-bytes': '8192',
              'x-pf204-input-layer-count': '1',
              'x-pf204-input-band-count': '0',
              'x-pf204-crs-status': 'known',
              'x-pf204-axis-order': 'xy',
              'x-pf204-confirmed-source-crs': 'EPSG:4326',
              'x-pf204-effective-operations': JSON.stringify([{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }]),
              'x-pf204-used-proj-grids': '[]',
              'x-pf204-fidelity': JSON.stringify({ tier: 'F1', passed: true, metrics: { finite: true, valid: true }, losses: [] }),
            },
          })
        },
      }),
    },
    CONVERSION_SERVICE: {}, CONVERSION_WORKFLOW: {}, PUBLIC_INGRESS_ENABLED: '0', PF302_SERVER_ENABLED: '1', SERVER_SUBMISSIONS_ENABLED: '0', SMOKE_PROTOCOL_VERSION: 'pf201-v1',
    INSPECTION_GEOJSON_ENABLED: '1', INSPECTION_SHAPEFILE_ZIP_ENABLED: '0', INSPECTION_GEOTIFF_ENABLED: '0', PF204_ASSIGN_CRS_ENABLED: '0', PF204_REPAIR_ENABLED: '0', PF204_REPROJECT_ENABLED: '0', PF204_CONVERT_ENABLED: '1', PF204_PACKAGE_ENABLED: '0',
    PF205_FINALIZATION_ENABLED: '1', PF205_IMAGE_DIGEST: `sha256:${'a'.repeat(64)}`,
  }
  const payload = {
    kind: 'pf204-vector-execution', jobId, capabilityHash, expectedRevision: 5, expectedLeaseRevision: 0,
    leaseOwnerHash: hash('a'), leaseTokenHash: hash('b'), plan,
    artifact: { id: id('a'), cleanupId: id('b'), expiresAt: times.expiresAt, cleanupDueAt: times.expiresAt },
    finalization: { manifest: { id: id('c'), cleanupId: id('d') }, receipt: { id: id('e'), cleanupId: id('f') } },
    transitions: {
      running: { id: id('0'), transitionKeyHash: hash('0'), requestHash: hash('0') },
      validating: { id: id('a'), transitionKeyHash: hash('a'), requestHash: hash('a') },
      succeeded: { id: id('b'), transitionKeyHash: hash('b'), requestHash: hash('b') },
      failed: { id: id('c'), transitionKeyHash: hash('c'), requestHash: hash('c') },
    },
  }
  return { db, repository, bucket, env, payload, times, inputArtifactId, inputCleanupId, containerCalls }
}

async function runFixture(fixture) {
  const workflow = new ProjectionFinderConversionWorkflow(fixture.env)
  return workflow.run({ payload: fixture.payload, timestamp: new Date(), instanceId: 'pf205-test', workflowName: 'pf205-test' }, new WorkflowStepStub())
}

test('PF-205 full workflow finalizes canonical evidence and exact replay is side-effect free', async () => {
  const fixture = await queued()
  assert.deepEqual(fixture.payload.finalization, { manifest: { id: id('c'), cleanupId: id('d') }, receipt: { id: id('e'), cleanupId: id('f') } })
  assert.deepEqual(await runFixture(fixture), { job_id: jobId, status: 'succeeded' })
  assert.equal(fixture.containerCalls.length, 1)
  assert.deepEqual(new Uint8Array(fixture.containerCalls[0].body), inputBytes)

  const outputKey = `${jobId}/output/attempt-1.geojson`
  const manifestKey = `${jobId}/receipt/attempt-1.manifest.json`
  const receiptKey = `${jobId}/receipt/attempt-1.receipt.json`
  assert.deepEqual([...fixture.bucket.objects.keys()].sort(), [manifestKey, outputKey, receiptKey, `${jobId}/input/upload`].sort())
  assert.deepEqual(fixture.bucket.objects.get(outputKey), outputBytes)
  assert.equal(await sha256Hex(fixture.bucket.objects.get(outputKey)), outputSha)
  const manifestBytes = fixture.bucket.objects.get(manifestKey)
  const receiptBytes = fixture.bucket.objects.get(receiptKey)
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes))
  const receipt = JSON.parse(new TextDecoder().decode(receiptBytes))
  assert.equal(validateManifest(manifest), true)
  assert.equal(validateReceipt(receipt), true)
  assert.equal(receipt.input.id, fixture.inputArtifactId)
  assert.equal(receipt.input.bytes, inputBytes.byteLength)
  assert.equal(receipt.input.sha256, inputSha)
  assert.equal(receipt.correlationId, id('2'))
  assert.equal(receipt.outputs[0].sha256, outputSha)
  assert.equal(receipt.outputs[0].bytes, outputBytes.byteLength)
  assert.equal(receipt.toolchain.gdal, 'GDAL 3.13.1')
  assert.equal(receipt.toolchain.proj, 'PROJ 9.4.0')
  assert.equal(receipt.toolchain.geos, 'GEOS 3.12.0')
  assert.equal(receipt.toolchain.imageDigest, fixture.env.PF205_IMAGE_DIGEST)
  assert.deepEqual(receipt.inspection, { driver: 'GeoJSON', layers: 1, bands: 0, crsStatus: 'known', axisOrder: 'xy' })
  assert.equal(receipt.confirmedSourceCrs, 'EPSG:4326')
  assert.deepEqual(receipt.resources, { durationMs: 17, peakMemoryBytes: 4096, peakDiskBytes: 8192, retries: 0 })
  assert.deepEqual(receipt.operations, [{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }])
  const manifestSha = await sha256Hex(manifestBytes)
  const receiptSha = await sha256Hex(receiptBytes)
  assert.equal(manifestSha, fixture.db.sqlite.prepare("SELECT sha256 FROM conversion_artifacts WHERE job_id = ? AND role = 'manifest'").get(jobId).sha256)
  assert.equal(receiptSha, fixture.db.sqlite.prepare("SELECT sha256 FROM conversion_artifacts WHERE job_id = ? AND role = 'receipt'").get(jobId).sha256)

  assert.equal(fixture.db.sqlite.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(jobId).state, 'SUCCEEDED')
  assert.equal(fixture.db.sqlite.prepare('SELECT revision FROM conversion_jobs WHERE id = ?').get(jobId).revision, 8)
  assert.deepEqual(fixture.db.sqlite.prepare('SELECT role, object_key, byte_count, sha256 FROM conversion_artifacts WHERE job_id = ? ORDER BY role').all(jobId).map((row) => ({ ...row })), [
    { role: 'input', object_key: `${jobId}/input/upload`, byte_count: inputBytes.byteLength, sha256: inputSha },
    { role: 'manifest', object_key: manifestKey, byte_count: manifestBytes.byteLength, sha256: manifestSha },
    { role: 'output', object_key: outputKey, byte_count: outputBytes.byteLength, sha256: outputSha },
    { role: 'receipt', object_key: receiptKey, byte_count: receiptBytes.byteLength, sha256: receiptSha },
  ])
  assert.equal(fixture.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_cleanup_obligations WHERE job_id = ?').get(jobId).count, 4)

  const putsBeforeReplay = [...fixture.bucket.puts]
  const artifactsBeforeReplay = fixture.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_artifacts WHERE job_id = ?').get(jobId).count
  const transitionsBeforeReplay = fixture.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_transitions WHERE job_id = ?').get(jobId).count
  await assert.rejects(runFixture(fixture), /PF204_CANONICAL_INPUT_DENIED/)
  assert.deepEqual(fixture.bucket.puts, putsBeforeReplay)
  assert.equal(fixture.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_artifacts WHERE job_id = ?').get(jobId).count, artifactsBeforeReplay)
  assert.equal(fixture.db.sqlite.prepare('SELECT COUNT(*) AS count FROM conversion_job_transitions WHERE job_id = ?').get(jobId).count, transitionsBeforeReplay)
})

test('PF-205 terminal evidence tamper rolls back finalization and output without advancing success', async () => {
  const manifestKey = `${jobId}/receipt/attempt-1.manifest.json`
  const fixture = await queued({ tamperKey: manifestKey, tamperOnGet: 2 })
  await assert.rejects(runFixture(fixture), /PF205_FINALIZATION_CONFLICT|PF205_TERMINAL_EVIDENCE_TAMPERED/)
  assert.equal(fixture.db.sqlite.prepare('SELECT state FROM conversion_jobs WHERE id = ?').get(jobId).state, 'FAILED')
  assert.equal(fixture.db.sqlite.prepare("SELECT COUNT(*) AS count FROM conversion_artifacts WHERE job_id = ? AND role IN ('output', 'manifest', 'receipt')").get(jobId).count, 0)
  assert.deepEqual([...fixture.bucket.objects.keys()], [`${jobId}/input/upload`])
  assert.deepEqual(fixture.bucket.deletes.sort(), [`${jobId}/output/attempt-1.geojson`, `${jobId}/receipt/attempt-1.manifest.json`, `${jobId}/receipt/attempt-1.receipt.json`].sort())
})
