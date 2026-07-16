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
const response = (bytes = body, overrides = {}) => new Response(bytes, { status: 200, headers: { 'content-type': 'application/geo+json', 'x-pf204-output-bytes': String(bytes.byteLength), 'x-pf204-output-sha256': createHash('sha256').update(Buffer.from(bytes)).digest('hex'), 'x-pf204-driver': 'GeoJSON', 'x-pf204-gdal-version': 'GDAL 3.13.1', ...overrides } })
const outputKey = `${input.jobId}/output/attempt-1.geojson`
const environment = (reply = response(), size = body.byteLength) => {
  const writes = []
  return {
    writes,
    CONVERSION_PRIVATE: { get: async () => ({ body: new Response(body).body, size }), put: async (key, value, options) => { writes.push({ key, value, options }) } },
    CONVERSION_CONTAINER: { getByName: () => ({ startAndWaitForPorts: async () => {}, fetch: async (request) => { assert.equal(request.url, 'http://projectionfinder-conversion/execute'); assert.equal(request.headers.get('x-pf204-plan'), JSON.stringify(plan)); assert.equal(request.headers.get('x-pf204-job-id'), input.jobId); return reply } }) },
  }
}

test('PF-204 streams only the canonical input, persists verified output, and returns bounded durable-step metadata', async () => {
  const env = environment()
  const outcome = await service.executePrivateVectorPlan(env, input, 1, plan, outputKey)
  assert.equal(outcome.ok, true)
  assert.deepEqual(outcome.output, { objectKey: outputKey, byteCount: body.byteLength, sha256, driver: 'GeoJSON', mimeType: 'application/geo+json', gdalVersion: 'GDAL 3.13.1' })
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

test('PF-204 cancels an oversized streamed body before persisting an output', async () => {
  let cancelled = false
  const declared = 96 * 1024 * 1024
  const oversized = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(declared)); controller.enqueue(new Uint8Array(1)) },
    cancel() { cancelled = true },
  })
  const reply = new Response(oversized, { status: 200, headers: { 'content-type': 'application/geo+json', 'x-pf204-output-bytes': String(declared), 'x-pf204-output-sha256': 'a'.repeat(64), 'x-pf204-driver': 'GeoJSON', 'x-pf204-gdal-version': 'GDAL 3.13.1' } })
  const env = environment(reply)
  assert.deepEqual(await service.executePrivateVectorPlan(env, input, 1, plan, outputKey), { ok: false, code: 'PF204_OUTPUT_INVALID' })
  assert.equal(cancelled, true)
  assert.equal(env.writes.length, 0)
})
