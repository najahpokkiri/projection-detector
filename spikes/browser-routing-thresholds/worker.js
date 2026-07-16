import { parseGeoJSON } from '/src/services/parsers/geojsonParser.ts'
import { parseCSV } from '/src/services/parsers/csvParser.ts'

function countCoordinates(value) {
  if (Array.isArray(value)) {
    if (value.length >= 2 && value.every((item) => typeof item === 'number')) return 1
    return value.reduce((total, item) => total + countCoordinates(item), 0)
  }
  if (!value || typeof value !== 'object') return 0
  return Object.values(value).reduce((total, item) => total + countCoordinates(item), 0)
}

function summarize(result, operation) {
  const features = result.features?.features ?? []
  return {
    outcome: 'ok',
    format: result.format,
    crsStatus: result.crs?.status ?? null,
    crsEpsg: result.crs?.epsg ?? null,
    axisOrderWarning: result.crs?.axisOrderWarning ?? false,
    featureCount: features.length || (typeof result.metadata?.featureCount === 'number' ? result.metadata.featureCount : 0),
    coordinateCount: countCoordinates(features),
    bbox: result.bbox ?? null,
    operationPolicy: operation === 'parseGeoJSON' || operation === 'parseCSV' ? 'inspection-only' : 'unknown',
  }
}

self.onmessage = async ({ data }) => {
  const started = performance.now()
  try {
    const text = new TextDecoder().decode(data.buffer)
    const result = data.operation === 'parseCSV' ? await parseCSV(text) : await parseGeoJSON(text)
    const response = new TextEncoder().encode(JSON.stringify({
      ...summarize(result, data.operation),
      workerComputeMs: Number((performance.now() - started).toFixed(3)),
    }))
    self.postMessage(response.buffer, [response.buffer])
  } catch (error) {
    const response = new TextEncoder().encode(JSON.stringify({
      outcome: 'error',
      errorName: error?.name ?? 'Error',
      error: String(error?.message ?? error).slice(0, 500),
      workerComputeMs: Number((performance.now() - started).toFixed(3)),
    }))
    self.postMessage(response.buffer, [response.buffer])
  }
}
