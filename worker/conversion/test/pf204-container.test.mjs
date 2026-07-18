import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

const root = new URL('../../../', import.meta.url)
const conversion = new URL('../', import.meta.url)
const stage = await mkdtemp(join(tmpdir(), 'pf204-stage-'))
const port = 19100 + Math.floor(Math.random() * 1000)
const server = spawn('python3', ['container/server.py'], { cwd: conversion, env: { ...process.env, PF203_STAGE_ROOT: stage, PF203_PORT: String(port) }, stdio: ['ignore', 'ignore', 'ignore'] })
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const jobId = '11111111-1111-4111-8111-111111111111'
const artifactId = '11111111-1111-4111-8111-111111111112'

async function ready() {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return } catch {}
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('PF204 test Container did not become ready')
}
async function execute(bytes, operations) {
  const response = await fetch(`http://127.0.0.1:${port}/execute`, { method: 'POST', headers: {
    'content-type': 'application/geo+json', 'x-pf204-protocol': 'pf-204-v1', 'x-pf204-job-id': jobId, 'x-pf204-artifact-id': artifactId,
    'x-pf204-attempt': '1', 'x-pf204-input-sha256': hash(bytes), 'x-pf204-plan': JSON.stringify({ version: 'pf-204-v1', operations }),
  }, body: bytes })
  return { response, bytes: Buffer.from(await response.arrayBuffer()) }
}
function gdalInfo(path) {
  const output = spawnSync('ogrinfo', ['-ro', '-so', '-json', path], { encoding: 'utf8' })
  assert.equal(output.status, 0, output.stderr)
  return JSON.parse(output.stdout)
}
const geojson = (bytes) => JSON.parse(bytes.toString('utf8'))
const featureSignature = (value) => value.features.map((feature) => ({ id: feature.id ?? null, type: feature.type, properties: feature.properties, geometry: feature.geometry }))
function coordinatePairs(value) {
  const pairs = []
  const walk = (geometry) => {
    if (!geometry) return
    if (geometry.type === 'GeometryCollection') return geometry.geometries.forEach(walk)
    const visit = (node) => Array.isArray(node) && typeof node[0] === 'number' ? pairs.push(node) : node.forEach(visit)
    visit(geometry.coordinates)
  }
  value.features.forEach((feature) => walk(feature.geometry)); return pairs
}
function metresBetween([longitudeA, latitudeA], [longitudeB, latitudeB]) {
  const radians = Math.PI / 180; const latitude = (latitudeA + latitudeB) * radians / 2
  return Math.hypot((longitudeA - longitudeB) * radians * 6_378_137 * Math.cos(latitude), (latitudeA - latitudeB) * radians * 6_378_137)
}

await ready()
test.after(async () => { server.kill('SIGTERM'); await rm(stage, { recursive: true, force: true }) })

test('PF-204 F1 assignment/repair/convert and F2 reprojection preserve reference GDAL semantics', async () => {
  const input = await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))
  const f1 = await execute(input, [{ operation: 'assign_crs', crs: 'EPSG:4326' }, { operation: 'repair', strategy: 'make_valid' }, { operation: 'convert', driver: 'GeoJSON' }])
  assert.equal(f1.response.status, 200, f1.bytes.toString()); assert.equal(f1.response.headers.get('x-pf204-driver'), 'GeoJSON'); assert.equal(f1.response.headers.get('x-pf204-output-sha256'), hash(f1.bytes))
  const f1Path = join(stage, 'f1.geojson'); const f1Assign = join(stage, 'f1-assign.gpkg'); const f1Repair = join(stage, 'f1-repair.gpkg'); const f1Reference = join(stage, 'f1-reference.geojson'); await writeFile(f1Path, f1.bytes)
  for (const [args, name] of [
    [['-f', 'GPKG', '-a_srs', 'EPSG:4326', f1Assign, fileURLToPath(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))], 'assign'],
    [['-f', 'GPKG', '-makevalid', f1Repair, f1Assign], 'repair'],
    [['-f', 'GeoJSON', '-lco', 'ID_FIELD=id', f1Reference, f1Repair], 'convert'],
  ]) { const result = spawnSync('ogr2ogr', args, { encoding: 'utf8' }); assert.equal(result.status, 0, `${name}: ${result.stderr}`) }
  assert.deepEqual(featureSignature(geojson(f1.bytes)), featureSignature(geojson(await readFile(f1Reference))))
  assert.deepEqual(geojson(f1.bytes).features.map((feature) => feature.id), ['pt-1', 'line-1', 'poly-1'])
  assert.deepEqual(gdalInfo(f1Path).layers[0].fields.map(({ name, type, subType }) => ({ name, type, subType: subType ?? null })), gdalInfo(f1Reference).layers[0].fields.map(({ name, type, subType }) => ({ name, type, subType: subType ?? null })))
  assert.equal(gdalInfo(f1Path).layers[0].geometryFields[0].coordinateSystem.projjson.id.code, 4326)
  const f2 = await execute(input, [{ operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:3857' }, { operation: 'convert', driver: 'GeoJSON' }])
  assert.equal(f2.response.status, 200); const f2Path = join(stage, 'f2.geojson'); const referencePath = join(stage, 'reference.geojson'); await writeFile(f2Path, f2.bytes)
  const reference = spawnSync('ogr2ogr', ['-f', 'GeoJSON', '-lco', 'ID_FIELD=id', '-s_srs', 'EPSG:4326', '-t_srs', 'EPSG:3857', referencePath, fileURLToPath(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))], { encoding: 'utf8' })
  assert.equal(reference.status, 0, reference.stderr)
  const actualF2 = coordinatePairs(geojson(f2.bytes)); const referenceF2 = coordinatePairs(geojson(await readFile(referencePath)))
  assert.equal(actualF2.length, referenceF2.length); assert.ok(actualF2.every((pair, index) => Math.hypot(pair[0] - referenceF2[index][0], pair[1] - referenceF2[index][1]) <= 0.001))
  assert.equal(gdalInfo(f2Path).layers[0].geometryFields[0].coordinateSystem.projjson.id.code, 3857)
  const roundTrip = await execute(f2.bytes, [{ operation: 'reproject', sourceCrs: 'EPSG:3857', targetCrs: 'EPSG:4326' }, { operation: 'convert', driver: 'GeoJSON' }])
  assert.equal(roundTrip.response.status, 200, roundTrip.bytes.toString()); const original = coordinatePairs(geojson(input)); const returned = coordinatePairs(geojson(roundTrip.bytes))
  assert.equal(returned.length, original.length); assert.ok(Math.max(...original.map((pair, index) => metresBetween(pair, returned[index]))) <= 0.02)
  const packaged = await execute(input, [{ operation: 'convert', driver: 'GeoJSON' }, { operation: 'package', format: 'zip' }])
  assert.equal(packaged.response.status, 200); assert.equal(packaged.response.headers.get('content-type'), 'application/zip'); assert.equal(packaged.response.headers.get('x-pf204-driver'), 'GeoJSON')
  assert.match(packaged.bytes.subarray(0, 4).toString(), /^PK/)
})

test('PF-204 package-only preserves GeoJSON bytes and semantic driver', async () => {
  const input = await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))
  const packaged = await execute(input, [{ operation: 'package', format: 'zip' }])
  assert.equal(packaged.response.status, 200, packaged.bytes.toString()); assert.equal(packaged.response.headers.get('x-pf204-driver'), 'GeoJSON')
  const archive = join(stage, 'package-only.zip'); await writeFile(archive, packaged.bytes)
  const members = spawnSync('unzip', ['-Z1', archive], { encoding: 'utf8' }); assert.equal(members.status, 0, members.stderr); assert.deepEqual(members.stdout.trim().split('\n'), ['data.geojson', 'manifest.json'])
  const data = spawnSync('unzip', ['-p', archive, 'data.geojson'], { encoding: 'utf8' }); assert.equal(data.status, 0, data.stderr); assert.deepEqual(featureSignature(JSON.parse(data.stdout)), featureSignature(geojson(input)))
  assert.deepEqual(JSON.parse(spawnSync('unzip', ['-p', archive, 'manifest.json'], { encoding: 'utf8' }).stdout), { version: 'pf204-package-v1', driver: 'GeoJSON' })
})

test('PF-204 rejects missing grids, invalid geometry without repair, unknown CRS, nonfinite values, and injection without success hashes', async () => {
  const input = await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))
  for (const operations of [
    [{ operation: 'assign_crs', crs: 'WKT[unsafe]' }],
    [{ operation: 'convert', driver: 'GeoJSON', option: '; rm -rf /' }],
    [{ operation: 'reproject', sourceCrs: 'EPSG:4326', targetCrs: 'EPSG:4326' }],
  ]) {
    const result = await execute(input, operations)
    assert.equal(result.response.status, 400); assert.equal(result.bytes.length > 0, true); assert.equal(result.response.headers.get('x-pf204-output-sha256'), null)
  }
  const nonfinite = await readFile(new URL('fixtures/projectionfinder/vectors/nonfinite-coordinate.geojson', root))
  const invalid = await execute(nonfinite, [{ operation: 'convert', driver: 'GeoJSON' }])
  assert.equal(invalid.response.status, 400); assert.equal(invalid.response.headers.get('x-pf204-output-sha256'), null)
  const missingGrid = await execute(input, [{ operation: 'reproject', sourceCrs: 'EPSG:4267', targetCrs: 'EPSG:4326' }])
  assert.equal(missingGrid.response.status, 400); assert.match(missingGrid.bytes.toString(), /PF204_CRS_GRID_UNAVAILABLE/); assert.equal(missingGrid.response.headers.get('x-pf204-output-sha256'), null)
  const selfIntersecting = await readFile(new URL('fixtures/projectionfinder/vectors/invalid-self-intersection.geojson', root))
  const invalidGeometry = await execute(selfIntersecting, [{ operation: 'convert', driver: 'GeoJSON' }]); assert.equal(invalidGeometry.response.status, 400); assert.equal(invalidGeometry.response.headers.get('x-pf204-output-sha256'), null)
  const repaired = await execute(selfIntersecting, [{ operation: 'repair', strategy: 'make_valid' }, { operation: 'convert', driver: 'GeoJSON' }]); assert.equal(repaired.response.status, 200, repaired.bytes.toString()); const repairedEvidence = JSON.parse(repaired.response.headers.get('x-pf204-fidelity')); assert.ok(repairedEvidence.metrics.RepairInvalidCountBefore > 0); assert.equal(repairedEvidence.metrics.RepairInvalidCountAfter, 0); assert.equal(repairedEvidence.metrics.RepairGeometryChanged, true); const repairedPath = join(stage, 'repaired.geojson'); await writeFile(repairedPath, repaired.bytes)
  assert.match(spawnSync('ogrinfo', ['-ro', '-dialect', 'SQLITE', '-sql', 'SELECT ST_IsValid(geometry) AS valid FROM pf005_invalid_bow_tie', '-features', '-json', repairedPath], { encoding: 'utf8' }).stdout, /"valid":1/)
})

test('PF-204 timeout kills a spawned process group', async () => {
  const childPidFile = join(stage, 'pf204-timeout-child.pid')
  const program = `import importlib.util, subprocess, sys, time; s=importlib.util.spec_from_file_location('server','container/server.py'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); deadline=time.monotonic()+.2; code='import subprocess,sys,time; p=subprocess.Popen([sys.executable,"-c","import time; time.sleep(30)"]); open(${JSON.stringify(childPidFile)}, "w").write(str(p.pid)); p.wait()';\ntry: m.pf204_run([sys.executable,'-c',code], deadline)\nexcept m.ExecutionError as error: print(error.code)`
  const result = spawnSync('python3', ['-c', program], { cwd: conversion, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr); assert.match(result.stdout, /PF204_RESOURCE_LIMIT/)
  const childPid = Number(await readFile(childPidFile, 'utf8'))
  assert.throws(() => process.kill(childPid, 0), /ESRCH/)
})
