import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const transpile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const protocolJs = transpile(await readFile(new URL('../src/inspection/protocol.ts', import.meta.url), 'utf8'))
const protocolUrl = `data:text/javascript;base64,${Buffer.from(protocolJs).toString('base64')}`
const domainJs = transpile(await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8'))
const domainUrl = `data:text/javascript;base64,${Buffer.from(domainJs).toString('base64')}`
const repositoryJs = transpile(await readFile(new URL('../src/repository/job-repository.ts', import.meta.url), 'utf8')).replace("from '../domain/pf202'", `from '${domainUrl}'`)
const repositoryUrl = `data:text/javascript;base64,${Buffer.from(repositoryJs).toString('base64')}`
const serviceJs = transpile(await readFile(new URL('../src/inspection/service.ts', import.meta.url), 'utf8'))
  .replace("from './protocol'", `from '${protocolUrl}'`)
  .replace("from '../repository/job-repository'", `from '${repositoryUrl}'`)
const service = await import(`data:text/javascript;base64,${Buffer.from(serviceJs).toString('base64')}`)

const input = { jobId: '11111111-1111-4111-8111-111111111111', artifactId: '11111111-1111-4111-8111-111111111112', objectKey: '11111111-1111-4111-8111-111111111111/input/upload', mimeType: 'application/geo+json', bytes: 2, sha256: 'a'.repeat(64) }
const request = { jobId: input.jobId, capabilityHash: 'b'.repeat(64) }
const result = { version: '1.0', jobId: input.jobId, input: { artifactId: input.artifactId, mimeType: input.mimeType, bytes: input.bytes, sha256: input.sha256 }, driver: 'GeoJSON', layers: [], bands: [], crs: { status: 'unknown', authority: null, confidence: 0, axisOrder: 'unknown', evidence: ['safe'], candidates: [], requiresConfirmation: true }, extent: null, warnings: [], recommendedRuntime: 'local' }
const flags = { INSPECTION_GEOJSON_ENABLED: '1', INSPECTION_SHAPEFILE_ZIP_ENABLED: '0', INSPECTION_GEOTIFF_ENABLED: '0' }
const reply = (payload, status = 200, headers = {}) => {
  const text = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return new Response(text, { status, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(text)), ...headers } })
}
const object = (content = 'ok', overrides = {}) => ({ body: new Response(content).body, size: Buffer.byteLength(content), httpMetadata: { contentType: input.mimeType }, ...overrides })
const database = (row = input, observed = []) => ({
  prepare: () => {
    let values = []
    return { bind(...bound) { values = bound; return this }, async first() {
      assert.deepEqual(values.slice(0, 2), [request.jobId, request.capabilityHash])
      assert.equal(values[2], values[4]); assert.equal(values[2], values[6])
      assert.equal(values[3], `${request.jobId}/input/upload`); assert.equal(values[5], `${request.jobId}/input/upload`)
      observed.push(values[2])
      return row && { artifactId: row.artifactId, objectKey: row.objectKey, mimeType: row.mimeType, bytes: row.bytes, sha256: row.sha256 }
    } }
  },
  async batch() { throw new Error('unexpected batch') },
})
const env = (privateObject, response, observe = async () => {}, row = input, observed = [], containerNames = [], startOptions = []) => ({ ...flags, CONVERSION_JOBS: database(row, observed), CONVERSION_PRIVATE: { get: async () => privateObject }, CONVERSION_CONTAINER: { getByName: (name) => { containerNames.push(name); return { startAndWaitForPorts: async (options) => { startOptions.push(options) }, fetch: async (containerRequest) => { await observe(containerRequest); return response } } } } })

test('PF-203 service derives metadata from PF-202 and accepts only an exact 4xx stable denial', async () => {
  let streamed = ''
  const observed = []; const containerNames = []; const startOptions = []; const before = Date.now()
  const outcome = await service.inspectPrivateArtifact(env(object(), reply({ ok: false, code: 'PF203_ARCHIVE_MALFORMED' }, 400), async (containerRequest) => { streamed = await new Response(containerRequest.body).text() }, input, observed, containerNames, startOptions), request)
  assert.deepEqual(outcome, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' }); assert.equal(streamed, 'ok')
  assert.deepEqual(containerNames, ['projectionfinder-conversion-runtime-v1'])
  assert.deepEqual(startOptions.map(({ ports, cancellationOptions }) => ({ ports, instanceGetTimeoutMS: cancellationOptions.instanceGetTimeoutMS, portReadyTimeoutMS: cancellationOptions.portReadyTimeoutMS, aborted: cancellationOptions.abort.aborted })), [{ ports: [8080], instanceGetTimeoutMS: 15_000, portReadyTimeoutMS: 15_000, aborted: false }])
  assert.equal(observed.length, 1); assert.match(observed[0], /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  assert.equal(new Date(observed[0]).toISOString(), observed[0]); assert.ok(new Date(observed[0]).getTime() >= before && new Date(observed[0]).getTime() <= Date.now())
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result }, 400)), request), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: false, code: 'PF203_GDAL_REJECTED' }, 200)), request), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
})

test('PF-203 service fails closed for status/header smuggling and repository authority misses', async () => {
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result }), async () => {}, null), request), { ok: false, code: 'PF203_INVALID_REQUEST' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result }, 302)), request), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply('no', 503)), request), { ok: false, code: 'PF203_CONTAINER_UNAVAILABLE' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result }, 200, { 'content-length': '1, 2' })), request), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result }, 200, { 'content-type': 'application/json, text/plain' })), request), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object('bad'), reply({ ok: true, result })), request), { ok: false, code: 'PF203_INVALID_REQUEST' })
})

test('PF-203 service rejects caller time/metadata and keeps the Worker admission counter as defense in depth', async () => {
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result })), { ...request, occurredAt: '2026-07-16T00:00:00.000Z' }), { ok: false, code: 'PF203_INVALID_REQUEST' })
  assert.deepEqual(await service.inspectPrivateArtifact(env(object(), reply({ ok: true, result })), { ...request, artifactId: input.artifactId }), { ok: false, code: 'PF203_INVALID_REQUEST' })
  let release
  const started = new Promise((resolve) => { release = resolve })
  const pending = { ...flags, CONVERSION_JOBS: database(), CONVERSION_PRIVATE: { get: async () => object() }, CONVERSION_CONTAINER: { getByName: () => ({ startAndWaitForPorts: () => started, fetch: async () => reply({ ok: true, result }) }) } }
  const first = service.inspectPrivateArtifact(pending, request); await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(await service.inspectPrivateArtifact(pending, request), { ok: false, code: 'PF203_RESOURCE_LIMIT' })
  release(); assert.deepEqual(await first, { ok: true, result })
})
