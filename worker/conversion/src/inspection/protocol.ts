/** PF-203's strict Worker-to-Container inspection contract. */
export const PF203_CODES = {
  INVALID_REQUEST: 'PF203_INVALID_REQUEST',
  INPUT_TOO_LARGE: 'PF203_INPUT_TOO_LARGE',
  CAPABILITY_DISABLED: 'PF203_CAPABILITY_DISABLED',
  OBJECT_KEY_DENIED: 'PF203_OBJECT_KEY_DENIED',
  CONTAINER_UNAVAILABLE: 'PF203_CONTAINER_UNAVAILABLE',
  CONTAINER_PROTOCOL: 'PF203_CONTAINER_PROTOCOL',
  ARCHIVE_MALFORMED: 'PF203_ARCHIVE_MALFORMED',
  ARCHIVE_UNSAFE_PATH: 'PF203_ARCHIVE_UNSAFE_PATH',
  ARCHIVE_LINK: 'PF203_ARCHIVE_LINK',
  ARCHIVE_ENCRYPTED: 'PF203_ARCHIVE_ENCRYPTED',
  ARCHIVE_NESTED: 'PF203_ARCHIVE_NESTED',
  ARCHIVE_EXPANSION_RATIO: 'PF203_ARCHIVE_EXPANSION_RATIO',
  UNSUPPORTED_INPUT: 'PF203_UNSUPPORTED_INPUT',
  GDAL_REJECTED: 'PF203_GDAL_REJECTED',
  RESOURCE_LIMIT: 'PF203_RESOURCE_LIMIT',
} as const

export type Pf203Code = typeof PF203_CODES[keyof typeof PF203_CODES]
export type InspectionDriver = 'GeoJSON' | 'ESRI Shapefile' | 'GTiff'
export type RecommendedRuntime = 'local' | 'server' | 'unsupported'
export type InspectionResult = {
  version: '1.0'; jobId: string
  input: { artifactId: string; mimeType: string; bytes: number; sha256: string }
  driver: string; container?: string
  layers?: Array<{ name: string; featureCount: number | null; geometryTypes: string[]; valid: boolean | null }>
  bands?: Array<{ index: number; dataType: string; nodata?: number | null; colorInterpretation?: string | null }>
  crs: { status: 'known' | 'candidate' | 'ambiguous' | 'unknown' | 'invalid'; authority?: string | null; confidence: number; axisOrder: 'xy' | 'yx' | 'unknown'; evidence: string[]; candidates: Array<{ authority: string; score: number; evidence: string[] }>; requiresConfirmation: boolean }
  extent: [number, number, number, number] | null; warnings: string[]; recommendedRuntime: RecommendedRuntime
}
export type InspectionFailure = { ok: false; code: Pf203Code }
export type InspectionSuccess = { ok: true; result: InspectionResult }
export type InspectionOutcome = InspectionFailure | InspectionSuccess
export type InspectionInput = { jobId: string; artifactId: string; objectKey: string; mimeType: string; bytes: number; sha256: string }
/** Untrusted inspection callers may provide ownership only, never time or object metadata. */
export type InspectionRequest = { jobId: string; capabilityHash: string }
export type InspectionCapabilities = { geojson: boolean; shapefileZip: boolean; geotiff: boolean }

export const PF203_LIMITS = {
  maxInputBytes: 16 * 1024 * 1024, maxArchiveMembers: 128, maxArchivePathBytes: 512,
  maxArchiveUncompressedBytes: 32 * 1024 * 1024, maxArchiveMemberBytes: 16 * 1024 * 1024,
  maxArchiveExpansionRatio: 50, maxVectorLayers: 16, maxVectorFeatures: 3_000,
  maxRasterDimension: 16_384, maxRasterPixels: 100_000_000, maxRasterBands: 16,
  maxConcurrentInspections: 1, containerStartTimeoutMs: 15_000, containerFetchTimeoutMs: 15_000,
  maxContainerJsonBytes: 256 * 1024,
} as const

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const hash = /^[a-f0-9]{64}$/
const authority = /^[A-Z0-9_]+:[A-Za-z0-9._-]+$/
const own = (value: object, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
const record = (value: unknown): Record<string, unknown> | null => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const integer = (value: unknown, minimum: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum
const string = (value: unknown, maximum?: number): value is string => typeof value === 'string' && (maximum === undefined || value.length <= maximum)
const strings = (value: unknown, maximum?: number): value is string[] => Array.isArray(value) && value.every((item) => string(item, maximum))
const unique = (value: readonly string[]) => new Set(value).size === value.length

export function enabledDriver(input: Pick<InspectionInput, 'mimeType'>, capabilities: InspectionCapabilities): InspectionDriver | null {
  if (input.mimeType === 'application/geo+json' && capabilities.geojson) return 'GeoJSON'
  if (input.mimeType === 'application/zip' && capabilities.shapefileZip) return 'ESRI Shapefile'
  if ((input.mimeType === 'image/tiff' || input.mimeType === 'image/geotiff') && capabilities.geotiff) return 'GTiff'
  return null
}

export function validateInspectionInput(input: InspectionInput, capabilities: InspectionCapabilities): InspectionFailure | { ok: true; driver: InspectionDriver } {
  if (!uuid.test(input.jobId) || !uuid.test(input.artifactId) || !hash.test(input.sha256) || !integer(input.bytes, 1) || !string(input.mimeType)) return { ok: false, code: PF203_CODES.INVALID_REQUEST }
  if (input.bytes > PF203_LIMITS.maxInputBytes) return { ok: false, code: PF203_CODES.INPUT_TOO_LARGE }
  if (input.objectKey !== `${input.jobId}/input/upload`) return { ok: false, code: PF203_CODES.OBJECT_KEY_DENIED }
  const driver = enabledDriver(input, capabilities)
  return driver ? { ok: true, driver } : { ok: false, code: PF203_CODES.CAPABILITY_DISABLED }
}

export function validateInspectionRequest(input: InspectionRequest): InspectionFailure | { ok: true } {
  return own(input, ['jobId', 'capabilityHash']) && uuid.test(input.jobId) && hash.test(input.capabilityHash)
    ? { ok: true } : { ok: false, code: PF203_CODES.INVALID_REQUEST }
}

function validLayers(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => {
    const layer = record(item)
    return !!layer && own(layer, ['name', 'featureCount', 'geometryTypes', 'valid']) && string(layer.name, 256)
      && (layer.featureCount === null || integer(layer.featureCount, 0)) && strings(layer.geometryTypes) && unique(layer.geometryTypes)
      && (typeof layer.valid === 'boolean' || layer.valid === null)
  })
}
function validBands(value: unknown): boolean {
  return Array.isArray(value) && value.every((item) => {
    const band = record(item); if (!band) return false
    const allowed = Object.keys(band).every((key) => ['index', 'dataType', 'nodata', 'colorInterpretation'].includes(key))
    return allowed && ['index', 'dataType'].every((key) => Object.prototype.hasOwnProperty.call(band, key)) && integer(band.index, 1) && string(band.dataType)
      && (!Object.prototype.hasOwnProperty.call(band, 'nodata') || band.nodata === null || finite(band.nodata))
      && (!Object.prototype.hasOwnProperty.call(band, 'colorInterpretation') || band.colorInterpretation === null || string(band.colorInterpretation))
  })
}
function validCrs(value: unknown): boolean {
  const crs = record(value); if (!crs) return false
  if (!own(crs, ['status', 'confidence', 'axisOrder', 'evidence', 'candidates', 'requiresConfirmation'])) {
    const allowed = Object.keys(crs).every((key) => ['status', 'authority', 'confidence', 'axisOrder', 'evidence', 'candidates', 'requiresConfirmation'].includes(key))
    if (!allowed || !['status', 'confidence', 'axisOrder', 'evidence', 'candidates', 'requiresConfirmation'].every((key) => Object.prototype.hasOwnProperty.call(crs, key))) return false
  }
  const candidateOk = Array.isArray(crs.candidates) && crs.candidates.every((item) => {
    const candidate = record(item)
    return !!candidate && own(candidate, ['authority', 'score', 'evidence']) && string(candidate.authority) && finite(candidate.score) && candidate.score >= 0 && candidate.score <= 1 && strings(candidate.evidence)
  })
  return ['known', 'candidate', 'ambiguous', 'unknown', 'invalid'].includes(crs.status as string) && finite(crs.confidence) && crs.confidence >= 0 && crs.confidence <= 1
    && ['xy', 'yx', 'unknown'].includes(crs.axisOrder as string) && strings(crs.evidence, 500) && candidateOk && typeof crs.requiresConfirmation === 'boolean'
    && (!Object.prototype.hasOwnProperty.call(crs, 'authority') || crs.authority === null || (string(crs.authority) && authority.test(crs.authority)))
}

/** Exact runtime equivalent of the frozen inspection-result.v1 schema. */
export function isInspectionResult(value: unknown): value is InspectionResult {
  const result = record(value); if (!result) return false
  const allowed = ['version', 'jobId', 'input', 'driver', 'container', 'layers', 'bands', 'crs', 'extent', 'warnings', 'recommendedRuntime']
  if (!Object.keys(result).every((key) => allowed.includes(key)) || !['version', 'jobId', 'input', 'driver', 'crs', 'extent', 'warnings', 'recommendedRuntime'].every((key) => Object.prototype.hasOwnProperty.call(result, key))) return false
  const input = record(result.input)
  const inputOk = !!input && own(input, ['artifactId', 'mimeType', 'bytes', 'sha256']) && string(input.artifactId) && uuid.test(input.artifactId) && string(input.mimeType) && integer(input.bytes, 0) && string(input.sha256) && hash.test(input.sha256)
  const extentOk = result.extent === null || (Array.isArray(result.extent) && result.extent.length === 4 && result.extent.every(finite))
  return result.version === '1.0' && string(result.jobId) && uuid.test(result.jobId) && inputOk && string(result.driver, 64)
    && (!Object.prototype.hasOwnProperty.call(result, 'container') || string(result.container, 64))
    && (!Object.prototype.hasOwnProperty.call(result, 'layers') || validLayers(result.layers)) && (!Object.prototype.hasOwnProperty.call(result, 'bands') || validBands(result.bands))
    && validCrs(result.crs) && extentOk && strings(result.warnings, 500) && ['local', 'server', 'unsupported'].includes(result.recommendedRuntime as string)
}

export function parseContainerInspection(value: unknown, input: InspectionInput): InspectionOutcome {
  const payload = record(value); if (!payload) return { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
  if (payload.ok === false && own(payload, ['ok', 'code']) && typeof payload.code === 'string' && Object.values(PF203_CODES).includes(payload.code as Pf203Code)) return { ok: false, code: payload.code as Pf203Code }
  if (payload.ok !== true || !own(payload, ['ok', 'result']) || !isInspectionResult(payload.result)) return { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
  const result = payload.result
  if (result.jobId !== input.jobId || result.input.artifactId !== input.artifactId || result.input.mimeType !== input.mimeType || result.input.bytes !== input.bytes || result.input.sha256 !== input.sha256) return { ok: false, code: PF203_CODES.CONTAINER_PROTOCOL }
  return { ok: true, result }
}
