import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/execution/service.ts', import.meta.url), 'utf8')
const protocolSource = await readFile(new URL('../src/execution/protocol.ts', import.meta.url), 'utf8')
const domainSource = await readFile(new URL('../src/domain/pf202.ts', import.meta.url), 'utf8')
const transpile = (value) => ts.transpileModule(value, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const domainUrl = `data:text/javascript;base64,${Buffer.from(transpile(domainSource)).toString('base64')}`
const protocolUrl = `data:text/javascript;base64,${Buffer.from(transpile(protocolSource).replace("from '../domain/pf202'", `from '${domainUrl}'`)).toString('base64')}`
const service = await import(`data:text/javascript;base64,${Buffer.from(transpile(source).replace("from './protocol'", `from '${protocolUrl}'`)).toString('base64')}`)
const body = new TextEncoder().encode('{"type":"FeatureCollection","features":[]}').buffer
const sha256 = createHash('sha256').update(Buffer.from(body)).digest('hex')
const input = { jobId: '11111111-1111-4111-8111-111111111111', artifactId: '11111111-1111-4111-8111-111111111112', objectKey: '11111111-1111-4111-8111-111111111111/input/upload', mimeType: 'application/geo+json', bytes: body.byteLength, sha256 }
const plan = { version: 'pf-204-v1', operations: [{ operation: 'convert', driver: 'GeoJSON' }] }
const f2Plan = { version: 'pf-204-v1', operations: [{ operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:3857' }] }
const f2MultiPlan = { version: 'pf-204-v1', operations: [{ operation: 'assign_crs', crs: 'EPSG:4326' }, { operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:3857' }] }
const evidenceHeaders = { 'x-pf204-input-layer-count': '1', 'x-pf204-input-band-count': '0', 'x-pf204-crs-status': 'known', 'x-pf204-axis-order': 'xy', 'x-pf204-confirmed-source-crs': 'EPSG:4326', 'x-pf204-effective-operations': JSON.stringify([{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }]), 'x-pf204-used-proj-grids': '[]', 'x-pf204-fidelity': JSON.stringify({ tier: 'F1', passed: true, metrics: { finite: true, valid: true }, losses: [] }) }
const response = (bytes = body, overrides = {}) => new Response(bytes, { status: 200, headers: { 'content-type': 'application/geo+json', 'x-pf204-output-bytes': String(bytes.byteLength), 'x-pf204-output-sha256': createHash('sha256').update(Buffer.from(bytes)).digest('hex'), 'x-pf204-driver': 'GeoJSON', 'x-pf204-gdal-version': 'GDAL 3.13.1', 'x-pf204-proj-version': '9.4.0', 'x-pf204-geos-version': '3.12.0', 'x-pf204-duration-ms': '1', 'x-pf204-peak-memory-bytes': '1', 'x-pf204-peak-disk-bytes': '1', ...evidenceHeaders, ...overrides } })
const outputKey = `${input.jobId}/output/attempt-1.geojson`
const environment = (reply = response(), size = body.byteLength, requestedPlan = plan) => {
  const writes = []
  return {
    writes,
    CONVERSION_PRIVATE: { get: async () => ({ body: new Response(body).body, size }), put: async (key, value, options) => { writes.push({ key, value, options }) } },
    CONVERSION_CONTAINER: { getByName: () => ({ startAndWaitForPorts: async () => {}, fetch: async (request) => { assert.equal(request.url, 'http://projectionfinder-conversion/execute'); assert.equal(request.headers.get('x-pf204-plan'), JSON.stringify(requestedPlan)); assert.equal(request.headers.get('x-pf204-job-id'), input.jobId); return reply } }) },
  }
}

test('PF-204 streams only the canonical input, persists verified output, and returns bounded durable-step metadata', async () => {
  const env = environment()
  const outcome = await service.executePrivateVectorPlan(env, input, 1, plan, outputKey)
  assert.equal(outcome.ok, true)
  assert.deepEqual(outcome.output, { objectKey: outputKey, byteCount: body.byteLength, sha256, driver: 'GeoJSON', mimeType: 'application/geo+json', gdalVersion: 'GDAL 3.13.1', projVersion: '9.4.0', geosVersion: '3.12.0', durationMs: 1, peakMemoryBytes: 1, peakDiskBytes: 1, inspection: { layers: 1, bands: 0, crsStatus: 'known', axisOrder: 'xy' }, confirmedSourceCrs: 'EPSG:4326', operations: [{ kind: 'convert', representation: ['ogr2ogr', '-f', 'GeoJSON'], options: { driver: 'GeoJSON' }, warnings: [], changes: ['driver conversion executed'] }], grids: [], fidelity: { tier: 'F1', passed: true, metrics: { finite: true, valid: true }, losses: [] } })
  assert.equal(JSON.stringify(outcome).includes('ArrayBuffer'), false)
  assert.ok(Buffer.byteLength(JSON.stringify(outcome)) < 1024)
  assert.deepEqual(env.writes.map(({ key, value, options }) => ({ key, bytes: value.byteLength, options })), [{ key: outputKey, bytes: body.byteLength, options: { httpMetadata: { contentType: 'application/geo+json' } } }])
})

test('PF-204 fails closed for cross-job paths, missing output fields, mismatched output bytes, and unavailable execution', async () => {
  assert.deepEqual(await service.executePrivateVectorPlan(environment(), { ...input, objectKey: 'other/input/upload' }, 1, plan, outputKey), { ok: false, code: 'PF204_INVALID_REQUEST' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(response(body, { 'x-pf204-output-sha256': 'a'.repeat(64) })), input, 1, plan, outputKey), { ok: false, code: 'PF204_OUTPUT_INVALID' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(response(body, { 'x-pf204-output-bytes': '999999999' })), input, 1, plan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(new Response(null, { status: 503 })), input, 1, plan, outputKey), { ok: false, code: 'PF204_CONTAINER_UNAVAILABLE' })
})

test('PF-302 rejects Container evidence beyond lite-instance memory or staged-disk caps before output persistence', async () => {
  const memory = environment(response(body, { 'x-pf204-peak-memory-bytes': String(192 * 1024 * 1024 + 1) }))
  assert.deepEqual(await service.executePrivateVectorPlan(memory, input, 1, plan, outputKey), { ok: false, code: 'PF204_RESOURCE_LIMIT' })
  assert.equal(memory.writes.length, 0)
  const disk = environment(response(body, { 'x-pf204-peak-disk-bytes': String(768 * 1024 * 1024 + 1) }))
  assert.deepEqual(await service.executePrivateVectorPlan(disk, input, 1, plan, outputKey), { ok: false, code: 'PF204_RESOURCE_LIMIT' })
  assert.equal(disk.writes.length, 0)
  const containerLimit = environment(new Response(JSON.stringify({ ok: false, code: 'PF204_RESOURCE_LIMIT' }), { status: 429, headers: { 'content-type': 'application/json' } }))
  assert.deepEqual(await service.executePrivateVectorPlan(containerLimit, input, 1, plan, outputKey), { ok: false, code: 'PF204_RESOURCE_LIMIT' })
  assert.equal(containerLimit.writes.length, 0)
  assert.deepEqual(await service.executePrivateVectorPlan(environment(new Response(JSON.stringify({ ok: false, code: 'UNTRUSTED_CODE' }), { status: 400 })), input, 1, plan, outputKey), { ok: false, code: 'PF204_EXECUTION_FAILED' })
})

test('PF-204 cancels an oversized streamed body before persisting an output', async () => {
  let cancelled = false
  const declared = 96 * 1024 * 1024
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(declared)); controller.enqueue(new Uint8Array(1)) },
    cancel() { cancelled = true },
  })
  const reply = new Response(oversized, { status: 200, headers: { 'content-type': 'application/geo+json', 'x-pf204-output-bytes': String(declared), 'x-pf204-output-sha256': 'a'.repeat(64), 'x-pf204-driver': 'GeoJSON', 'x-pf204-gdal-version': 'GDAL 3.13.1', 'x-pf204-proj-version': '9.4.0', 'x-pf204-geos-version': '3.12.0', 'x-pf204-duration-ms': '1', 'x-pf204-peak-memory-bytes': '1', 'x-pf204-peak-disk-bytes': '1', ...evidenceHeaders } })
  const env = environment(reply)
  assert.deepEqual(await service.executePrivateVectorPlan(env, input, 1, plan, outputKey), { ok: false, code: 'PF204_OUTPUT_INVALID' })
  assert.equal(cancelled, true)
  assert.equal(env.writes.length, 0)
})

test('PF-205 rejects semantically wrong or lossy F2 evidence even when geometry is finite and valid', async () => {
  const reprojectionOperation = { kind: 'reproject', representation: ['ogr2ogr', '-s_srs', 'EPSG:4326', '-t_srs', 'EPSG:3857'], options: { sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:3857' }, warnings: [], changes: ['reprojection executed'] }
  const f2 = (metrics, losses = [], operations = [reprojectionOperation]) => response(body, { 'x-pf204-effective-operations': JSON.stringify(operations), 'x-pf204-fidelity': JSON.stringify({ tier: 'F2', passed: true, metrics: { finite: true, valid: true, ...metrics }, losses }) })
  const valid = { referenceDelta: 0.01, featureCountBefore: 2, featureCountAfter: 2, coordinateCountBefore: 4, coordinateCountAfter: 4, targetCrsMatch: true, lossCount: 0, propertySchemaPreserved: true, ReprojectReferenceDelta: 0.01, ReprojectFeatureCountBefore: 2, ReprojectFeatureCountAfter: 2, ReprojectCoordinateCountBefore: 4, ReprojectCoordinateCountAfter: 4, ReprojectPropertySchemaPreserved: true, ReprojectGeometryTypeChanged: false, ReprojectTargetCrsMatch: true, ReprojectLossCount: 0 }
  assert.equal((await service.executePrivateVectorPlan(environment(f2(valid), body.byteLength, f2Plan), input, 1, f2Plan, outputKey)).ok, true)
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...valid, referenceDelta: 0.021 }), body.byteLength, f2Plan), input, 1, f2Plan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...valid, featureCountAfter: 1, ReprojectFeatureCountAfter: 1, lossCount: 1, ReprojectLossCount: 1 }, ['feature_count_changed']), body.byteLength, f2Plan), input, 1, f2Plan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...valid, ReprojectPropertySchemaPreserved: false }), body.byteLength, f2Plan), input, 1, f2Plan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
  const assignOperation = { kind: 'assign_crs', representation: ['ogr2ogr', '-a_srs', 'EPSG:4326'], options: { crs: 'EPSG:4326' }, warnings: [], changes: ['CRS metadata assignment executed'] }
  const multi = { referenceDelta: 0.01, featureCountBefore: 2, featureCountAfter: 2, coordinateCountBefore: 4, coordinateCountAfter: 4, targetCrsMatch: true, propertySchemaPreserved: true, lossCount: 0, AssignReferenceDelta: 0, AssignFeatureCountBefore: 2, AssignFeatureCountAfter: 2, AssignCoordinateCountBefore: 4, AssignCoordinateCountAfter: 4, AssignPropertySchemaPreserved: true, AssignGeometryTypeChanged: false, AssignTargetCrsMatch: true, AssignLossCount: 0, ReprojectReferenceDelta: 0.01, ReprojectFeatureCountBefore: 2, ReprojectFeatureCountAfter: 2, ReprojectCoordinateCountBefore: 4, ReprojectCoordinateCountAfter: 4, ReprojectPropertySchemaPreserved: true, ReprojectGeometryTypeChanged: false, ReprojectTargetCrsMatch: true, ReprojectLossCount: 0 }
  const multiResult = await service.executePrivateVectorPlan(environment(f2(multi, [], [assignOperation, reprojectionOperation]), body.byteLength, f2MultiPlan), input, 1, f2MultiPlan, outputKey)
  assert.equal(multiResult.ok, true)
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...multi, AssignFeatureCountAfter: 1 }, [], [assignOperation, reprojectionOperation]), body.byteLength, f2MultiPlan), input, 1, f2MultiPlan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...multi, AssignGeometryTypeChanged: true }, [], [assignOperation, reprojectionOperation]), body.byteLength, f2MultiPlan), input, 1, f2MultiPlan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' }) // nested GeometryCollection member type change
  assert.deepEqual(await service.executePrivateVectorPlan(environment(f2({ ...multi, AssignPropertySchemaPreserved: false }, [], [assignOperation, reprojectionOperation]), body.byteLength, f2MultiPlan), input, 1, f2MultiPlan, outputKey), { ok: false, code: 'PF204_CONTAINER_PROTOCOL' })
})
