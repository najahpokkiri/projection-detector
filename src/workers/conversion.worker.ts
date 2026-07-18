import { parseCSV } from '@/services/parsers/csvParser'
import { parseGeoJSON } from '@/services/parsers/geojsonParser'
import { parseShapefile } from '@/services/parsers/shapefileParser'
import {
  defaultFileName,
  geoJsonToCsv,
  geoJsonToShapefileZip,
} from './formats'
import {
  conversionError,
  isCancelRequest,
  isConversionRequest,
  isParseRequest,
  PF500_LIMITS,
  redactConversionError,
  type LocalConversionRequest,
  type LocalConversionResult,
  type LocalConversionWorkerResponse,
  type LocalParseFormat,
  type LocalParseRequest,
  type LocalParseWorkerResponse,
} from './protocol'

const active = new Map<string, AbortController>()

/** Execute one request. Exported for deterministic protocol tests without faking a browser Worker. */
export async function executeConversion(
  request: LocalConversionRequest,
  signal?: AbortSignal
): Promise<LocalConversionResult> {
  validateRequest(request)
  const inputBytes = request.input.byteLength
  const parsed = await parseSource(request.operation, request.input, signal)
  checkCancelled(signal)
  const features = parsed.features
  if (!features) throw conversionError('PF500_INVALID_INPUT', 'Input contains no feature collection', request.operation)
  if (features.features.length > PF500_LIMITS.maxFeatures) {
    throw conversionError('PF500_FEATURE_LIMIT', 'Feature count exceeds local conversion limit', request.operation, PF500_LIMITS.maxFeatures)
  }

  let data: ArrayBuffer
  let mimeType: LocalConversionResult['mimeType']
  switch (request.operation) {
    case 'geojson-to-shapefile':
      data = geoJsonToShapefileZip(features, parsed.crs.wkt, signal)
      mimeType = 'application/zip'
      break
    case 'geojson-to-csv':
      data = encodeText(geoJsonToCsv(features, signal))
      mimeType = 'text/csv'
      break
    case 'shapefile-to-geojson':
    case 'csv-to-geojson':
      data = encodeText(JSON.stringify(features))
      mimeType = 'application/geo+json'
      break
  }
  if (data.byteLength > PF500_LIMITS.maxOutputBytes) {
    throw conversionError('PF500_OUTPUT_TOO_LARGE', 'Conversion output exceeds local limit', request.operation, PF500_LIMITS.maxOutputBytes)
  }
  return {
    operation: request.operation,
    data,
    mimeType,
    fileName: defaultFileName(request.operation),
    summary: {
      format: parsed.format,
      featureCount: features.features.length,
      bbox: parsed.bbox,
      crsStatus: parsed.crs.status,
      epsg: parsed.crs.epsg,
    },
    inputBytes,
    outputBytes: data.byteLength,
  }
}

/** Parse an eligible upload inside the Worker while retaining its existing CRS evidence. */
export async function executeParse(request: LocalParseRequest, signal?: AbortSignal) {
  validateParseRequest(request)
  return parseSource(request.format, request.input, signal)
}

function validateRequest(request: LocalConversionRequest): void {
  if (!isConversionRequest(request)) {
    throw conversionError('PF500_INVALID_REQUEST', 'Invalid local conversion request')
  }
  const actualBytes = request.input.byteLength
  if (request.metadata?.byteLength !== undefined && request.metadata.byteLength !== actualBytes) {
    throw conversionError('PF500_INVALID_REQUEST', 'Input metadata does not match transferred bytes', request.operation)
  }
  if (actualBytes > PF500_LIMITS.maxInputBytes) {
    throw conversionError('PF500_INPUT_TOO_LARGE', 'Input exceeds local conversion limit', request.operation, PF500_LIMITS.maxInputBytes)
  }
}

function validateParseRequest(request: LocalParseRequest): void {
  if (!isParseRequest(request)) throw conversionError('PF500_INVALID_REQUEST', 'Invalid local parse request')
  const actualBytes = request.input.byteLength
  if (request.metadata?.byteLength !== undefined && request.metadata.byteLength !== actualBytes) {
    throw conversionError('PF500_INVALID_REQUEST', 'Input metadata does not match transferred bytes')
  }
  if (actualBytes > PF500_LIMITS.maxInputBytes) {
    throw conversionError('PF500_INPUT_TOO_LARGE', 'Input exceeds local conversion limit', undefined, PF500_LIMITS.maxInputBytes)
  }
}

async function parseSource(
  operation: LocalConversionRequest['operation'] | LocalParseFormat,
  input: ArrayBuffer,
  signal?: AbortSignal
) {
  checkCancelled(signal)
  try {
    switch (operation) {
      case 'geojson-to-shapefile':
      case 'geojson-to-csv':
      case 'geojson':
        return await parseGeoJSON(decodeText(input))
      case 'csv-to-geojson':
      case 'csv':
        return await parseCSV(decodeText(input))
      case 'shapefile-to-geojson':
      case 'shapefile':
        return await parseShapefile(input)
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) throw error
    throw conversionError('PF500_INVALID_INPUT', 'Input could not be parsed')
  }
}

function decodeText(input: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(input)
  } catch {
    throw conversionError('PF500_INVALID_INPUT', 'Input is not valid UTF-8')
  }
}

function encodeText(text: string): ArrayBuffer {
  // UTF-8 can use up to three bytes per BMP code unit; reject obvious oversized
  // output before allocating the encoded buffer.
  if (text.length > PF500_LIMITS.maxOutputBytes / 3) {
    throw conversionError('PF500_OUTPUT_TOO_LARGE', 'Conversion output exceeds local limit', undefined, PF500_LIMITS.maxOutputBytes)
  }
  const bytes = new TextEncoder().encode(text)
  const output = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(output).set(bytes)
  return output
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw conversionError('PF500_CANCELLED', 'Conversion cancelled')
}

function postResponse(response: LocalConversionWorkerResponse | LocalParseWorkerResponse): void {
  const scope = globalThis as unknown as {
    postMessage?: (message: LocalConversionWorkerResponse | LocalParseWorkerResponse, transfer?: Transferable[]) => void
  }
  if (typeof scope.postMessage !== 'function') return
  const transfer = response.ok && response.type === 'result' ? [response.result.data] : []
  scope.postMessage(response, transfer)
}

function installWorkerListener(): void {
  // Vitest runs in jsdom; only a dedicated Worker global should install this listener.
  if (typeof document !== 'undefined') return
  const scope = globalThis as unknown as {
    addEventListener?: (type: string, listener: (event: MessageEvent<unknown>) => void) => void
  }
  if (typeof scope.addEventListener !== 'function') return
  scope.addEventListener('message', (event) => {
    const value = event.data
    if (isCancelRequest(value)) {
      active.get(value.id)?.abort()
      return
    }
    if (isParseRequest(value)) {
      const controller = new AbortController()
      active.set(value.id, controller)
      void executeParse(value, controller.signal)
        .then((result) => postResponse({ type: 'parse-result', id: value.id, ok: true, result }))
        .catch((error: unknown) => postResponse({
          type: 'parse-result',
          id: value.id,
          ok: false,
          error: redactConversionError(error, undefined, controller.signal),
        }))
        .finally(() => active.delete(value.id))
      return
    }
    if (!isConversionRequest(value)) {
      postResponse({
        type: 'result',
        id: typeof value === 'object' && value !== null && 'id' in value ? String(value.id) : 'unknown',
        ok: false,
        error: conversionError('PF500_INVALID_REQUEST', 'Invalid local conversion request'),
      })
      return
    }
    const controller = new AbortController()
    active.set(value.id, controller)
    void executeConversion(value, controller.signal)
      .then((result) => {
        postResponse({ type: 'result', id: value.id, ok: true, result })
      })
      .catch((error: unknown) => {
        postResponse({
          type: 'result',
          id: value.id,
          ok: false,
          error: redactConversionError(error, value.operation, controller.signal),
        })
      })
      .finally(() => active.delete(value.id))
  })
}

installWorkerListener()
