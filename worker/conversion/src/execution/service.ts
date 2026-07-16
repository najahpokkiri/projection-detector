import { PF204_LIMITS, PF204_PROTOCOL_VERSION, isConfirmedCrs, type ExecutionFailure, type ExecutionPlan, type Pf204ErrorCode, type VectorDriver } from './protocol'

export type CanonicalInput = { jobId: string; artifactId: string; objectKey: string; mimeType: string; bytes: number; sha256: string }
/** Durable Workflow step results must stay below the platform's 1 MiB result limit. */
export type OperationEvidence = { kind: string; representation: string[]; options: Record<string, string>; warnings: string[]; changes: string[] }
export type ContainerOutput = { objectKey: string; byteCount: number; sha256: string; driver: VectorDriver; mimeType: string; gdalVersion: string; projVersion: string; geosVersion: string; durationMs: number; peakMemoryBytes: number; peakDiskBytes: number; inspection: { layers: number; bands: number; crsStatus: 'known' | 'candidate' | 'ambiguous' | 'unknown' | 'invalid'; axisOrder: 'xy' | 'yx' | 'unknown' }; confirmedSourceCrs: string | null; operations: OperationEvidence[]; grids: string[]; fidelity: { tier: 'F1' | 'F2'; passed: true; metrics: Record<string, number | boolean | null>; losses: string[] } }
export type ExecutionOutcome = { ok: true; output: ContainerOutput } | ExecutionFailure

type PrivateObject = { body: ReadableStream<Uint8Array> | null; size: number }
type PrivateBucket = {
  get(key: string): Promise<PrivateObject | null>
  put(key: string, value: ArrayBuffer, options: { httpMetadata: { contentType: string } }): Promise<unknown>
}
type ContainerStub = { startAndWaitForPorts(): Promise<void>; fetch(request: Request): Promise<Response> }
type ContainerNamespace = { getByName(name: string): ContainerStub }
export type ExecutionEnvironment = { CONVERSION_PRIVATE: PrivateBucket; CONVERSION_CONTAINER: ContainerNamespace }

type ContainerWorkState = { active: number }
const containerWorkState = (() => {
  const scope = globalThis as typeof globalThis & { __pf302ContainerWork?: ContainerWorkState }
  return scope.__pf302ContainerWork ??= { active: 0 }
})()
function acquireContainerWork(): (() => void) | null {
  if (containerWorkState.active >= 1) return null
  containerWorkState.active += 1
  let released = false
  return () => { if (!released) { released = true; containerWorkState.active -= 1 } }
}

const hex = (data: ArrayBuffer): string => Array.from(new Uint8Array(data), (value) => value.toString(16).padStart(2, '0')).join('')
const contentType = /^application\/(?:geo\+json|geopackage\+sqlite3|zip)$/
const responseHeader = (response: Response, name: string): string | null => response.headers.get(name)
const plainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const exact = (value: unknown, keys: readonly string[]): value is Record<string, unknown> => plainObject(value) && Object.keys(value).length === keys.length && keys.every((key) => key in value)
const safeStrings = (value: unknown, maximum = 512): value is string[] => Array.isArray(value) && value.length <= 32 && value.every((part) => typeof part === 'string' && part.length <= maximum && !/[\r\n\0]/.test(part))
const safeOptions = (value: unknown): value is Record<string, string> => plainObject(value) && Object.keys(value).length <= 8 && Object.entries(value).every(([key, part]) => /^[A-Za-z][A-Za-z0-9]{0,31}$/.test(key) && typeof part === 'string' && part.length <= 128 && !/[\r\n\0]/.test(part))
const PF204_F2_MAX_REFERENCE_DELTA = 0.02
const PF204_F2_MAX_ASSIGN_DELTA = 1e-9
const expectedOptions = (step: ExecutionPlan['operations'][number]): Record<string, string> => {
  if (step.operation === 'assign_crs') return { crs: step.crs }
  if (step.operation === 'repair') return {}
  if (step.operation === 'reproject') return { sourceCrs: step.sourceCrs, targetCrs: step.targetCrs }
  if (step.operation === 'convert') return { driver: step.driver }
  return { format: step.format }
}
function parseEvidenceJson(response: Response, name: string): unknown {
  const raw = responseHeader(response, name)
  if (raw === null || raw.length === 0 || raw.length > 4096 || /[\r\n\0]/.test(raw)) throw new Error('PF204_CONTAINER_PROTOCOL')
  return JSON.parse(raw) as unknown
}
function parseOperations(value: unknown, plan: ExecutionPlan): OperationEvidence[] | null {
  if (!Array.isArray(value) || value.length !== plan.operations.length) return null
  const result: OperationEvidence[] = []
  for (let index = 0; index < value.length; index += 1) {
    const row = value[index]; const step = plan.operations[index]
    if (!exact(row, ['kind', 'representation', 'options', 'warnings', 'changes']) || row.kind !== step.operation || !safeStrings(row.representation, 512) || row.representation.length === 0 || !safeOptions(row.options) || JSON.stringify(row.options) !== JSON.stringify(expectedOptions(step)) || !safeStrings(row.warnings) || !safeStrings(row.changes)) return null
    result.push(row as OperationEvidence)
  }
  return result
}
function parseFidelity(value: unknown, plan: ExecutionPlan): ContainerOutput['fidelity'] | null {
  if (!exact(value, ['tier', 'passed', 'metrics', 'losses']) || !['F1', 'F2'].includes(value.tier as string) || value.passed !== true || !plainObject(value.metrics) || Object.keys(value.metrics).length > 32 || !Object.entries(value.metrics).every(([key, part]) => /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(key) && (part === null || typeof part === 'boolean' || typeof part === 'number' && Number.isFinite(part))) || !safeStrings(value.losses)) return null
  const expectedTier = plan.operations.some((step) => step.operation === 'assign_crs' || step.operation === 'repair' || step.operation === 'reproject') ? 'F2' : 'F1'
  if (value.tier !== expectedTier) return null
  if (value.tier === 'F2') {
    const metrics = value.metrics as Record<string, unknown>
    const required = ['referenceDelta', 'featureCountBefore', 'featureCountAfter', 'coordinateCountBefore', 'coordinateCountAfter', 'lossCount']
    if (!required.every((key) => key in metrics)) return null
    if (typeof metrics.referenceDelta !== 'number' || metrics.referenceDelta < 0 || metrics.referenceDelta > PF204_F2_MAX_REFERENCE_DELTA) return null
    if (!['featureCountBefore', 'featureCountAfter', 'coordinateCountBefore', 'coordinateCountAfter', 'lossCount'].every((key) => typeof metrics[key] === 'number' && Number.isInteger(metrics[key]) && (metrics[key] as number) >= 0 && (metrics[key] as number) <= 300000000)) return null
    if (metrics.lossCount !== 0 || value.losses.length !== 0) return null
    for (const step of plan.operations) {
      if (step.operation === 'package' || step.operation === 'convert') continue
      const prefix = step.operation === 'assign_crs' ? 'Assign' : step.operation === 'reproject' ? 'Reproject' : 'Repair'
      const get = (name: string) => metrics[`${prefix}${name}`]
      if (typeof get('ReferenceDelta') !== 'number' || (get('ReferenceDelta') as number) < 0) return null
      if (step.operation === 'assign_crs' && (get('ReferenceDelta') as number) > PF204_F2_MAX_ASSIGN_DELTA) return null
      if (step.operation === 'reproject' && (get('ReferenceDelta') as number) > PF204_F2_MAX_REFERENCE_DELTA) return null
      if (!['FeatureCountBefore', 'FeatureCountAfter', 'CoordinateCountBefore', 'CoordinateCountAfter'].every((key) => typeof get(key) === 'number' && Number.isInteger(get(key)) && (get(key) as number) >= 0 && (get(key) as number) <= 300000000)) return null
      if (get('FeatureCountBefore') !== get('FeatureCountAfter')) return null
      if (get('PropertySchemaPreserved') !== true) return null
      if (step.operation !== 'repair' && (get('CoordinateCountBefore') !== get('CoordinateCountAfter') || get('GeometryTypeChanged') !== false)) return null
      if (step.operation !== 'repair' && get('TargetCrsMatch') !== true) return null
      if (step.operation === 'repair') {
        if (!['InvalidCountBefore', 'InvalidCountAfter'].every((key) => typeof get(key) === 'number' && Number.isInteger(get(key)) && (get(key) as number) >= 0 && (get(key) as number) <= 300000000) || get('InvalidCountAfter') !== 0 || typeof get('GeometryChanged') !== 'boolean' || get('InvalidCountBefore') !== 0 && get('GeometryChanged') !== true) return null
      }
    }
  }
  return value as ContainerOutput['fidelity']
}

async function readBoundedBody(body: ReadableStream<Uint8Array>, maximum: number): Promise<ArrayBuffer | null> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      size += next.value.byteLength
      if (size > maximum) {
        await reader.cancel('PF204_OUTPUT_TOO_LARGE')
        return null
      }
      chunks.push(next.value)
    }
  } finally {
    reader.releaseLock()
  }
  const output = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.byteLength }
  return output.buffer
}

const containerFailureCodes = new Set<Pf204ErrorCode>([
  'PF204_INVALID_REQUEST', 'PF204_CRS_UNCONFIRMED', 'PF204_CRS_INVALID',
  'PF204_CRS_GRID_UNAVAILABLE', 'PF204_DRIVER_DENIED', 'PF204_RESOURCE_LIMIT',
  'PF204_EXECUTION_FAILED', 'PF204_OUTPUT_INVALID',
])
async function parseContainerFailure(response: Response): Promise<ExecutionFailure | null> {
  if (!response.body) return null
  const bytes = await readBoundedBody(response.body, 512)
  if (!bytes) return null
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes)) as unknown
    if (!exact(value, ['ok', 'code']) || value.ok !== false || typeof value.code !== 'string' || !containerFailureCodes.has(value.code as Pf204ErrorCode)) return null
    return { ok: false, code: value.code as Pf204ErrorCode }
  } catch { return null }
}

/** Streams only the PF-202 canonical object to the private Container endpoint. */
export async function executePrivateVectorPlan(env: ExecutionEnvironment, input: CanonicalInput, attemptNo: number, plan: ExecutionPlan, outputKey: string): Promise<ExecutionOutcome> {
  if (!Number.isSafeInteger(attemptNo) || attemptNo < 1 || input.objectKey !== `${input.jobId}/input/upload` || !Number.isSafeInteger(input.bytes) || input.bytes < 1 || input.bytes > PF204_LIMITS.maxInputBytes) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  const object = await env.CONVERSION_PRIVATE.get(input.objectKey)
  if (!object || !object.body || object.size !== input.bytes) return { ok: false, code: 'PF204_INVALID_REQUEST' }
  const release = acquireContainerWork()
  if (!release) return { ok: false, code: 'PF204_RESOURCE_LIMIT' }
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), PF204_LIMITS.timeoutMs)
  try {
    const container = env.CONVERSION_CONTAINER.getByName('projectionfinder-conversion-runtime-v1')
    await container.startAndWaitForPorts()
    const response = await container.fetch(new Request('http://projectionfinder-conversion/execute', {
      method: 'POST', signal: controller.signal,
      headers: {
        'content-type': input.mimeType,
        'content-length': String(input.bytes),
        'x-pf204-protocol': PF204_PROTOCOL_VERSION,
        'x-pf204-job-id': input.jobId,
        'x-pf204-artifact-id': input.artifactId,
        'x-pf204-attempt': String(attemptNo),
        'x-pf204-input-sha256': input.sha256,
        'x-pf204-plan': JSON.stringify(plan),
      }, body: object.body, duplex: 'half',
    } as RequestInit))
    if (response.status === 408 || response.status >= 500) return { ok: false, code: 'PF204_CONTAINER_UNAVAILABLE' }
    if (response.status === 429) return await parseContainerFailure(response) ?? { ok: false, code: 'PF204_CONTAINER_UNAVAILABLE' }
    if (response.status !== 200) return await parseContainerFailure(response) ?? { ok: false, code: 'PF204_EXECUTION_FAILED' }
    if (!response.body) return { ok: false, code: 'PF204_EXECUTION_FAILED' }
    const declaredBytes = responseHeader(response, 'x-pf204-output-bytes')
    const declaredHash = responseHeader(response, 'x-pf204-output-sha256')
    const driver = responseHeader(response, 'x-pf204-driver')
    const gdalVersion = responseHeader(response, 'x-pf204-gdal-version')
    const projVersion = responseHeader(response, 'x-pf204-proj-version')
    const geosVersion = responseHeader(response, 'x-pf204-geos-version')
    const durationMs = responseHeader(response, 'x-pf204-duration-ms')
    const peakMemoryBytes = responseHeader(response, 'x-pf204-peak-memory-bytes')
    const peakDiskBytes = responseHeader(response, 'x-pf204-peak-disk-bytes')
    const layers = responseHeader(response, 'x-pf204-input-layer-count')
    const bands = responseHeader(response, 'x-pf204-input-band-count')
    const crsStatus = responseHeader(response, 'x-pf204-crs-status')
    const axisOrder = responseHeader(response, 'x-pf204-axis-order')
    const confirmedSourceCrsHeader = responseHeader(response, 'x-pf204-confirmed-source-crs')
    const mimeType = response.headers.get('content-type')
    if (!declaredBytes || !/^[1-9][0-9]{0,8}$/.test(declaredBytes) || Number(declaredBytes) > PF204_LIMITS.maxOutputBytes || !declaredHash || !/^[a-f0-9]{64}$/.test(declaredHash) || !(driver === 'GeoJSON' || driver === 'GPKG') || !gdalVersion || !projVersion || !geosVersion || [gdalVersion, projVersion, geosVersion].some((value) => value.length > 128 || /[\r\n\0]/.test(value)) || !durationMs || !peakMemoryBytes || !peakDiskBytes || ![durationMs, peakMemoryBytes, peakDiskBytes].every((value) => /^(?:0|[1-9][0-9]{0,11})$/.test(value)) || !layers || !bands || ![layers, bands].every((value) => /^(?:0|[1-9][0-9]{0,5})$/.test(value)) || !crsStatus || !['known', 'candidate', 'ambiguous', 'unknown', 'invalid'].includes(crsStatus) || !axisOrder || !['xy', 'yx', 'unknown'].includes(axisOrder) || !confirmedSourceCrsHeader || confirmedSourceCrsHeader !== 'null' && !isConfirmedCrs(confirmedSourceCrsHeader) || !mimeType || !contentType.test(mimeType)) return { ok: false, code: 'PF204_CONTAINER_PROTOCOL' }
    let operations: OperationEvidence[] | null; let grids: string[] | null; let fidelity: ContainerOutput['fidelity'] | null
    try {
      operations = parseOperations(parseEvidenceJson(response, 'x-pf204-effective-operations'), plan)
      const parsedGrids = parseEvidenceJson(response, 'x-pf204-used-proj-grids')
      grids = safeStrings(parsedGrids, 256) && parsedGrids.every((grid) => /^[A-Za-z0-9_.-]+$/.test(grid)) ? parsedGrids : null
      fidelity = parseFidelity(parseEvidenceJson(response, 'x-pf204-fidelity'), plan)
    } catch { return { ok: false, code: 'PF204_CONTAINER_PROTOCOL' } }
    if (!operations || !grids || !fidelity) return { ok: false, code: 'PF204_CONTAINER_PROTOCOL' }
    if (Number(peakMemoryBytes) > PF204_LIMITS.maxPeakMemoryBytes || Number(peakDiskBytes) > PF204_LIMITS.maxPeakStagedDiskBytes) {
      console.warn('pf_security_denial', { route: 'conversion_execute', stage: 'resource', code: 'PF204_RESOURCE_LIMIT', size_class: 'bounded', cap: Number(peakMemoryBytes) > PF204_LIMITS.maxPeakMemoryBytes ? 'peak_memory' : 'peak_staged_disk', correlation_id: '' })
      return { ok: false, code: 'PF204_RESOURCE_LIMIT'
      }
    }
    const bytes = await readBoundedBody(response.body, PF204_LIMITS.maxOutputBytes)
    if (!bytes || bytes.byteLength !== Number(declaredBytes) || bytes.byteLength < 1) return { ok: false, code: 'PF204_OUTPUT_INVALID' }
    const calculated = hex(await crypto.subtle.digest('SHA-256', bytes))
    if (calculated !== declaredHash) return { ok: false, code: 'PF204_OUTPUT_INVALID' }
    await env.CONVERSION_PRIVATE.put(outputKey, bytes, { httpMetadata: { contentType: mimeType } })
    return { ok: true, output: { objectKey: outputKey, byteCount: bytes.byteLength, sha256: calculated, driver, mimeType, gdalVersion, projVersion, geosVersion, durationMs: Number(durationMs), peakMemoryBytes: Number(peakMemoryBytes), peakDiskBytes: Number(peakDiskBytes), inspection: { layers: Number(layers), bands: Number(bands), crsStatus: crsStatus as ContainerOutput['inspection']['crsStatus'], axisOrder: axisOrder as ContainerOutput['inspection']['axisOrder'] }, confirmedSourceCrs: confirmedSourceCrsHeader === 'null' ? null : confirmedSourceCrsHeader, operations, grids, fidelity } }
  } catch (error) {
    return { ok: false, code: error instanceof DOMException && error.name === 'AbortError' ? 'PF204_CONTAINER_UNAVAILABLE' : 'PF204_CONTAINER_UNAVAILABLE' }
  } finally { clearTimeout(timeout); release() }
}
