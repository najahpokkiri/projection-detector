import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/inspection/protocol.ts', import.meta.url), 'utf8')
const javascript = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const protocol = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString('base64')}`)

const base = {
  jobId: '11111111-1111-4111-8111-111111111111',
  artifactId: '11111111-1111-4111-8111-111111111112',
  objectKey: '11111111-1111-4111-8111-111111111111/input/upload',
  mimeType: 'application/geo+json',
  bytes: 20,
  sha256: 'a'.repeat(64),
}
const enabled = { geojson: true, shapefileZip: true, geotiff: true }

test('PF-203 gates every driver with a reversible capability flag and a fixed private object key', () => {
  assert.equal(protocol.validateInspectionInput(base, enabled).driver, 'GeoJSON')
  assert.deepEqual(protocol.validateInspectionInput(base, { ...enabled, geojson: false }), { ok: false, code: 'PF203_CAPABILITY_DISABLED' })
  assert.deepEqual(protocol.validateInspectionInput({ ...base, objectKey: `${base.jobId}/input/untrusted-name.geojson` }, enabled), { ok: false, code: 'PF203_OBJECT_KEY_DENIED' })
  assert.deepEqual(protocol.validateInspectionInput({ ...base, bytes: protocol.PF203_LIMITS.maxInputBytes + 1 }, enabled), { ok: false, code: 'PF203_INPUT_TOO_LARGE' })
  assert.equal(protocol.enabledDriver({ mimeType: 'application/zip' }, enabled), 'ESRI Shapefile')
  assert.equal(protocol.enabledDriver({ mimeType: 'image/tiff' }, enabled), 'GTiff')
  assert.deepEqual(protocol.validateInspectionRequest({ jobId: base.jobId, capabilityHash: 'b'.repeat(64), occurredAt: '2026-07-16T00:00:00.000Z' }), { ok: false, code: 'PF203_INVALID_REQUEST' })
})

test('PF-203 refuses a Container result whose immutable input identity does not match', () => {
  const result = {
    version: '1.0', jobId: base.jobId,
    input: { artifactId: base.artifactId, mimeType: base.mimeType, bytes: base.bytes, sha256: base.sha256 },
    driver: 'GeoJSON', container: 'GeoJSON', layers: [], bands: [],
    crs: { status: 'unknown', authority: null, confidence: 0, axisOrder: 'unknown', evidence: ['safe'], candidates: [], requiresConfirmation: true },
    extent: null, warnings: [], recommendedRuntime: 'server',
  }
  assert.equal(protocol.parseContainerInspection({ ok: true, result }, base).ok, true)
  assert.deepEqual(protocol.parseContainerInspection({ ok: true, result: { ...result, input: { ...result.input, sha256: 'b'.repeat(64) } } }, base), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(protocol.parseContainerInspection({ ok: false, code: 'PF203_ARCHIVE_ENCRYPTED' }, base), { ok: false, code: 'PF203_ARCHIVE_ENCRYPTED' })
})

test('PF-203 exact runtime validation rejects schema smuggling, non-finite values, invalid ranges, duplicates, and non-booleans', () => {
  const result = {
    version: '1.0', jobId: base.jobId,
    input: { artifactId: base.artifactId, mimeType: base.mimeType, bytes: base.bytes, sha256: base.sha256 },
    driver: 'GeoJSON', layers: [{ name: 'layer', featureCount: 1, geometryTypes: ['POINT'], valid: true }], bands: [],
    crs: { status: 'known', authority: 'EPSG:4326', confidence: 1, axisOrder: 'xy', evidence: ['safe'], candidates: [{ authority: 'EPSG:4326', score: 1, evidence: ['safe'] }], requiresConfirmation: true },
    extent: [0, 0, 1, 1], warnings: [], recommendedRuntime: 'local',
  }
  assert.equal(protocol.isInspectionResult(result), true)
  const invalid = [
    { ...result, unexpected: true },
    { ...result, extent: [0, 0, Infinity, 1] },
    { ...result, crs: { ...result.crs, confidence: 2 } },
    { ...result, layers: [{ ...result.layers[0], geometryTypes: ['POINT', 'POINT'] }] },
    { ...result, layers: [{ ...result.layers[0], valid: 'true' }] },
    { ...result, input: { ...result.input, sha256: 'A'.repeat(64) } },
    { ...result, warnings: ['x'.repeat(501)] },
  ]
  for (const candidate of invalid) assert.deepEqual(protocol.parseContainerInspection({ ok: true, result: candidate }, base), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(protocol.parseContainerInspection({ ok: 1, result }, base), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
  assert.deepEqual(protocol.parseContainerInspection({ ok: false, code: 'PF203_ARCHIVE_MALFORMED', extra: true }, base), { ok: false, code: 'PF203_CONTAINER_PROTOCOL' })
})
