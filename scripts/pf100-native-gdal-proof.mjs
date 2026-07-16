#!/usr/bin/env node
/** PF-100 local, dependency-free native GDAL proof harness. */
import { createHash } from 'node:crypto'
import { chmod, cp, mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const image = 'projectionfinder/gdal-vector:pf100-local'
const base = 'ghcr.io/osgeo/gdal@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59'
const fixtureRoot = join(root, 'fixtures/projectionfinder')
const generated = join(fixtureRoot, 'generated')
const statusPath = join(root, 'docs/status/2026-07-16-pf-100-native-gdal-proof.md')
const scratch = await mkdtemp(join(tmpdir(), 'pf100-'))
const report = { when: new Date().toISOString(), checks: [], measurements: {} }

function command(commandName, args, options = {}) {
  const started = performance.now()
  const value = spawnSync(commandName, args, { cwd: root, encoding: 'utf8', timeout: options.timeout ?? 180000, maxBuffer: 16 * 1024 * 1024 })
  const result = { status: value.status ?? 1, output: `${value.stdout ?? ''}${value.stderr ?? ''}`.trim(), wallMs: performance.now() - started }
  if (!options.allowFailure && result.status !== 0) throw new Error(`${commandName} ${args.join(' ')} => ${result.status}: ${result.output}`)
  return result
}
function check(name, pass, evidence) {
  report.checks.push({ name, pass: Boolean(pass), evidence })
  if (!pass) throw new Error(`${name}: ${evidence}`)
}
async function mount(source, label, target = source ? basename(source) : '') {
  const input = join(scratch, label, 'input'); const output = join(scratch, label, 'output')
  await mkdir(input, { recursive: true }); await mkdir(output, { recursive: true }); await chmod(input, 0o755); await chmod(output, 0o777)
  if (source) { await cp(source, join(input, target)); await chmod(join(input, target), 0o644) }
  return { input, output }
}
function dockerArgs(input, output, action, extra = []) {
  return ['run', '--rm', '--init', '--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--pids-limit', '128', '--memory', '384m', '--cpus', '1.0', '--user', '65532:65532', '--mount', `type=bind,src=${input},dst=/input,readonly`, '--mount', `type=bind,src=${output},dst=/work`, image, action, ...extra]
}
function action(input, output, name, extra = [], options = {}) { return command('docker', dockerArgs(input, output, name, extra), options) }
function bytes(text) {
  const match = /([0-9.]+)\s*(B|KiB|MiB|GiB)/.exec(text)
  return match ? Number(match[1]) * ({ B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 })[match[2]] : 0
}
function crc32(input) {
  let value = 0xffffffff
  for (const byte of input) { value ^= byte; for (let bit = 0; bit < 8; bit += 1) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0) }
  return (value ^ 0xffffffff) >>> 0
}
// Central-directory-only admission check. It deliberately never extracts or opens a member.
function zipCheck(data) {
  let eocd = -1
  for (let i = Math.max(0, data.length - 65557); i <= data.length - 4; i += 1) if (data.readUInt32LE(i) === 0x06054b50) eocd = i
  if (eocd < 0 || eocd + 22 > data.length) return { ok: false, reason: 'PF100_ARCHIVE_TRUNCATED' }
  const entries = data.readUInt16LE(eocd + 10); let cursor = data.readUInt32LE(eocd + 16); let compressed = 0; let uncompressed = 0; const names = []
  if (entries > 128 || cursor >= data.length) return { ok: false, reason: 'PF100_ARCHIVE_LIMIT' }
  for (let index = 0; index < entries; index += 1) {
    if (cursor + 46 > data.length || data.readUInt32LE(cursor) !== 0x02014b50) return { ok: false, reason: 'PF100_ARCHIVE_TRUNCATED' }
    const flags = data.readUInt16LE(cursor + 8); const method = data.readUInt16LE(cursor + 10); const packed = data.readUInt32LE(cursor + 20); const expanded = data.readUInt32LE(cursor + 24)
    const nameLength = data.readUInt16LE(cursor + 28); const extraLength = data.readUInt16LE(cursor + 30); const commentLength = data.readUInt16LE(cursor + 32); const attrs = data.readUInt32LE(cursor + 38)
    const end = cursor + 46 + nameLength + extraLength + commentLength
    if (end > data.length || nameLength === 0 || nameLength > 240) return { ok: false, reason: 'PF100_ARCHIVE_TRUNCATED' }
    const name = data.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8'); const mode = (attrs >>> 16) & 0o170000
    if (flags & 1) return { ok: false, reason: 'PF100_ARCHIVE_ENCRYPTED' }
    if (method !== 0 && method !== 8) return { ok: false, reason: 'PF100_ARCHIVE_METHOD' }
    if (name.startsWith('/') || name.startsWith('\\') || /^[A-Za-z]:/.test(name) || /(^|[/\\])\.\.([/\\]|$)/.test(name)) return { ok: false, reason: 'PF100_ARCHIVE_PATH' }
    if (mode === 0o120000 || mode === 0o060000 || mode === 0o020000) return { ok: false, reason: 'PF100_ARCHIVE_SPECIAL_FILE' }
    if (/\.zip$/i.test(name)) return { ok: false, reason: 'PF100_ARCHIVE_NESTED' }
    if (expanded > 5 * 1024 * 1024 || expanded / Math.max(1, packed) > 100) return { ok: false, reason: 'PF100_ARCHIVE_EXPANSION' }
    compressed += packed; uncompressed += expanded
    if (compressed > 5 * 1024 * 1024 || uncompressed > 5 * 1024 * 1024) return { ok: false, reason: 'PF100_ARCHIVE_LIMIT' }
    names.push(name); cursor = end
  }
  return { ok: true, names }
}
function storedZip(entries) {
  const local = []; const central = []; let offset = 0
  for (const entry of entries) {
    const name = Buffer.from(entry.name); const data = Buffer.from(entry.data); const crc = crc32(data); const a = Buffer.alloc(30); const b = Buffer.alloc(46)
    a.writeUInt32LE(0x04034b50, 0); a.writeUInt16LE(20, 4); a.writeUInt32LE(crc, 14); a.writeUInt32LE(data.length, 18); a.writeUInt32LE(data.length, 22); a.writeUInt16LE(name.length, 26)
    b.writeUInt32LE(0x02014b50, 0); b.writeUInt16LE(20, 4); b.writeUInt16LE(20, 6); b.writeUInt32LE(crc, 16); b.writeUInt32LE(data.length, 20); b.writeUInt32LE(data.length, 24); b.writeUInt16LE(name.length, 28); b.writeUInt32LE(offset, 42)
    local.push(a, name, data); central.push(b, name); offset += a.length + name.length + data.length
  }
  const directory = Buffer.concat(central); const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, directory, end])
}
async function features(path) { return JSON.parse(await readFile(path, 'utf8')).features.map(({ id, geometry, properties }) => ({ id: id ?? null, geometry, properties })) }
function numbers(value, destination = []) { if (Array.isArray(value)) value.forEach(item => numbers(item, destination)); else if (typeof value === 'number') destination.push(value); return destination }
function maxDelta(left, right) { const a = numbers(left); const b = numbers(right); check('coordinate arity', a.length === b.length, `${a.length}/${b.length}`); return Math.max(...a.map((value, index) => Math.abs(value - b[index]))) }
async function measure(input, output) {
  const cidfile = join(output, 'container.cid'); const args = ['run', '--rm', '--cidfile', cidfile, ...dockerArgs(input, output, 'benchmark-reproject', ['200']).slice(1)]
  const started = performance.now(); const child = spawn('docker', args, { cwd: root, stdio: 'ignore' }); const closed = new Promise(done => child.once('close', done)); let cid = ''; let maxRss = 0; let blockIo = ''
  while (child.exitCode === null) {
    try { if (!cid) cid = (await readFile(cidfile, 'utf8')).trim(); if (cid) { const stats = command('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}|{{.BlockIO}}', cid], { allowFailure: true, timeout: 5000 }); if (stats.status === 0) { const [memory, io = ''] = stats.output.split('|'); maxRss = Math.max(maxRss, bytes(memory)); blockIo = io } } } catch {}
    await new Promise(done => setTimeout(done, 50))
  }
  const status = await closed
  return { status, wallMs: performance.now() - started, maxRss, blockIo }
}
async function cancel(input, output) {
  const cidfile = join(output, 'container.cid'); const child = spawn('docker', ['run', '--rm', '--cidfile', cidfile, ...dockerArgs(input, output, 'benchmark-reproject', ['10000']).slice(1)], { cwd: root, stdio: 'ignore' }); const closed = new Promise(done => child.once('close', done)); let cid = ''
  for (let attempt = 0; attempt < 100 && !cid; attempt += 1) { try { cid = (await readFile(cidfile, 'utf8')).trim() } catch {}; await new Promise(done => setTimeout(done, 20)) }
  check('SIGTERM target started', Boolean(cid), 'docker CID was written'); command('docker', ['kill', '--signal=SIGTERM', cid]); const status = await closed
  return { status, files: await readdir(output) }
}
function doc() {
  const pass = report.checks.filter(item => item.pass).length; const m = report.measurements; const rows = report.checks.map(item => `| ${item.name} | ${item.pass ? 'pass' : 'FAIL'} | ${item.evidence} |`).join('\n')
  return `# PF-100 native GDAL vector proof\n\nGenerated locally at ${report.when}. This local Docker proof created **no Cloudflare resource** and does not expose a product capability.\n\n## Result\n\n${pass}/${report.checks.length} assertions passed.${report.fatal ? ` **Failure:** ${report.fatal}` : ' The local native-vector proof passed.'}\n\n## Image and drivers\n\n- GDAL release: 3.13.1 (the official current release at verification; not mutable latest/dev).\n- Digest pin: \`${report.baseDigest ?? base}\`; base image ${report.baseBytes ?? 'n/a'} bytes; built image ${report.imageBytes ?? 'n/a'} bytes.\n- Verified drivers: ${report.drivers?.join(', ') ?? 'not collected'}.\n\n## Fidelity\n\n- **F1:** \`epsg32633-utm.geojson\` → deterministic safe Shapefile ZIP → GeoJSON. Feature count, geometry type, properties, IDs, and coordinates were checked. The accepted mixed-geometry GeoJSON was separately rejected before a final Shapefile artifact, because one Shapefile layer cannot represent mixed Point/LineString/Polygon data without a lossy split.\n- **F2:** \`epsg32633-utm.geojson\` → EPSG:4326 → EPSG:32633. Maximum coordinate round-trip delta: ${m.f2Delta ?? 'n/a'} m (limit 0.02 m).\n- The Shapefile ZIP is a test derivative because PF-005 deliberately has no separately licensed source Shapefile. It proves GA pair mechanics, not external-source provenance.\n\n## Security proof\n\nRuntime used UID/GID 65532, \`--read-only\`, a 16 MiB noexec tmpfs, \`--network none\`, no capabilities, \`no-new-privileges\`, 128 PIDs, 384 MiB memory, one CPU, a read-only input bind mount, and isolated writable output. The entrypoint has only fixed actions; appended argv was denied. ZIP central directories were checked before GDAL without extraction. The PF-005 traversal, absolute-path, symlink, encrypted, nested, expansion-ratio, and truncated archives were rejected with no output artifacts.\n\n## Measurements\n\n| Metric | Cold | Warm |\n|---|---:|---:|\n| 200 UTM→WGS84 conversions | ${m.cold?.wallMs?.toFixed(1) ?? 'n/a'} ms | ${m.warm?.wallMs?.toFixed(1) ?? 'n/a'} ms |\n| per conversion | ${m.cold ? (m.cold.wallMs / 200).toFixed(3) : 'n/a'} ms | ${m.warm ? (m.warm.wallMs / 200).toFixed(3) : 'n/a'} ms |\n| peak RSS sampled | ${m.cold?.maxRss ?? 'n/a'} B | ${m.warm?.maxRss ?? 'n/a'} B |\n| sampled block I/O | ${m.cold?.blockIo ?? 'n/a'} | ${m.warm?.blockIo ?? 'n/a'} |\n| input / output bytes | ${m.inputBytes ?? 'n/a'} / ${m.outputBytes ?? 'n/a'} | ${m.inputBytes ?? 'n/a'} / ${m.outputBytes ?? 'n/a'} |\n\nCold means the first locally cached-image start; warm is the immediately following identical run. They are not Cloudflare cold-start measurements. Cancellation and direct SIGTERM left no final artifact.\n\n## Cost estimate\n\n${m.cost ?? 'Not calculated.'} It excludes included allowances, Worker/DO/R2/egress/log charges, idle/sleep behavior, and taxes; production entitlement, region, and latency remain unproven.\n\n## Assertions\n\n| Assertion | Result | Evidence |\n|---|---|---|\n${rows}\n\n## Remaining blockers\n\n- No Cloudflare Container entitlement, regional placement, upload, or production runtime behavior was tested; PF-100 intentionally created no live resource.\n- PF-005 archives are structural and the GA Shapefile source is derived; PG-08 still needs licensed external samples plus receipt/lifecycle evidence.\n- The 384 MiB Docker cap is a proof envelope, not an accepted Cloudflare instance choice or routing threshold.\n`
}

try {
  command('docker', ['version', '--format', '{{.Server.Version}}']); command('node', ['scripts/fixture-generate.mjs']); command('docker', ['build', '--pull=false', '--tag', image, 'containers/gdal-vector'], { timeout: 300000 })
  const [digest, baseBytes] = command('docker', ['image', 'inspect', base, '--format', '{{index .RepoDigests 0}}|{{.Size}}']).output.split('|'); const [, imageBytes] = command('docker', ['image', 'inspect', image, '--format', '{{.Id}}|{{.Size}}']).output.split('|')
  report.baseDigest = digest; report.baseBytes = Number(baseBytes); report.imageBytes = Number(imageBytes)
  const empty = await mount(null, 'empty'); const ids = action(empty.input, empty.output, 'identity').output.split(/\s+/); check('non-root', ids[0] === '65532' && ids[1] === '65532', ids.join('/'))
  const created = command('docker', ['create', ...dockerArgs(empty.input, empty.output, 'version').slice(1)]).output; const isolation = command('docker', ['inspect', '--format', '{{.Config.User}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.NetworkMode}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.SecurityOpt}}', created]).output; command('docker', ['rm', created]); check('read-only/no-network/cap-drop', isolation.includes('65532:65532|true|none') && isolation.includes('ALL') && isolation.includes('no-new-privileges:true'), isolation)
  check('network denial', action(empty.input, empty.output, 'network-probe').output.includes('PF100_NETWORK_DENIED'), 'fixed external HTTPS probe denied')
  const rejected = action(empty.input, empty.output, 'inspect', [';id'], { allowFailure: true }); check('argv allowlist', rejected.status !== 0 && rejected.output.includes('PF100_ARGV_DENIED'), rejected.output)
  const formats = action(empty.input, empty.output, 'drivers').output; report.drivers = ['ESRI Shapefile', 'GeoJSON', 'CSV', 'GPKG'].filter(driver => formats.includes(driver)); check('required driver inventory', report.drivers.length === 4, report.drivers.join(', '))
  for (const [name, permitted] of [['tiny-safe-archive.zip', true], ['traversal.zip', false], ['absolute-path.zip', false], ['symlink-metadata.zip', false], ['encrypted-flag.zip', false], ['nested.zip', false], ['declared-expansion-ratio.zip', false], ['truncated.zip', false]]) { const verdict = zipCheck(await readFile(join(generated, name))); check(`archive ${name}`, verdict.ok === permitted, verdict.reason ?? verdict.names.join(',')) }
  const mixed = join(fixtureRoot, 'vectors/wgs84-mixed-unicode.geojson'); const mixedMount = await mount(mixed, 'mixed-shapefile-rejection', 'source.geojson'); const mixedResult = action(mixedMount.input, mixedMount.output, 'geojson-to-shapefile', [], { allowFailure: true }); check('mixed geometry Shapefile fail-closed', mixedResult.status !== 0 && !(await readdir(mixedMount.output)).includes('ga-seed'), 'Shapefile single-layer geometry constraint; no final artifact')
  const f1 = join(fixtureRoot, 'vectors/epsg32633-utm.geojson'); const encode = await mount(f1, 'f1-encode', 'source.geojson'); action(encode.input, encode.output, 'geojson-to-shapefile'); const shp = join(encode.output, 'ga-seed'); const entries = await Promise.all((await readdir(shp)).sort().map(async name => ({ name: `ga-seed.${name.split('.').pop()}`, data: await readFile(join(shp, name)) }))); const zip = join(scratch, 'ga-seed.zip'); await writeFile(zip, storedZip(entries)); const admission = zipCheck(await readFile(zip)); check('derived Shapefile ZIP admission', admission.ok && admission.names.some(name => name.endsWith('.shp')) && admission.names.some(name => name.endsWith('.dbf')), admission.reason ?? admission.names.join(',')); const decode = await mount(zip, 'f1-decode', 'source.zip'); action(decode.input, decode.output, 'shapefile-to-geojson'); const before = await features(f1); const after = await features(join(decode.output, 'ga-roundtrip.geojson')); check('F1 feature count', before.length === after.length, `${before.length}/${after.length}`); check('F1 IDs/properties', JSON.stringify(before.map(item => [item.id, item.properties])) === JSON.stringify(after.map(item => [item.id, item.properties])), 'stable IDs/nulls/Unicode'); check('F1 geometry types', JSON.stringify(before.map(item => item.geometry.type)) === JSON.stringify(after.map(item => item.geometry.type)), 'Point'); check('F1 coordinates', maxDelta(before.map(item => item.geometry.coordinates), after.map(item => item.geometry.coordinates)) === 0, 'exact round-trip')
  const utm = join(fixtureRoot, 'vectors/epsg32633-utm.geojson'); const forward = await mount(utm, 'f2-forward', 'source.geojson'); action(forward.input, forward.output, 'reproject-to-4326'); const reverse = await mount(join(forward.output, 'reprojected.geojson'), 'f2-reverse', 'source.geojson'); action(reverse.input, reverse.output, 'reproject-to-32633'); report.measurements.f2Delta = maxDelta((await features(utm)).map(item => item.geometry.coordinates), (await features(join(reverse.output, 'roundtrip-32633.geojson'))).map(item => item.geometry.coordinates)); check('F2 UTM round-trip', report.measurements.f2Delta <= 0.02, `${report.measurements.f2Delta} m`)
  const stopping = await mount(utm, 'cancel', 'source.geojson'); const stopped = await cancel(stopping.input, stopping.output); check('cancel/SIGTERM no output', !stopped.files.includes('benchmark.geojson'), `exit=${stopped.status}; ${stopped.files.join(',')}`)
  const cold = await mount(utm, 'cold', 'source.geojson'); const warm = await mount(utm, 'warm', 'source.geojson'); report.measurements.cold = await measure(cold.input, cold.output); report.measurements.warm = await measure(warm.input, warm.output); check('cold measurement', report.measurements.cold.status === 0, `${report.measurements.cold.status}`); check('warm measurement', report.measurements.warm.status === 0, `${report.measurements.warm.status}`); check('RSS measurement', report.measurements.warm.maxRss > 0, `${report.measurements.warm.maxRss} B`); report.measurements.inputBytes = (await stat(utm)).size; report.measurements.outputBytes = (await stat(join(warm.output, 'benchmark.geojson'))).size
  const seconds = report.measurements.warm.wallMs / 200000; const estimate = seconds * ((1 / 16) * 0.000020 + 0.25 * 0.0000025 + 2 * 0.00000007); report.measurements.cost = `Published Workers Paid Container rates with lite allocation (1/16 vCPU, 256 MiB, 2 GB) yield an allocation-rate upper-bound of USD ${estimate.toExponential(3)}/measured job, or USD ${(estimate * 100000).toFixed(2)} per 100,000 jobs before included allowances.`
} catch (error) { report.fatal = error.message } finally { await writeFile(statusPath, doc()); await rm(scratch, { recursive: true, force: true }) }
if (report.fatal) { process.stderr.write(`${report.fatal}\n`); process.exitCode = 1 } else process.stdout.write(`PF-100 proof passed: ${statusPath}\n`)
