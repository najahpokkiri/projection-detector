#!/usr/bin/env node
/**
 * PF-005 deterministic generator. It intentionally creates only structural ZIP
 * probes and bounded byte fixtures; it never expands, decrypts, or executes an archive.
 */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = resolve(root, 'fixtures/projectionfinder/generated')

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value >>> 0
})

function crc32(bytes) {
  let value = 0xffffffff
  for (const byte of bytes) value = crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)
  return (value ^ 0xffffffff) >>> 0
}

function u16(value) {
  const bytes = Buffer.alloc(2)
  bytes.writeUInt16LE(value & 0xffff)
  return bytes
}
function u32(value) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32LE(value >>> 0)
  return bytes
}
function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function storedZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8')
    const data = Buffer.from(entry.data ?? '')
    const flags = entry.encrypted ? 1 : 0
    const declaredUncompressedSize = entry.declaredUncompressedSize ?? data.length
    const declaredCompressedSize = entry.declaredCompressedSize ?? data.length
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(flags),
      u16(0),
      u16(0),
      u16(0),
      u32(crc32(data)),
      u32(declaredCompressedSize),
      u32(declaredUncompressedSize),
      u16(name.length),
      u16(0),
      name,
      data,
    ])
    locals.push(local)
    const externalAttributes = entry.symlink ? (0o120777 << 16) >>> 0 : 0
    centrals.push(
      Buffer.concat([
        u32(0x02014b50),
        u16(0x0314),
        u16(20),
        u16(flags),
        u16(0),
        u16(0),
        u16(0),
        u32(crc32(data)),
        u32(declaredCompressedSize),
        u32(declaredUncompressedSize),
        u16(name.length),
        u16(0),
        u16(0),
        u16(0),
        u16(0),
        u32(externalAttributes),
        u32(offset),
        name,
      ])
    )
    offset += local.length
  }
  const central = Buffer.concat(centrals)
  return Buffer.concat([
    ...locals,
    central,
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(entries.length),
    u16(entries.length),
    u32(central.length),
    u32(offset),
    u16(0),
  ])
}

function patternedBytes(length, seed) {
  const result = Buffer.alloc(length)
  for (let index = 0; index < result.length; index += 1) result[index] = (seed + index * 31) & 0xff
  return result
}

const nested = storedZip([{ name: 'inner.txt', data: 'PF-005 nested marker\n' }])
const fixtures = {
  'tiny-safe-archive.zip': storedZip([
    { name: 'dataset/README.txt', data: 'PF-005 safe structural archive\n' },
  ]),
  'traversal.zip': storedZip([{ name: '../escape.txt', data: 'deny traversal\n' }]),
  'absolute-path.zip': storedZip([{ name: '/tmp/escape.txt', data: 'deny absolute path\n' }]),
  'symlink-metadata.zip': storedZip([{ name: 'dataset/link', data: 'target', symlink: true }]),
  'encrypted-flag.zip': storedZip([
    { name: 'dataset/secret.txt', data: 'not encrypted payload', encrypted: true },
  ]),
  'nested.zip': storedZip([{ name: 'nested/inner.zip', data: nested }]),
  // Header-only size inflation; deliberately invalid for extraction and under 128 bytes.
  'declared-expansion-ratio.zip': storedZip([
    {
      name: 'dataset/ratio.bin',
      data: Buffer.from([0]),
      declaredCompressedSize: 1,
      declaredUncompressedSize: 1048576,
    },
  ]),
  'truncated.zip': storedZip([
    { name: 'dataset/file.txt', data: 'truncated archive marker\n' },
  ]).subarray(0, 24),
  'size-small.bin': patternedBytes(1024, 17),
  'size-medium.bin': patternedBytes(65536, 29),
  'size-large.bin': patternedBytes(524288, 43),
}

await mkdir(outputDir, { recursive: true })
const report = []
for (const [name, bytes] of Object.entries(fixtures)) {
  const target = resolve(outputDir, name)
  await writeFile(target, bytes)
  report.push({ path: `generated/${name}`, bytes: bytes.length, sha256: sha256(bytes) })
}
report.sort((left, right) => left.path.localeCompare(right.path))
process.stdout.write(
  `${JSON.stringify({ generator: 'PF-005 fixture generator v1', generated: report }, null, 2)}\n`
)
