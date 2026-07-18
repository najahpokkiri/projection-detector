import type { ParseResult } from '@/types'

/** Operations supported by the dependency-ready PF-500 local lane. */
export type LocalConversionOperation =
  | 'geojson-to-shapefile'
  | 'shapefile-to-geojson'
  | 'csv-to-geojson'
  | 'geojson-to-csv'

export type LocalParseFormat = 'geojson' | 'csv' | 'shapefile'

export const PF500_LIMITS = {
  /**
   * Feature, coordinate, and property ceilings are exercised at their exact
   * boundaries. Byte values are enforced safety guards above the largest
   * observed valid cases, not claims of near-ceiling browser measurements.
   */
  maxInputBytes: 1 * 1024 * 1024,
  maxOutputBytes: 2 * 1024 * 1024,
  maxFeatures: 3_000,
  maxCoordinates: 3_000,
  maxProperties: 128,
} as const

export type LocalConversionErrorCode =
  | 'PF500_INVALID_REQUEST'
  | 'PF500_INPUT_TOO_LARGE'
  | 'PF500_OUTPUT_TOO_LARGE'
  | 'PF500_FEATURE_LIMIT'
  | 'PF500_COORDINATE_LIMIT'
  | 'PF500_PROPERTY_LIMIT'
  | 'PF500_CRS_AMBIGUOUS'
  | 'PF500_UNSUPPORTED_GEOMETRY'
  | 'PF500_INVALID_INPUT'
  | 'PF500_CANCELLED'
  | 'PF500_CONVERSION_FAILED'

export interface LocalConversionRequest {
  type: 'convert'
  id: string
  operation: LocalConversionOperation
  input: ArrayBuffer
  /** Metadata is supplied before transfer so limits can be checked without reading the buffer. */
  metadata?: {
    byteLength?: number
    fileName?: string
  }
}

export interface LocalConversionCancelRequest {
  type: 'cancel'
  id: string
}

export interface LocalParseRequest {
  type: 'parse'
  id: string
  format: LocalParseFormat
  input: ArrayBuffer
  metadata?: {
    byteLength?: number
    fileName?: string
  }
}

export type LocalConversionWorkerRequest = LocalConversionRequest | LocalParseRequest | LocalConversionCancelRequest

export interface LocalConversionSummary {
  format: ParseResult['format']
  featureCount: number
  bbox?: [number, number, number, number]
  crsStatus: ParseResult['crs']['status']
  epsg?: number
}

export interface LocalConversionResult {
  operation: LocalConversionOperation
  data: ArrayBuffer
  mimeType: 'application/zip' | 'application/geo+json' | 'text/csv'
  fileName: string
  summary: LocalConversionSummary
  inputBytes: number
  outputBytes: number
}

export interface LocalConversionSuccess {
  type: 'result'
  id: string
  ok: true
  result: LocalConversionResult
}

export interface LocalConversionError {
  code: LocalConversionErrorCode
  message: string
  operation?: LocalConversionOperation
  limit?: number
}

export interface LocalConversionFailure {
  type: 'result'
  id: string
  ok: false
  error: LocalConversionError
}

export type LocalConversionWorkerResponse = LocalConversionSuccess | LocalConversionFailure

export interface LocalParseSuccess {
  type: 'parse-result'
  id: string
  ok: true
  result: ParseResult
}

export interface LocalParseFailure {
  type: 'parse-result'
  id: string
  ok: false
  error: LocalConversionError
}

export type LocalParseWorkerResponse = LocalParseSuccess | LocalParseFailure

export function isConversionOperation(value: unknown): value is LocalConversionOperation {
  return (
    value === 'geojson-to-shapefile' ||
    value === 'shapefile-to-geojson' ||
    value === 'csv-to-geojson' ||
    value === 'geojson-to-csv'
  )
}

export function isParseFormat(value: unknown): value is LocalParseFormat {
  return value === 'geojson' || value === 'csv' || value === 'shapefile'
}

export function isConversionRequest(value: unknown): value is LocalConversionRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<LocalConversionRequest>
  return (
    request.type === 'convert' &&
    typeof request.id === 'string' &&
    request.id.length > 0 &&
    isConversionOperation(request.operation) &&
    request.input instanceof ArrayBuffer
  )
}

export function isCancelRequest(value: unknown): value is LocalConversionCancelRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<LocalConversionCancelRequest>
  return request.type === 'cancel' && typeof request.id === 'string' && request.id.length > 0
}

export function isParseRequest(value: unknown): value is LocalParseRequest {
  if (!value || typeof value !== 'object') return false
  const request = value as Partial<LocalParseRequest>
  return (
    request.type === 'parse' &&
    typeof request.id === 'string' &&
    request.id.length > 0 &&
    isParseFormat(request.format) &&
    request.input instanceof ArrayBuffer
  )
}

/** Do not expose parser stacks, file names, or input excerpts to the UI. */
export function redactConversionError(
  error: unknown,
  operation?: LocalConversionOperation,
  signal?: AbortSignal
): LocalConversionError {
  if (signal?.aborted || (error instanceof DOMException && error.name === 'AbortError')) {
    return { code: 'PF500_CANCELLED', message: 'Conversion cancelled', operation }
  }

  if (isConversionError(error)) {
    return { ...error, operation: error.operation ?? operation }
  }

  return {
    code: 'PF500_CONVERSION_FAILED',
    message: 'Local conversion failed',
    operation,
  }
}

function isConversionError(value: unknown): value is LocalConversionError {
  if (!value || typeof value !== 'object') return false
  const error = value as Partial<LocalConversionError>
  return (
    typeof error.code === 'string' &&
    error.code.startsWith('PF500_') &&
    typeof error.message === 'string'
  )
}

export function conversionError(
  code: LocalConversionErrorCode,
  message: string,
  operation?: LocalConversionOperation,
  limit?: number
): LocalConversionError {
  return { code, message, operation, limit }
}
