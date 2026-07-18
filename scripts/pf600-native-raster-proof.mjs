#!/usr/bin/env node
// PF-600 local-only native raster inspection evidence. It creates ephemeral,
// CC0-derived binary TIFFs from the repository's metadata descriptors and
// never changes the shared fixture authority.
import { chmod, cp, mkdir, mkdtemp, readFile, readdir, rm, stat, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { spawn, spawnSync } from 'node:child_process'

const root = resolve(import.meta.dirname, '..')
const image = 'projectionfinder-gdal-raster:pf600-local'
const base = 'ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59'
const outputDir = join(root, 'spikes/pf600-raster')
const statusPath = join(outputDir, 'local-proof.md')
const jsonPath = join(outputDir, 'local-proof.json')
const report = { generatedAt: new Date().toISOString(), image, base, checks: [], observations: {}, blocker: null }

function command(name, args, options = {}) {
  const result = spawnSync(name, args, { cwd: root, encoding: 'utf8', timeout: options.timeout ?? 300_000 })
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
  if (result.error) throw new Error(`${name}: ${result.error.message}`)
  if ((result.status ?? 1) !== 0 && !options.allowFailure) throw new Error(`${name} ${args.join(' ')} => ${result.status}: ${output}`)
  return { status: result.status ?? 1, output }
}
function check(name, pass, evidence) {
  report.checks.push({ name, pass: Boolean(pass), evidence })
  if (!pass) throw new Error(`${name}: ${evidence}`)
}
function u16(values) { const b = Buffer.alloc(values.length * 2); values.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b }
function u32(values) { const b = Buffer.alloc(values.length * 4); values.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b }
function f64(values) { const b = Buffer.alloc(values.length * 8); values.forEach((v, i) => b.writeDoubleLE(v, i * 8)); return b }
function align(value) { return value + (value % 2) }
function setClassicLongTag(buffer, tag, value) {
  const count = buffer.readUInt16LE(buffer.readUInt32LE(4))
  const ifd = buffer.readUInt32LE(4)
  for (let index = 0; index < count; index += 1) {
    const at = ifd + 2 + index * 12
    if (buffer.readUInt16LE(at) === tag) { buffer.writeUInt32LE(value, at + 8); return buffer }
  }
  throw new Error(`missing TIFF tag ${tag}`)
}

// Minimal valid little-endian, uncompressed GeoTIFF. Its pixels are zeroes;
// the proof checks metadata only and never emits pixels or color-table values.
function tiff({ width, height, bits = [8], sampleFormat = [1], photometric = 1, epsg, model = 1, nodata, palette = false, alpha = false }) {
  const samples = bits.length
  const sampleBytes = bits.reduce((sum, bit) => sum + bit, 0) / 8
  const data = Buffer.alloc(width * height * sampleBytes)
  const external = []
  const add = (tag, type, count, value) => external.push({ tag, type, count, value })
  add(258, 3, bits.length, u16(bits))
  add(339, 3, sampleFormat.length, u16(sampleFormat))
  add(33550, 12, 3, f64([1, 1, 0]))
  add(33922, 12, 6, f64([0, 0, 0, 0, 0, 0]))
  if (epsg) add(34735, 3, 12, u16([1, 1, 0, 2, 1024, 0, 1, model, model === 2 ? 2048 : 3072, 0, 1, epsg]))
  if (nodata !== undefined) add(42113, 2, Buffer.byteLength(`${nodata}\0`), Buffer.from(`${nodata}\0`))
  if (palette) add(320, 3, 768, u16(Array.from({ length: 768 }, (_, i) => (i % 256 === 1 ? 65535 : 0))))
  const entries = [
    { tag: 254, type: 4, count: 1, inline: 0 },
    { tag: 256, type: 4, count: 1, inline: width },
    { tag: 257, type: 4, count: 1, inline: height },
    { tag: 259, type: 3, count: 1, inline: 1 },
    { tag: 262, type: 3, count: 1, inline: palette ? 3 : photometric },
    { tag: 273, type: 4, count: 1, inline: 0 },
    { tag: 277, type: 3, count: 1, inline: samples },
    { tag: 278, type: 4, count: 1, inline: height },
    { tag: 279, type: 4, count: 1, inline: data.length },
    { tag: 284, type: 3, count: 1, inline: 1 },
    ...(alpha ? [{ tag: 338, type: 3, count: 1, inline: 2 }] : []),
    ...external,
  ].sort((a, b) => a.tag - b.tag)
  // TIFF stores values occupying four bytes or less directly in the IFD.
  // In particular a one-band BitsPerSample/SampleFormat is not an offset.
  for (const entry of entries) {
    if (!('inline' in entry) && entry.value.length <= 4) {
      const value = Buffer.alloc(4)
      entry.value.copy(value)
      entry.inline = value.readUInt32LE(0)
    }
  }
  const ifdBytes = 2 + entries.length * 12 + 4
  let cursor = 8 + ifdBytes
  for (const entry of entries) if (!('inline' in entry)) { entry.offset = cursor; cursor = align(cursor + entry.value.length) }
  const stripOffset = cursor
  const result = Buffer.alloc(stripOffset + data.length)
  result.writeUInt16LE(0x4949, 0); result.writeUInt16LE(42, 2); result.writeUInt32LE(8, 4)
  result.writeUInt16LE(entries.length, 8)
  entries.forEach((entry, index) => {
    const at = 10 + index * 12
    result.writeUInt16LE(entry.tag, at); result.writeUInt16LE(entry.type, at + 2); result.writeUInt32LE(entry.count, at + 4)
    result.writeUInt32LE(entry.tag === 273 ? stripOffset : ('inline' in entry ? entry.inline : entry.offset), at + 8)
    if (!('inline' in entry)) entry.value.copy(result, entry.offset)
  })
  result.writeUInt32LE(0, 10 + entries.length * 12)
  data.copy(result, stripOffset)
  return result
}
async function mount(source, label) {
  const input = join(scratch, label, 'input'); const output = join(scratch, label, 'output')
  await mkdir(input, { recursive: true }); await mkdir(output, { recursive: true }); await chmod(input, 0o755); await chmod(output, 0o777)
  await cp(source, join(input, 'source.tif')); await chmod(join(input, 'source.tif'), 0o644)
  return { input, output }
}
function dockerArgs(input, output, action, extra = []) {
  return ['run', '--rm', '--init', '--network', 'none', '--read-only', '--tmpfs', '/tmp:rw,noexec,nosuid,size=16m', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--pids-limit', '128', '--memory', '384m', '--cpus', '1.0', '--user', '65532:65532', '--mount', `type=bind,src=${input},dst=/input,readonly`, '--mount', `type=bind,src=${output},dst=/work`, image, action, ...extra]
}
function action(input, output, name, extra = [], options = {}) { return command('docker', dockerArgs(input, output, name, extra), options) }
function normalize(info) {
  return {
    dimensions: info.size ?? null,
    bands: (info.bands ?? []).map(band => ({ type: band.type ?? null, colorInterpretation: band.colorInterpretation ?? null, nodata: band.noDataValue ?? null, mask: band.mask?.flags ?? null })),
    geotransform: info.geoTransform ?? null,
    hasCrs: Boolean(info.coordinateSystem?.wkt),
    tiled: info.metadata?.IMAGE_STRUCTURE?.LAYOUT === 'COG' ? true : null,
    compression: info.metadata?.IMAGE_STRUCTURE?.COMPRESSION ?? 'NONE',
  }
}
async function measure(input, output, label) {
  const cidfile = join(output, 'container.cid'); const started = performance.now()
  const child = spawn('docker', ['run', '--rm', '--cidfile', cidfile, ...dockerArgs(input, output, 'benchmark-inspect', ['200']).slice(1)], { cwd: root, stdio: 'ignore' })
  const closed = new Promise(done => child.once('close', done))
  let maxRss = 0; let cid = ''
  while (child.exitCode === null) {
    try { if (!cid) cid = (await readFile(cidfile, 'utf8')).trim(); if (cid) { const s = command('docker', ['stats', '--no-stream', '--format', '{{.MemUsage}}', cid], { allowFailure: true, timeout: 5_000 }); const m = /([0-9.]+)MiB/.exec(s.output); if (m) maxRss = Math.max(maxRss, Number(m[1]) * 1024 * 1024) } } catch {}
    await new Promise(done => setTimeout(done, 40))
  }
  const status = await closed
  const files = await readdir(output)
  const result = { status, wallMs: performance.now() - started, maxRss, outputBytes: (await stat(join(output, 'benchmark.json'))).size, files }
  report.observations[label] = result
  return result
}
async function cancel(input, output) {
  const cidfile = join(output, 'container.cid')
  const child = spawn('docker', ['run', '--rm', '--cidfile', cidfile, ...dockerArgs(input, output, 'benchmark-inspect', ['10000']).slice(1)], { cwd: root, stdio: 'ignore' })
  const closed = new Promise(done => child.once('close', done))
  let cid = ''
  for (let i = 0; i < 100 && !cid; i += 1) { try { cid = (await readFile(cidfile, 'utf8')).trim() } catch {}; await new Promise(done => setTimeout(done, 20)) }
  check('SIGTERM target started', Boolean(cid), cid || 'no cidfile')
  command('docker', ['kill', '--signal=SIGTERM', cid])
  const status = await closed
  return { status, files: await readdir(output) }
}
function markdown() {
  const rows = report.checks.map(c => `| ${c.name} | ${c.pass ? 'pass' : 'FAIL'} | ${c.evidence} |`).join('\n')
  const observations = JSON.stringify(report.observations, null, 2)
  return `# PF-600 native GDAL raster inspection proof\n\nGenerated locally at ${report.generatedAt}. This is local Docker evidence only; it creates no Cloudflare resource and does not expose raster conversion or COG production capability.\n\n## Image and runtime\n\n- Base is digest-pinned: \`${base}\`. Local image: \`${image}\`.\n- Runtime envelope: UID/GID 65532, read-only root, 16 MiB noexec tmpfs, no network, no capabilities, no-new-privileges, 128 PIDs, 384 MiB and 1 CPU.\n- The fixed action vocabulary admits only \`/input/source.tif\` to the GTiff inspection path. No user argv, path, output name, or GDAL operation is accepted.\n\n## Derived binary cases\n\nThe harness derives ephemeral TIFF bytes from the CC0 PF-005 raster metadata descriptors without changing them: continuous RGB/UInt16, categorical palette, palette+nodata+mask indicator, Float32 elevation, no-CRS, malformed/truncated, and a declared-dimension raster bomb. It records normalized facts only: dimensions, band type/color/nodata/mask, transform presence, CRS presence, tiling and compression. It never emits pixels.\n\n## Capability-matrix recommendation\n\nKeep all raster conversion, COG, resampling, reprojection, and lossy rows **gated/unsupported**. Permit only an explicitly bounded \`inspect\` row after the parent acceptance has attached PG-02, PG-08, and PG-09 evidence. Suggested limits: 256 MiB input, 32,768 per axis, 268,435,456 pixels, 16 bands, 512 MiB declared samples; GTiff only; no outbound network; no pixel/raw output.\n\n## Measurements\n\n\`\`\`json\n${observations}\n\`\`\`\n\nCold/warm values are local cached-image Docker observations, not Cloudflare cold-start or cost evidence.\n\n## Assertions\n\n| Assertion | Result | Evidence |\n|---|---|---|\n${rows}\n\n## Remaining gates\n\n- PG-02, PG-08, and PG-09 evidence is not created by this harness and must be attached before product exposure.\n- Driver/version/digest proof does not prove a Cloudflare Container entitlement, regional behavior, or production resource envelope.\n`
}

let scratch
try {
  await mkdir(outputDir, { recursive: true })
  command('docker', ['version', '--format', '{{.Server.Version}}'])
  command('docker', ['build', '--pull=false', '--tag', image, 'containers/gdal-raster'], { timeout: 300_000 })
  const baseDigest = command('docker', ['image', 'inspect', base, '--format', '{{index .RepoDigests 0}}|{{.Size}}']).output
  const built = command('docker', ['image', 'inspect', image, '--format', '{{.Id}}|{{.Size}}']).output
  report.observations.image = { baseDigest, built }
  scratch = await mkdtemp(join(tmpdir(), 'pf600-raster-'))
  const cases = {
    continuous: tiff({ width: 8, height: 8, bits: [16, 16, 16], photometric: 2, epsg: 3857 }),
    categorical: tiff({ width: 6, height: 6, bits: [8], photometric: 3, palette: true, nodata: 0, epsg: 32633 }),
    paletteMask: tiff({ width: 4, height: 3, bits: [8], palette: true, nodata: 255, epsg: 4326, model: 2 }),
    alphaMask: tiff({ width: 4, height: 3, bits: [8, 8, 8, 8], photometric: 2, alpha: true, epsg: 4326, model: 2 }),
    elevation: tiff({ width: 5, height: 5, bits: [32], sampleFormat: [3], nodata: -9999, epsg: 4326, model: 2 }),
    noCrs: tiff({ width: 2, height: 2 }),
    malformed: Buffer.from('not-a-tiff'),
    truncated: tiff({ width: 2, height: 2 }).subarray(0, 20),
    bomb: tiff({ width: 32769, height: 1 }),
    tooManyBands: tiff({ width: 1, height: 1, bits: Array(17).fill(8) }),
    declaredSamples: setClassicLongTag(
      setClassicLongTag(tiff({ width: 1, height: 1, bits: Array(16).fill(64) }), 256, 16_384),
      257,
      16_384
    ),
  }
  for (const [name, bytes] of Object.entries(cases)) await writeFile(join(scratch, `${name}.tif`), bytes)
  await writeFile(join(scratch, 'oversize.tif'), cases.noCrs)
  await truncate(join(scratch, 'oversize.tif'), 256 * 1024 * 1024 + 1)
  for (const [name, code] of [
    ['bomb', 'PF600_DIMENSIONS_DENIED'],
    ['malformed', 'PF600_TIFF_MALFORMED'],
    ['truncated', 'PF600_TIFF_MALFORMED'],
    ['tooManyBands', 'PF600_TIFF_METADATA_DENIED'],
    ['declaredSamples', 'PF600_DECLARED_SAMPLES_DENIED'],
    ['oversize', 'PF600_INPUT_BYTES_DENIED'],
  ]) {
    const mounted = await mount(join(scratch, `${name}.tif`), `denied-${name}`)
    const denied = action(mounted.input, mounted.output, 'inspect', [], { allowFailure: true })
    check(`${name} container admission denied`, denied.status !== 0 && denied.output.includes(code), denied.output)
  }
  const safeNames = ['continuous', 'categorical', 'paletteMask', 'alphaMask', 'elevation', 'noCrs']
  const normalized = {}
  for (const name of safeNames) {
    const mounted = await mount(join(scratch, `${name}.tif`), name)
    const result = action(mounted.input, mounted.output, 'inspect')
    normalized[name] = normalize(JSON.parse(result.output))
  }
  report.observations.inspections = normalized
  check('continuous multiband UInt16', normalized.continuous.bands.length === 3 && normalized.continuous.bands.every(b => b.type === 'UInt16'), JSON.stringify(normalized.continuous))
  check('categorical palette/nodata', normalized.categorical.bands[0].colorInterpretation === 'Palette' && normalized.categorical.bands[0].nodata === 0, JSON.stringify(normalized.categorical))
  check('alpha mask band', normalized.alphaMask.bands.at(-1)?.colorInterpretation === 'Alpha', JSON.stringify(normalized.alphaMask))
  check('float elevation/nodata', normalized.elevation.bands[0].type === 'Float32' && normalized.elevation.bands[0].nodata === -9999, JSON.stringify(normalized.elevation))
  check('no-CRS inspection remains no-CRS', normalized.noCrs.hasCrs === false, JSON.stringify(normalized.noCrs))
  const baseline = JSON.stringify(normalized.continuous)
  const repeat = await mount(join(scratch, 'continuous.tif'), 'repeat')
  check('deterministic inspection', baseline === JSON.stringify(normalize(JSON.parse(action(repeat.input, repeat.output, 'inspect').output))), 'normalized repeated inspection equality')
  const empty = await mount(join(scratch, 'continuous.tif'), 'runtime')
  const ids = action(empty.input, empty.output, 'identity').output.split(/\s+/)
  check('non-root', ids[0] === '65532' && ids[1] === '65532', ids.join('/'))
  const created = command('docker', ['create', ...dockerArgs(empty.input, empty.output, 'version').slice(1)]).output
  const isolation = command('docker', ['inspect', '--format', '{{.Config.User}}|{{.HostConfig.ReadonlyRootfs}}|{{.HostConfig.NetworkMode}}|{{json .HostConfig.CapDrop}}|{{json .HostConfig.SecurityOpt}}', created]).output
  command('docker', ['rm', created])
  check('read-only/no-network/cap-drop', isolation.includes('65532:65532|true|none') && isolation.includes('ALL') && isolation.includes('no-new-privileges:true'), isolation)
  check('network denial', action(empty.input, empty.output, 'network-probe').output.includes('PF600_NETWORK_DENIED'), 'fixed external HTTPS probe denied')
  const denied = action(empty.input, empty.output, 'inspect', ['--config', 'X=Y'], { allowFailure: true })
  check('argv allowlist', denied.status !== 0 && denied.output.includes('PF600_ARGV_DENIED'), denied.output)
  const version = action(empty.input, empty.output, 'version').output; const drivers = action(empty.input, empty.output, 'drivers').output
  check('GDAL version and GTiff inventory', /GDAL \d+\.\d+/.test(version) && drivers.includes('GTiff'), `${version}; ${drivers}`)
  const coldInput = await mount(join(scratch, 'continuous.tif'), 'cold'); const warmInput = await mount(join(scratch, 'continuous.tif'), 'warm')
  const cold = await measure(coldInput.input, coldInput.output, 'cold'); const warm = await measure(warmInput.input, warmInput.output, 'warm')
  check('cold/warm benchmark', cold.status === 0 && warm.status === 0 && cold.outputBytes > 0 && warm.outputBytes > 0, JSON.stringify({ cold, warm }))
  check('RSS observation', warm.maxRss > 0, `${warm.maxRss} B`)
  const cancelled = await mount(join(scratch, 'continuous.tif'), 'cancel'); const cancellation = await cancel(cancelled.input, cancelled.output)
  check('cancel/SIGTERM leaves no final artifact', !cancellation.files.includes('benchmark.json'), JSON.stringify(cancellation))
} catch (error) {
  report.blocker = error instanceof Error ? error.message : String(error)
} finally {
  if (scratch) await rm(scratch, { recursive: true, force: true })
  await mkdir(outputDir, { recursive: true })
  await writeFile(jsonPath, `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(statusPath, markdown())
}
if (report.blocker) { process.stderr.write(`${report.blocker}\n`); process.exitCode = 1 } else process.stdout.write(`PF-600 proof passed: ${statusPath}\n`)
