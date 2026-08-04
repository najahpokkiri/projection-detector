import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import net from 'node:net'
import { deflateRawSync } from 'node:zlib'
import test from 'node:test'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const root = new URL('../../../', import.meta.url)
const conversion = new URL('../', import.meta.url)
const stage = await mkdtemp(join(tmpdir(), 'pf203-stage-'))
const port = 18080 + Math.floor(Math.random() * 1000)
const image = process.env.PF203_DOCKER_IMAGE
const containerName = `pf203-test-${process.pid}-${port}`
const server = image
  ? spawn('docker', ['run', '--rm', '--name', containerName, '-p', `127.0.0.1:${port}:8080`, '-e', 'PF203_PORT=8080', '-e', 'PF203_TEST_MODE=1', image], { stdio: ['ignore', 'ignore', 'ignore'] })
  : spawn('python3', ['container/server.py'], { cwd: conversion, env: { ...process.env, PF203_STAGE_ROOT: stage, PF203_PORT: String(port), PF203_TEST_MODE: '1' }, stdio: ['ignore', 'ignore', 'ignore'] })

async function ready() {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error('PF203 test Container did not become ready')
}

function digest(bytes) { return createHash('sha256').update(bytes).digest('hex') }

async function inspect(bytes, mimeType, requestedDriver) {
  const response = await fetch(`http://127.0.0.1:${port}/inspect`, {
    method: 'POST',
    headers: {
      'content-type': 'application/octet-stream',
      'x-pf203-job-id': '11111111-1111-4111-8111-111111111111',
      'x-pf203-artifact-id': '11111111-1111-4111-8111-111111111112',
      'x-pf203-mime-type': mimeType,
      'x-pf203-bytes': String(bytes.length),
      'x-pf203-sha256': digest(bytes),
      'x-pf203-driver': requestedDriver,
    },
    body: bytes,
  })
  return { response, body: await response.json() }
}

await ready()
test.after(async () => {
  if (image) spawnSync('docker', ['stop', '-t', '2', containerName], { stdio: 'ignore' })
  else server.kill('SIGTERM')
  await rm(stage, { recursive: true, force: true })
})

const schema = JSON.parse(await readFile(new URL('contracts/projectionfinder/inspection-result.v1.schema.json', root), 'utf8'))
const ajv = new Ajv2020({ strict: true })
addFormats(ajv)
const validateInspection = ajv.compile(schema)

test('PF-203 returns the frozen inspection-result.v1 shape for a licensed GeoJSON vector', async () => {
  const bytes = await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root))
  const { response, body } = await inspect(bytes, 'application/geo+json', 'GeoJSON')
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(validateInspection(body.result), true, JSON.stringify(validateInspection.errors))
  assert.equal(body.result.driver, 'GeoJSON')
  assert.equal(body.result.layers[0].featureCount, 3)
  assert.deepEqual(body.result.extent, [12.48, 41.88, 12.51, 41.91])
  assert.equal(body.result.crs.authority, 'EPSG:4326')
  assert.deepEqual(body.result.warnings, [])
  assert.equal(body.result.layers[0].valid, true)
  assert.deepEqual(body.result.layers[0].geometryTypes, ['LINESTRING', 'POINT', 'POLYGON'])
  assert.equal(body.result.crs.axisOrder, 'xy')
  assert.equal(body.result.recommendedRuntime, 'local')
})

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) {
    value ^= byte
    for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  }
  return (value ^ 0xffffffff) >>> 0
}

function zipBytes(entries, { prefix = Buffer.alloc(0), trailing = Buffer.alloc(0), eocdComment = Buffer.alloc(0) } = {}) {
  const parts = [prefix]; let offset = prefix.length; const central = []
  for (const entry of entries) {
    const name = Buffer.from(entry.name); const centralName = Buffer.from(entry.centralName ?? entry.name); const data = Buffer.from(entry.data ?? ''); const method = entry.method ?? 0
    let compressed = method === 8 ? deflateRawSync(data) : data
    if (entry.truncate) compressed = compressed.subarray(0, Math.max(0, compressed.length - entry.truncate))
    const crc = entry.crc ?? crc32(data); const flags = entry.flags ?? 0; const localExtra = Buffer.from(entry.localExtra ?? ''); const centralExtra = Buffer.from(entry.centralExtra ?? ''); const comment = Buffer.from(entry.comment ?? '')
    const localNeeded = entry.localNeeded ?? 20; const centralNeeded = entry.centralNeeded ?? localNeeded; const localTime = entry.localTime ?? 0; const centralTime = entry.centralTime ?? localTime; const localDate = entry.localDate ?? 0; const centralDate = entry.centralDate ?? localDate
    const local = Buffer.alloc(30); local.write('PK\x03\x04'); local.writeUInt16LE(localNeeded, 4); local.writeUInt16LE(flags, 6); local.writeUInt16LE(method, 8); local.writeUInt16LE(localTime, 10); local.writeUInt16LE(localDate, 12); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26); local.writeUInt16LE(localExtra.length, 28)
    parts.push(local, name, localExtra, compressed)
    const madeBy = entry.madeBy ?? 0x0314
    const external = entry.external ?? ((madeBy >>> 8) === 3 ? 0o100644 * 65536 : 0)
    const directory = Buffer.alloc(46); directory.write('PK\x01\x02'); directory.writeUInt16LE(madeBy, 4); directory.writeUInt16LE(centralNeeded, 6); directory.writeUInt16LE(flags, 8); directory.writeUInt16LE(method, 10); directory.writeUInt16LE(centralTime, 12); directory.writeUInt16LE(centralDate, 14); directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(compressed.length, 20); directory.writeUInt32LE(data.length, 24); directory.writeUInt16LE(centralName.length, 28); directory.writeUInt16LE(centralExtra.length, 30); directory.writeUInt16LE(comment.length, 32); directory.writeUInt32LE(external >>> 0, 38); directory.writeUInt32LE(entry.localOffset ?? offset, 42)
    central.push(directory, centralName, centralExtra, comment); offset += local.length + name.length + localExtra.length + compressed.length
  }
  const directory = Buffer.concat(central); const eocd = Buffer.alloc(22); eocd.write('PK\x05\x06'); eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10); eocd.writeUInt32LE(directory.length, 12); eocd.writeUInt32LE(offset, 16); eocd.writeUInt16LE(eocdComment.length, 20)
  return Buffer.concat([...parts, directory, eocd, eocdComment, trailing])
}

function zipLocal(name, data) {
  const rawName = Buffer.from(name); const rawData = Buffer.from(data); const local = Buffer.alloc(30); const crc = crc32(rawData)
  local.write('PK\x03\x04'); local.writeUInt16LE(20, 4); local.writeUInt32LE(crc, 14); local.writeUInt32LE(rawData.length, 18); local.writeUInt32LE(rawData.length, 22); local.writeUInt16LE(rawName.length, 26)
  return Buffer.concat([local, rawName, rawData])
}
function zipCentral(name, data, offset) {
  const rawName = Buffer.from(name); const rawData = Buffer.from(data); const directory = Buffer.alloc(46); const crc = crc32(rawData)
  directory.write('PK\x01\x02'); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6); directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(rawData.length, 20); directory.writeUInt32LE(rawData.length, 24); directory.writeUInt16LE(rawName.length, 28); directory.writeUInt32LE(offset, 42)
  return Buffer.concat([directory, rawName])
}
/** Two independently matching local/central records whose data spans overlap by one byte. */
function overlappingZip() {
  const memberB = zipLocal('b', 'BC'); const memberAData = memberB.subarray(0, memberB.length - 1); const memberA = zipLocal('a', memberAData)
  const central = Buffer.concat([zipCentral('a', memberAData, 0), zipCentral('b', 'BC', 31)]); const eocd = Buffer.alloc(22)
  eocd.write('PK\x05\x06'); eocd.writeUInt16LE(2, 8); eocd.writeUInt16LE(2, 10); eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(64, 16)
  assert.equal(memberA.length, 63); assert.equal(memberB.length, 33)
  return Buffer.concat([memberA.subarray(0, 31), memberB, central, eocd])
}

function emptyTiff({ big = false, bigEndian = false, trailing = Buffer.alloc(0) } = {}) {
  const u16 = bigEndian ? 'writeUInt16BE' : 'writeUInt16LE'; const u32 = bigEndian ? 'writeUInt32BE' : 'writeUInt32LE'; const u64 = bigEndian ? 'writeBigUInt64BE' : 'writeBigUInt64LE'
  if (big) { const bytes = Buffer.alloc(32); bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](43, 2); bytes[u16](8, 4); bytes[u64](16n, 8); return Buffer.concat([bytes, trailing]) }
  const bytes = Buffer.alloc(14); bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](42, 2); bytes[u32](8, 4); return Buffer.concat([bytes, trailing])
}
function singleEntryTiff({ big = false, bigEndian = false, tag = 270, type = 3, count = 1, value = 1, slack = Buffer.alloc(0) } = {}) {
  const u16 = bigEndian ? 'writeUInt16BE' : 'writeUInt16LE'; const u32 = bigEndian ? 'writeUInt32BE' : 'writeUInt32LE'; const u64 = bigEndian ? 'writeBigUInt64BE' : 'writeBigUInt64LE'
  if (big) {
    const bytes = Buffer.alloc(52); bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](43, 2); bytes[u16](8, 4); bytes[u64](16n, 8); bytes[u64](1n, 16); bytes[u16](tag, 24); bytes[u16](type, 26); bytes[u64](BigInt(count), 28)
    if (type === 3) bytes[u16](value, 36); else if (type === 4) bytes[u32](value, 36); else bytes[36] = value
    slack.copy(bytes, 36 + (type === 3 ? 2 : type === 4 ? 4 : 1)); return bytes
  }
  const bytes = Buffer.alloc(26); bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](42, 2); bytes[u32](8, 4); bytes[u16](1, 8); bytes[u16](tag, 10); bytes[u16](type, 12); bytes[u32](count, 14)
  if (type === 3) bytes[u16](value, 18); else if (type === 4) bytes[u32](value, 18); else bytes[18] = value
  slack.copy(bytes, 18 + (type === 3 ? 2 : type === 4 ? 4 : 1)); return bytes
}
function extendedTimestamp(flags, ...timestamps) {
  const value = Buffer.alloc(1 + timestamps.length * 4); value[0] = flags; timestamps.forEach((timestamp, index) => value.writeUInt32LE(timestamp, 1 + index * 4))
  const field = Buffer.alloc(4 + value.length); field.writeUInt16LE(0x5455, 0); field.writeUInt16LE(value.length, 2); value.copy(field, 4); return field
}
function zipExtra(tag, value) {
  const field = Buffer.alloc(4 + value.length); field.writeUInt16LE(tag, 0); field.writeUInt16LE(value.length, 2); value.copy(field, 4); return field
}
function unicodePathExtra(rawName, replacement) {
  const utf8 = Buffer.from(replacement); const value = Buffer.alloc(5 + utf8.length)
  value[0] = 1; value.writeUInt32LE(crc32(Buffer.from(rawName)), 1); utf8.copy(value, 5)
  return zipExtra(0x7075, value)
}
function unixUidGid(uid = 502, gid = 20) {
  const value = Buffer.alloc(11); value[0] = 1; value[1] = 4; value.writeUInt32LE(uid, 2); value[6] = 4; value.writeUInt32LE(gid, 7)
  return zipExtra(0x7875, value)
}
function markerTiff(marker) {
  const data = Buffer.from(`${marker}\0`); const bytes = Buffer.alloc(26); bytes.write('II'); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4); bytes.writeUInt16LE(1, 8); bytes.writeUInt16LE(270, 10); bytes.writeUInt16LE(2, 12); bytes.writeUInt32LE(data.length, 14); bytes.writeUInt32LE(26, 18); return Buffer.concat([bytes, data])
}
function duplicateTagTiff() {
  const bytes = Buffer.alloc(38); bytes.write('II'); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4); bytes.writeUInt16LE(2, 8)
  for (const at of [10, 22]) { bytes.writeUInt16LE(256, at); bytes.writeUInt16LE(4, at + 2); bytes.writeUInt32LE(1, at + 4); bytes.writeUInt32LE(1, at + 8) }
  return bytes
}
function overlappingTiff() {
  const bytes = Buffer.alloc(38); bytes.write('II'); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4); bytes.writeUInt16LE(2, 8)
  for (const [at, tag, value] of [[10, 273, 8], [22, 279, 1]]) { bytes.writeUInt16LE(tag, at); bytes.writeUInt16LE(4, at + 2); bytes.writeUInt32LE(1, at + 4); bytes.writeUInt32LE(value, at + 8) }
  return bytes
}
function zeroLengthStripTiff() {
  const bytes = Buffer.alloc(40, 0xaa); bytes.write('II'); bytes.writeUInt16LE(42, 2); bytes.writeUInt32LE(8, 4); bytes.writeUInt16LE(2, 8)
  for (const [at, tag, value] of [[10, 273, 38], [22, 279, 0]]) { bytes.writeUInt16LE(tag, at); bytes.writeUInt16LE(4, at + 2); bytes.writeUInt32LE(1, at + 4); bytes.writeUInt32LE(value, at + 8) }
  return bytes
}
function shortStripTiff({ bigEndian = false } = {}) {
  const bytes = Buffer.alloc(201); const u16 = bigEndian ? 'writeUInt16BE' : 'writeUInt16LE'; const u32 = bigEndian ? 'writeUInt32BE' : 'writeUInt32LE'
  bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](42, 2); bytes[u32](8, 4); bytes[u16](9, 8)
  const tags = [[256, 4, 1, 1], [257, 4, 1, 1], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 1], [273, 3, 1, 200], [277, 3, 1, 1], [278, 4, 1, 1], [279, 3, 1, 1]]
  for (const [index, [tag, type, count, value]] of tags.entries()) {
    const at = 10 + index * 12; bytes[u16](tag, at); bytes[u16](type, at + 2); bytes[u32](count, at + 4)
    if (type === 3) bytes[u16](value, at + 8); else bytes[u32](value, at + 8)
  }
  bytes[200] = 127
  return bytes
}
function positiveArrayTiff({ big = false, bigEndian = false, type, storage, layout }) {
  const u16 = bigEndian ? 'writeUInt16BE' : 'writeUInt16LE'; const u32 = bigEndian ? 'writeUInt32BE' : 'writeUInt32LE'; const u64 = bigEndian ? 'writeBigUInt64BE' : 'writeBigUInt64LE'
  const width = layout === 'tile' ? (storage === 'inline' ? 16 : 32) : 1
  const count = storage === 'inline' ? 1 : (type === 3 ? 3 : 2)
  const height = layout === 'tile' ? 16 : count; const typeWidth = { 3: 2, 4: 4, 16: 8 }[type]
  const countSize = big ? 8 : 2; const entrySize = big ? 20 : 12; const valueSize = big ? 8 : 4; const ifd = big ? 16 : 8
  const offsetTag = layout === 'tile' ? 324 : 273; const byteCountTag = layout === 'tile' ? 325 : 279
  const tags = layout === 'tile'
    ? [[256, 4, [width]], [257, 4, [height]], [258, 3, [8]], [259, 3, [1]], [262, 3, [1]], [277, 3, [1]], [322, 4, [16]], [323, 4, [16]], [offsetTag, type, null], [byteCountTag, type, null]]
    : [[256, 4, [width]], [257, 4, [height]], [258, 3, [8]], [259, 3, [1]], [262, 3, [1]], [offsetTag, type, null], [277, 3, [1]], [278, 4, [1]], [byteCountTag, type, null]]
  const ifdEnd = ifd + countSize + tags.length * entrySize + valueSize
  const arraysAt = Math.ceil(ifdEnd / typeWidth) * typeWidth; const byteCountsAt = arraysAt + count * typeWidth
  const payloadAt = Math.max(big ? 512 : 256, byteCountsAt + count * typeWidth)
  const payloadLength = layout === 'tile' ? 256 : 1
  const offsets = Array.from({ length: count }, (_, index) => payloadAt + index * payloadLength)
  const byteCounts = Array.from({ length: count }, () => payloadLength)
  const bytes = Buffer.alloc(payloadAt + count * payloadLength)
  bytes.write(bigEndian ? 'MM' : 'II'); bytes[u16](big ? 43 : 42, 2)
  if (big) { bytes[u16](8, 4); bytes[u64](BigInt(ifd), 8); bytes[u64](BigInt(tags.length), ifd) } else { bytes[u32](ifd, 4); bytes[u16](tags.length, ifd) }
  const writeValue = (at, kind, value) => {
    if (kind === 3) bytes[u16](value, at)
    else if (kind === 4) bytes[u32](value, at)
    else bytes[u64](BigInt(value), at)
  }
  for (const [index, [tag, kind, values]] of tags.entries()) {
    const at = ifd + countSize + index * entrySize; const isOffsets = tag === offsetTag; const actual = values ?? (isOffsets ? offsets : byteCounts)
    bytes[u16](tag, at); bytes[u16](kind, at + 2)
    if (big) bytes[u64](BigInt(actual.length), at + 4); else bytes[u32](actual.length, at + 4)
    const valueAt = at + (big ? 12 : 8)
    if (actual.length * typeWidth <= valueSize) writeValue(valueAt, kind, actual[0])
    else writeValue(valueAt, big ? 16 : 4, isOffsets ? arraysAt : byteCountsAt)
  }
  if (storage === 'out-of-line') {
    offsets.forEach((value, index) => writeValue(arraysAt + index * typeWidth, type, value))
    byteCounts.forEach((value, index) => writeValue(byteCountsAt + index * typeWidth, type, value))
  }
  for (const offset of offsets) bytes.fill(127, offset, offset + payloadLength)
  return bytes
}
function tiffZipPolyglot() {
  const bytes = shortStripTiff(); const localOffset = 140; const local = Buffer.alloc(31); local.write('PK\x03\x04'); local.writeUInt16LE(20, 4); local.writeUInt16LE(1, 26); local.write('x', 30)
  local.copy(bytes, localOffset)
  const central = Buffer.alloc(47); central.write('PK\x01\x02'); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(1, 28); central.writeUInt32LE(localOffset, 42); const centralOffset = bytes.length; const eocd = Buffer.alloc(22)
  central.write('x', 46); eocd.write('PK\x05\x06'); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(central.length, 12); eocd.writeUInt32LE(centralOffset, 16)
  return Buffer.concat([bytes, central, eocd])
}

function rawRequest(payload) {
  return new Promise((resolve, reject) => {
    const client = net.createConnection({ host: '127.0.0.1', port }); const chunks = []
    client.on('connect', () => client.end(payload)); client.on('data', (chunk) => chunks.push(chunk)); client.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); client.on('error', reject)
  })
}

test('PF-203 rejects deterministic ZIP polyglots, local-central ambiguity, duplicate names, and trailing junk before GDAL', async () => {
  const probes = [
    zipBytes([{ name: 'x.txt' }], { prefix: Buffer.from('MZ') }),
    zipBytes([{ name: 'x.txt', centralName: 'y.txt' }]),
    zipBytes([{ name: 'x.txt' }, { name: 'x.txt' }]),
    zipBytes([{ name: 'x.txt' }], { trailing: Buffer.from('not-zip') }),
  ]
  for (const bytes of probes) {
    const { response, body } = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(response.status, 400); assert.deepEqual(body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
  }
})

test('PF-203 rejects every duplicated ZIP local/central header divergence before GDAL', async () => {
  const probes = [
    [zipBytes([{ name: 'x.txt', localNeeded: 20, centralNeeded: 10 }]), 'zip_local_central'],
    [zipBytes([{ name: 'x.txt', localTime: 1, centralTime: 2 }]), 'zip_local_central'],
    [zipBytes([{ name: 'x.txt', localDate: 1, centralDate: 2 }]), 'zip_local_central'],
    [zipBytes([{ name: 'x.txt', localExtra: extendedTimestamp(3, 1, 9), centralExtra: extendedTimestamp(1, 2) }]), 'zip_local_central'],
  ]
  for (const [bytes, stage] of probes) {
    const result = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(result.response.status, 400); assert.deepEqual(result.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
    assert.equal(result.response.headers.get('x-pf203-test-stage'), stage)
  }
  const normalized = await inspect(zipBytes([{ name: 'x.txt', localExtra: extendedTimestamp(3, 1, 9), centralExtra: extendedTimestamp(1, 1) }]), 'application/zip', 'ESRI Shapefile')
  // The explicit allowlist normalizes local-only atime while retaining the
  // semantically duplicated mtime; this reaches the Shapefile type gate.
  assert.equal(normalized.response.status, 400)
  assert.deepEqual(normalized.body, { ok: false, code: 'PF203_UNSUPPORTED_INPUT' })
})

test('PF-203 rejects Unicode-path parser overrides before GDAL even when local and central extras are identical', async () => {
  const entries = ['shp', 'shx', 'dbf'].map((extension) => {
    const rawName = `safe.${extension}`; const extra = unicodePathExtra(rawName, `../escape.${extension}`)
    return { name: rawName, data: extension, localExtra: extra, centralExtra: extra }
  })
  const bytes = zipBytes(entries); const path = join(stage, 'unicode-path-override.zip'); await writeFile(path, bytes)
  const infoZip = spawnSync('unzip', ['-Z', '-1', path], { encoding: 'utf8' })
  assert.equal(infoZip.status, 0, infoZip.stderr)
  assert.match(infoZip.stdout, /^\.\.\/escape\.shp$/m)
  const denied = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
  assert.equal(denied.response.status, 400); assert.deepEqual(denied.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
  assert.equal(denied.response.headers.get('x-pf203-test-stage'), 'zip_extra')
})

test('PF-203 admits only timestamp and canonical v1 UID/GID extras and rejects every other extra-field form', async () => {
  const uidGid = unixUidGid(); const localAllowed = Buffer.concat([extendedTimestamp(3, 1, 9), uidGid]); const centralAllowed = Buffer.concat([extendedTimestamp(1, 1), uidGid])
  const allowed = await inspect(zipBytes([{ name: 'x.txt', localExtra: localAllowed, centralExtra: centralAllowed }]), 'application/zip', 'ESRI Shapefile')
  assert.equal(allowed.response.status, 400); assert.deepEqual(allowed.body, { ok: false, code: 'PF203_UNSUPPORTED_INPUT' })

  const duplicateTimestamp = Buffer.concat([extendedTimestamp(1, 1), extendedTimestamp(1, 1)])
  const malformedUidGid = zipExtra(0x7875, Buffer.from([1, 4, 0, 0, 0, 0, 3, 0, 0, 0]))
  const probes = [
    zipBytes([{ name: 'unicode-comment.txt', localExtra: zipExtra(0x6375, Buffer.from('x')), centralExtra: zipExtra(0x6375, Buffer.from('x')) }]),
    zipBytes([{ name: 'unknown-extra.txt', localExtra: zipExtra(0xfffe, Buffer.alloc(0)), centralExtra: zipExtra(0xfffe, Buffer.alloc(0)) }]),
    zipBytes([{ name: 'duplicate-central.txt', localExtra: extendedTimestamp(1, 1), centralExtra: duplicateTimestamp }]),
    zipBytes([{ name: 'duplicate-local.txt', localExtra: duplicateTimestamp, centralExtra: extendedTimestamp(1, 1) }]),
    zipBytes([{ name: 'malformed-timestamp.txt', localExtra: zipExtra(0x5455, Buffer.from([1])), centralExtra: zipExtra(0x5455, Buffer.from([1])) }]),
    zipBytes([{ name: 'malformed-uid-gid.txt', localExtra: malformedUidGid, centralExtra: malformedUidGid }]),
  ]
  for (const bytes of probes) {
    const denied = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(denied.response.status, 400); assert.deepEqual(denied.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
    assert.equal(denied.response.headers.get('x-pf203-test-stage'), 'zip_extra')
  }

  for (const [method, version] of [[0, 21], [8, 21]]) {
    const denied = await inspect(zipBytes([{ name: `version-${method}.txt`, method, localNeeded: version, centralNeeded: version }]), 'application/zip', 'ESRI Shapefile')
    assert.equal(denied.response.status, 400); assert.deepEqual(denied.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
    assert.equal(denied.response.headers.get('x-pf203-test-stage'), 'zip_version_needed')
  }
})

test('PF-203 closes on ambiguous HTTP framing, duplicate identity headers, zero bytes, partial/mismatched bodies, and extra bytes', async () => {
  const headers = (length, extra = '') => `POST /inspect HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/octet-stream\r\nContent-Length: ${length}\r\nx-pf203-job-id: 11111111-1111-4111-8111-111111111111\r\nx-pf203-artifact-id: 11111111-1111-4111-8111-111111111112\r\nx-pf203-mime-type: application/geo+json\r\nx-pf203-bytes: ${length}\r\nx-pf203-sha256: ${digest(Buffer.from(extra || 'x'.repeat(length)))}\r\nx-pf203-driver: GeoJSON\r\n`
  const cases = [
    `${headers(1)}Transfer-Encoding: chunked\r\n\r\nx`,
    `${headers(1)}Content-Length: 1\r\n\r\nx`,
    `${headers(0)}\r\n`,
    `${headers(2)}\r\nx`,
    `${headers(1, 'xy')}\r\nxy`,
    ...['content-type', 'x-pf203-job-id', 'x-pf203-artifact-id', 'x-pf203-mime-type', 'x-pf203-bytes', 'x-pf203-sha256', 'x-pf203-driver'].map((name) => `${headers(1)}${name}: ${name === 'content-type' || name === 'x-pf203-mime-type' ? 'application/geo+json' : name === 'x-pf203-job-id' ? '11111111-1111-4111-8111-111111111111' : name === 'x-pf203-artifact-id' ? '11111111-1111-4111-8111-111111111112' : name === 'x-pf203-bytes' ? '1' : name === 'x-pf203-sha256' ? digest(Buffer.from('x')) : 'GeoJSON'}\r\n\r\nx`),
  ]
  for (const payload of cases) {
    const response = await rawRequest(payload)
    assert.match(response, /HTTP\/1\.1 400/); assert.match(response, /PF203_INVALID_REQUEST/); assert.match(response, /Connection: close/i)
  }
})

test('PF-203 emits bounded validity and safe warning without returning raw geometry', async () => {
  const bytes = Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { secret: 'never returned' }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]] } }] }))
  const { response, body } = await inspect(bytes, 'application/geo+json', 'GeoJSON')
  assert.equal(response.status, 200); assert.equal(body.result.layers[0].valid, false); assert.deepEqual(body.result.warnings, ['PF203_INVALID_GEOMETRY'])
  assert.equal(body.result.recommendedRuntime, 'server')
  assert.doesNotMatch(JSON.stringify(body), /never returned|coordinates/)
})

test('PF-203 safely stages and inspects the licensed Shapefile ZIP vector fixture', async () => {
  const bytes = await readFile(new URL('src/__tests__/fixtures/real-world/ne_110m_admin_0_countries.zip', root))
  const { response, body } = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(validateInspection(body.result), true, JSON.stringify(validateInspection.errors))
  assert.equal(body.result.driver, 'ESRI Shapefile')
  assert.equal(body.result.container, 'ZIP')
  assert.ok(body.result.layers[0].featureCount > 100)
  assert.equal(body.result.crs.authority, 'EPSG:4326')
})

test('PF-203 admits a safe explicit directory wrapping the licensed Shapefile and denies unsafe directory records', async () => {
  const fixture = new URL('src/__tests__/fixtures/real-world/ne_110m_admin_0_countries.zip', root)
  const extracted = join(stage, 'directory-fixture'); const wrapped = join(stage, 'directory-fixture.zip')
  assert.equal(spawnSync('mkdir', ['-p', join(extracted, 'folder')]).status, 0)
  const unzip = spawnSync('unzip', ['-q', fixture.pathname, '-d', join(extracted, 'folder')], { encoding: 'utf8' })
  assert.equal(unzip.status, 0, unzip.stderr)
  const zip = spawnSync('zip', ['-q', '-r', wrapped, 'folder'], { cwd: extracted, encoding: 'utf8' })
  assert.equal(zip.status, 0, zip.stderr)
  const safe = await inspect(await readFile(wrapped), 'application/zip', 'ESRI Shapefile')
  assert.equal(safe.response.status, 200); assert.equal(safe.body.ok, true)

  const directory = 0o40755 * 65536
  const unsafe = [
    [zipBytes([{ name: 'folder/', data: 'payload', external: directory }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'file.txt', data: 'ordinary file', external: 0o100644 * 65536 + 0x10 }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: '../', external: directory }]), 'PF203_ARCHIVE_UNSAFE_PATH'],
    [zipBytes([{ name: 'folder/', external: 0o120777 * 65536 }]), 'PF203_ARCHIVE_LINK'],
    [zipBytes([{ name: 'folder/', external: 0o060600 * 65536 }]), 'PF203_ARCHIVE_LINK'],
    [zipBytes([{ name: 'folder/', external: directory }, { name: 'folder/', external: directory }]), 'PF203_ARCHIVE_MALFORMED'],
  ]
  for (const [bytes, code] of unsafe) {
    const result = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(result.response.status, 400); assert.deepEqual(result.body, { ok: false, code })
  }
})

test('PF-203 returns the frozen inspection-result.v1 shape for a bounded GeoTIFF raster derived from the licensed descriptor', async () => {
  const descriptor = JSON.parse(await readFile(new URL('fixtures/projectionfinder/rasters/multiband-continuous.raster.json', root), 'utf8'))
  const raster = join(stage, 'test-raster.tif')
  const created = spawnSync('gdal_create', ['-of', 'GTiff', '-outsize', String(descriptor.dimensions[0]), String(descriptor.dimensions[1]), '-bands', '3', '-ot', 'UInt16', '-a_srs', descriptor.crs, '-a_ullr', '0', '80', '80', '0', '-co', 'TILED=YES', '-co', 'COMPRESS=LZW', raster], { encoding: 'utf8' })
  assert.equal(created.status, 0, created.stderr)
  const bytes = await readFile(raster)
  const { response, body } = await inspect(bytes, 'image/tiff', 'GTiff')
  assert.equal(response.status, 200)
  assert.equal(body.ok, true)
  assert.equal(validateInspection(body.result), true, JSON.stringify(validateInspection.errors))
  assert.equal(body.result.driver, 'GeoTIFF')
  assert.equal(body.result.bands.length, 3)
  assert.equal(body.result.bands[0].dataType, 'UInt16')
  assert.equal(body.result.crs.authority, 'EPSG:3857')
  const polyglot = await inspect(Buffer.concat([bytes, Buffer.from('trailing-payload')]), 'image/tiff', 'GTiff')
  assert.equal(polyglot.response.status, 400)
  assert.deepEqual(polyglot.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
})

test('PF-203 denies the licensed archive traversal, link, encryption, nesting, ratio, and malformed probes before GDAL', async () => {
  const { verifyCorpus } = await import(new URL('scripts/fixture-verify.mjs', root))
  await verifyCorpus()
  const expected = new Map([
    ['traversal.zip', 'PF203_ARCHIVE_UNSAFE_PATH'],
    ['absolute-path.zip', 'PF203_ARCHIVE_UNSAFE_PATH'],
    ['symlink-metadata.zip', 'PF203_ARCHIVE_LINK'],
    ['encrypted-flag.zip', 'PF203_ARCHIVE_ENCRYPTED'],
    ['nested.zip', 'PF203_ARCHIVE_NESTED'],
    ['declared-expansion-ratio.zip', 'PF203_ARCHIVE_EXPANSION_RATIO'],
    ['truncated.zip', 'PF203_ARCHIVE_MALFORMED'],
  ])
  for (const [name, code] of expected) {
    const bytes = await readFile(new URL(`fixtures/projectionfinder/generated/${name}`, root))
    const { response, body } = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(response.status, 400, name)
    assert.deepEqual(body, { ok: false, code }, name)
  }
})

test('PF-203 admits every RFC 7946 root geometry and counts nested root GeometryCollection coordinates', async () => {
  const roots = [
    { type: 'Point', coordinates: [0, 0] }, { type: 'MultiPoint', coordinates: [[0, 0], [1, 1]] }, { type: 'LineString', coordinates: [[0, 0], [1, 1]] },
    { type: 'MultiLineString', coordinates: [[[0, 0], [1, 1]]] }, { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
    { type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]] }, { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [0, 0] }] },
  ]
  for (const rootGeometry of roots) {
    const rootResult = await inspect(Buffer.from(JSON.stringify(rootGeometry)), 'application/geo+json', 'GeoJSON')
    assert.equal(rootResult.response.status, 200, rootGeometry.type); assert.equal(rootResult.body.ok, true, rootGeometry.type)
  }
  const collection = { type: 'GeometryCollection', geometries: Array.from({ length: 3001 }, (_, index) => ({ type: 'Point', coordinates: [index, index] })) }
  const oversized = await inspect(Buffer.from(JSON.stringify(collection)), 'application/geo+json', 'GeoJSON')
  assert.equal(oversized.response.status, 200)
  assert.equal(oversized.body.result.recommendedRuntime, 'server')
  const legacy = { type: 'FeatureCollection', crs: { type: 'name', properties: { name: 'EPSG:4326' } }, features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [12.5, 41.9] } }] }
  const legacyResult = await inspect(Buffer.from(JSON.stringify(legacy)), 'application/geo+json', 'GeoJSON')
  assert.equal(legacyResult.response.status, 200)
  assert.equal(legacyResult.body.result.crs.status, 'ambiguous')
  assert.equal(legacyResult.body.result.crs.axisOrder, 'unknown')
  assert.equal(legacyResult.body.result.crs.requiresConfirmation, true)
  assert.equal(legacyResult.body.result.recommendedRuntime, 'server')
})

test('PF-203 functionally denies corrupt and structurally unsafe ZIP streams, including full-stream nested signatures', async () => {
  const zip64Extra = Buffer.from([1, 0, 0, 0])
  const overlap = await inspect(overlappingZip(), 'application/zip', 'ESRI Shapefile')
  assert.equal(overlap.response.status, 400); assert.deepEqual(overlap.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
  assert.equal(overlap.response.headers.get('x-pf203-test-stage'), 'zip_interval_overlap')
  const probes = [
    [zipBytes([{ name: 'strong-encryption-flag.txt', data: 'x', flags: 0x40 }]), 'PF203_ARCHIVE_ENCRYPTED'],
    [zipBytes([{ name: 'crc.txt', data: 'x', crc: 0 }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'deflate.txt', data: 'compressed payload', method: 8, truncate: 1 }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'comment.txt', data: 'x', comment: 'member-comment' }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'comment.txt', data: 'x' }], { eocdComment: Buffer.from('eocd-comment') }), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'zip64.txt', data: 'x', centralExtra: zip64Extra }]), 'PF203_ARCHIVE_MALFORMED'],
    [zipBytes([{ name: 'after-512.txt', data: Buffer.concat([Buffer.alloc(513), Buffer.from('PK\x03\x04')]) }]), 'PF203_ARCHIVE_NESTED'],
    [zipBytes([{ name: 'boundary.txt', data: Buffer.concat([Buffer.alloc(65534), Buffer.from('PK\x03\x04')]) }]), 'PF203_ARCHIVE_NESTED'],
    [zipBytes([{ name: 'seven-zip-boundary.txt', data: Buffer.concat([Buffer.alloc(65531), Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])]) }]), 'PF203_ARCHIVE_NESTED'],
    [zipBytes([{ name: 'tar-decoy-then-nested.txt', data: (() => { const value = Buffer.alloc(770); value.write('ustar', 1); value.write('ustar', 769); return value })() }]), 'PF203_ARCHIVE_NESTED'],
    [zipBytes([{ name: 'tar-boundary.txt', data: Buffer.concat([Buffer.alloc(65534), Buffer.from('ustar')]) }]), 'PF203_ARCHIVE_NESTED'],
  ]
  for (const [bytes, code] of probes) {
    const result = await inspect(bytes, 'application/zip', 'ESRI Shapefile')
    assert.equal(result.response.status, 400)
    assert.deepEqual(result.body, { ok: false, code })
  }
})

test('PF-203 functionally rejects unsafe TIFF layouts and passes a bounded BigTIFF structure to the fixed driver', async () => {
  const invalidBig = emptyTiff({ big: true }); invalidBig.writeUInt16LE(4, 4)
  const malformed = [duplicateTagTiff(), overlappingTiff(), zeroLengthStripTiff(), emptyTiff({ trailing: Buffer.from('trailing') }), invalidBig]
  for (const bytes of malformed) {
    const result = await inspect(bytes, 'image/tiff', 'GTiff')
    assert.equal(result.response.status, 400)
    assert.deepEqual(result.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
  }
  for (const bytes of [emptyTiff({ big: true }), emptyTiff({ big: true, bigEndian: true })]) {
    const boundedBig = await inspect(bytes, 'image/tiff', 'GTiff')
    assert.equal(boundedBig.response.status, 400)
    assert.deepEqual(boundedBig.body, { ok: false, code: 'PF203_GDAL_REJECTED' })
  }
})

test('PF-203 denies cross-endian TIFF magic, zero counts, and nonzero inline padding before GDAL', async () => {
  const mismatchedMagic = [
    [Buffer.from('II\x00*\x08\x00\x00\x00', 'binary'), 'classic little marker with big magic'],
    [Buffer.from('MM*\x00\x00\x00\x00\x08', 'binary'), 'classic big marker with little magic'],
    [Buffer.from('II\x00+\x08\x00\x00\x00\x00\x00\x00\x00', 'binary'), 'BigTIFF little marker with big magic'],
    [Buffer.from('MM+\x00\x00\x08\x00\x00\x00\x00\x00\x00', 'binary'), 'BigTIFF big marker with little magic'],
  ]
  for (const [bytes, name] of mismatchedMagic) {
    const result = await inspect(bytes, 'image/tiff', 'GTiff')
    assert.equal(result.response.status, 400, name); assert.deepEqual(result.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' }, name)
    assert.equal(result.response.headers.get('x-pf203-test-stage'), 'tiff_header', name)
  }
  const structuralProbes = [
    [singleEntryTiff({ count: 0 }), 'tiff_ifd_entry'],
    [singleEntryTiff({ bigEndian: true, count: 0 }), 'tiff_ifd_entry'],
    [singleEntryTiff({ slack: Buffer.from('PK', 'binary') }), 'tiff_inline'],
    [singleEntryTiff({ bigEndian: true, slack: Buffer.from('PK', 'binary') }), 'tiff_inline'],
    [singleEntryTiff({ big: true, slack: Buffer.from('PK\x03\x04', 'binary') }), 'tiff_inline'],
    [singleEntryTiff({ big: true, bigEndian: true, slack: Buffer.from('PK\x03\x04', 'binary') }), 'tiff_inline'],
  ]
  for (const [bytes, stage] of structuralProbes) {
    const result = await inspect(bytes, 'image/tiff', 'GTiff')
    assert.equal(result.response.status, 400); assert.deepEqual(result.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
    assert.equal(result.response.headers.get('x-pf203-test-stage'), stage)
  }
})

test('PF-203 accepts legal SHORT strip arrays in both TIFF byte orders and blocks a GDAL/ZIP polyglot before GDAL', async () => {
  for (const [name, bytes] of [['little', shortStripTiff()], ['big', shortStripTiff({ bigEndian: true })]]) {
    const path = join(stage, `short-strip-${name}.tif`); await writeFile(path, bytes)
    const gdal = spawnSync('gdalinfo', ['-json', path], { encoding: 'utf8' })
    assert.equal(gdal.status, 0, gdal.stderr)
    const result = await inspect(bytes, 'image/tiff', 'GTiff')
    assert.equal(result.response.status, 200); assert.equal(result.body.ok, true)
  }

  const bytes = tiffZipPolyglot(); const path = join(stage, 'tiff-zip-polyglot.tif'); await writeFile(path, bytes)
  const gdal = spawnSync('gdalinfo', ['-json', path], { encoding: 'utf8' }); assert.equal(gdal.status, 0, gdal.stderr)
  const unzip = spawnSync('unzip', ['-t', path], { encoding: 'utf8' }); assert.equal(unzip.status, 0, unzip.stderr)
  const denied = await inspect(bytes, 'image/tiff', 'GTiff')
  assert.equal(denied.response.status, 400); assert.deepEqual(denied.body, { ok: false, code: 'PF203_ARCHIVE_MALFORMED' })
  assert.equal(denied.response.headers.get('x-pf203-test-stage'), 'tiff_layout')
})

test('PF-203 admits the finite legal TIFF strip/tile array layouts through the pre-GDAL firewall', async () => {
  const layouts = [
    ['classic-short-inline-strip', { type: 3, storage: 'inline', layout: 'strip' }],
    ['classic-short-out-of-line-strip', { type: 3, storage: 'out-of-line', layout: 'strip' }],
    ['classic-long-inline-tile', { type: 4, storage: 'inline', layout: 'tile' }],
    ['classic-long-out-of-line-tile', { type: 4, storage: 'out-of-line', layout: 'tile' }],
    ['bigtiff-long8-inline-strip', { big: true, type: 16, storage: 'inline', layout: 'strip' }],
    ['bigtiff-long8-out-of-line-tile', { big: true, type: 16, storage: 'out-of-line', layout: 'tile' }],
  ]
  for (const [byteOrder, bigEndian] of [['little', false], ['big', true]]) {
    for (const [name, options] of layouts) {
      const bytes = positiveArrayTiff({ ...options, bigEndian })
      const path = join(stage, `${name}-${byteOrder}.tif`); await writeFile(path, bytes)
      const gdal = spawnSync('gdalinfo', ['-json', path], { encoding: 'utf8' })
      assert.equal(gdal.status, 0, `${name}-${byteOrder}: ${gdal.stderr}`)
      const result = await inspect(bytes, 'image/tiff', 'GTiff')
      assert.equal(result.response.status, 200, `${name}-${byteOrder}: ${JSON.stringify(result.body)} (${result.response.headers.get('x-pf203-test-stage')})`)
      assert.equal(result.body.ok, true, name)
      assert.equal(result.body.result.driver, 'GeoTIFF', name)
    }
  }
})

test('PF-203 image test seam proves global admission, absolute deadline, process-group cancellation, 192 MiB limit, and release', async () => {
  const WORK_SLOTS = 4
  const started = Date.now()
  const delayed = Array.from({ length: WORK_SLOTS }, () => inspect(markerTiff('PF203_TEST_DELAY'), 'image/tiff', 'GTiff'))
  await new Promise((resolve) => setTimeout(resolve, 100))
  const blocked = await inspect(emptyTiff(), 'image/tiff', 'GTiff')
  assert.equal(blocked.response.status, 429)
  assert.deepEqual(blocked.body, { ok: false, code: 'PF203_RESOURCE_LIMIT' })
  const timed = await Promise.all(delayed)
  for (const result of timed) {
    assert.equal(result.response.status, 400)
    assert.deepEqual(result.body, { ok: false, code: 'PF203_RESOURCE_LIMIT' })
  }
  assert.ok(Date.now() - started < 17_000)
  if (image) {
    const processes = spawnSync('docker', ['top', containerName, '-eo', 'pid,args'], { encoding: 'utf8' })
    assert.equal(processes.status, 0, processes.stderr)
    assert.doesNotMatch(processes.stdout, /pf203-test-child/)
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200)
  const allocation = await inspect(markerTiff('PF203_TEST_ALLOCATE'), 'image/tiff', 'GTiff')
  assert.equal(allocation.response.status, 400)
  assert.deepEqual(allocation.body, { ok: false, code: 'PF203_RESOURCE_LIMIT' })
  assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200)
  const healthy = await inspect(await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root)), 'application/geo+json', 'GeoJSON')
  assert.equal(healthy.response.status, 200)
})

test('PF-203 TIFF parser test seam consumes the same absolute deadline and releases the semaphore', async () => {
  const WORK_SLOTS = 4
  const started = Date.now(); const delayed = Array.from({ length: WORK_SLOTS }, () => inspect(markerTiff('PF203_TEST_TIFF_DELAY'), 'image/tiff', 'GTiff'))
  await new Promise((resolve) => setTimeout(resolve, 100))
  const blocked = await inspect(emptyTiff(), 'image/tiff', 'GTiff')
  assert.equal(blocked.response.status, 429); assert.deepEqual(blocked.body, { ok: false, code: 'PF203_RESOURCE_LIMIT' })
  const timed = await Promise.all(delayed)
  for (const result of timed) { assert.equal(result.response.status, 400); assert.deepEqual(result.body, { ok: false, code: 'PF203_RESOURCE_LIMIT' }) }
  assert.ok(Date.now() - started < 17_000)
  if (image) {
    const processes = spawnSync('docker', ['top', containerName, '-eo', 'pid,args'], { encoding: 'utf8' })
    assert.equal(processes.status, 0, processes.stderr); assert.doesNotMatch(processes.stdout, /pf203-test-tiff-parser-child/)
  }
  assert.equal((await fetch(`http://127.0.0.1:${port}/healthz`)).status, 200)
  assert.equal((await inspect(await readFile(new URL('fixtures/projectionfinder/vectors/wgs84-mixed-unicode.geojson', root)), 'application/geo+json', 'GeoJSON')).response.status, 200)
})
