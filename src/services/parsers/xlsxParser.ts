/**
 * XLSX Parser
 *
 * Parses Excel files with coordinate columns and converts to GeoJSON.
 * Detects lat/lon, x/y, easting/northing column patterns.
 */

import * as XLSX from 'xlsx'
import type { ParseResult, CRSResult } from '@/types'
import { getCRSDefinition } from '@/crs/registry'
import { analyzeCoordinates } from '@/services/detection/coordinateAnalyzer'
import { generateCandidates } from '@/services/detection/candidateGenerator'
import { scorePlausibility } from '@/services/detection/transformPlausibility'

/**
 * Column detection result
 */
export interface CoordinateColumns {
  lat: number // column index for latitude/y/northing
  lon: number // column index for longitude/x/easting
}

/**
 * Column name patterns for coordinate detection
 */
const COORDINATE_PATTERNS = {
  lat: ['latitude', 'lat', 'y', 'northing'],
  lon: ['longitude', 'lon', 'lng', 'x', 'easting'],
}

/**
 * Detect coordinate columns from header row
 */
export function detectCoordinateColumns(headers: string[]): CoordinateColumns | null {
  const lowerHeaders = headers.map((h) => String(h).toLowerCase().trim())

  let latIndex = -1
  let lonIndex = -1

  // Find latitude column
  for (const pattern of COORDINATE_PATTERNS.lat) {
    const idx = lowerHeaders.findIndex((h) => h === pattern)
    if (idx !== -1) {
      latIndex = idx
      break
    }
  }

  // Find longitude column
  for (const pattern of COORDINATE_PATTERNS.lon) {
    const idx = lowerHeaders.findIndex((h) => h === pattern)
    if (idx !== -1) {
      lonIndex = idx
      break
    }
  }

  if (latIndex === -1 || lonIndex === -1) {
    return null
  }

  return { lat: latIndex, lon: lonIndex }
}

/**
 * Parse XLSX buffer to ParseResult
 */
export async function parseXLSX(buffer: ArrayBuffer): Promise<ParseResult> {
  // Read workbook from buffer
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' })

  // Get first sheet
  const sheetName = workbook.SheetNames[0]
  if (!sheetName) {
    throw new Error('XLSX file has no sheets')
  }

  const sheet = workbook.Sheets[sheetName]

  // Convert to array of arrays
  const data = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1 })

  if (data.length === 0) {
    throw new Error('Empty XLSX file')
  }

  // Parse headers from first row
  const headers = (data[0] as (string | number)[]).map((h) => String(h))

  // Detect coordinate columns
  const coordColumns = detectCoordinateColumns(headers)

  if (!coordColumns) {
    throw new Error(
      'Could not detect coordinate columns in XLSX. Expected lat/lon, x/y, or easting/northing columns.'
    )
  }

  // Parse data rows
  const features: GeoJSON.Feature[] = []
  const coordinates: [number, number][] = []

  for (let i = 1; i < data.length; i++) {
    const row = data[i] as (string | number)[]
    if (!row || row.length === 0) continue

    const latValue = parseFloat(String(row[coordColumns.lat]))
    const lonValue = parseFloat(String(row[coordColumns.lon]))

    // Skip rows with invalid coordinates
    if (isNaN(latValue) || isNaN(lonValue)) {
      continue
    }

    // Build properties from other columns
    const properties: Record<string, string | number> = {}
    headers.forEach((header, idx) => {
      if (idx !== coordColumns.lat && idx !== coordColumns.lon) {
        const value = row[idx]
        if (value !== undefined && value !== null && value !== '') {
          // Keep as-is if number, otherwise convert to string
          properties[header] = typeof value === 'number' ? value : String(value)
        }
      }
    })

    // GeoJSON uses [lon, lat] order
    const point: GeoJSON.Point = {
      type: 'Point',
      coordinates: [lonValue, latValue],
    }

    features.push({
      type: 'Feature',
      properties,
      geometry: point,
    })

    coordinates.push([lonValue, latValue])
  }

  const featureCollection: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features,
  }

  // Determine CRS based on coordinate values
  const crs = determineCRS(coordinates)

  // Calculate bounding box
  const bbox = calculateBbox(coordinates)

  return {
    format: 'xlsx',
    crs,
    features: featureCollection,
    bbox,
    metadata: {
      rowCount: features.length,
      columns: headers,
    },
  }
}

/**
 * Determine CRS based on coordinate values
 */
function determineCRS(coordinates: [number, number][]): CRSResult {
  if (coordinates.length === 0) {
    return {
      status: 'UNKNOWN',
      evidence: ['No valid coordinates found in XLSX'],
    }
  }

  // Check if coordinates look like degrees
  const looksLikeDegrees = coordinates.every(([lon, lat]) => {
    return Math.abs(lon) <= 180 && Math.abs(lat) <= 90
  })

  if (looksLikeDegrees) {
    const wgs84 = getCRSDefinition(4326)
    return {
      status: 'FOUND',
      epsg: 4326,
      wkt: wgs84?.wkt,
      proj4: wgs84?.proj4,
      evidence: [
        'Coordinates appear to be in degrees (geographic CRS)',
        'Assuming WGS84 (EPSG:4326) based on coordinate range',
      ],
    }
  }

  // Coordinates look projected - generate candidates using the shared generator
  const analysis = analyzeCoordinates(coordinates)
  const candidates = generateCandidates(analysis)
  const scored = scorePlausibility(candidates, coordinates)

  if (scored.length > 0) {
    return {
      status: 'GUESSED',
      candidates: scored,
      evidence: [
        'Coordinates appear to be projected (meters/feet)',
        'Ranked candidates based on coordinate range analysis',
      ],
    }
  }

  return {
    status: 'UNKNOWN',
    evidence: ['Could not determine CRS from coordinate values'],
  }
}

/**
 * Calculate bounding box from coordinates
 */
function calculateBbox(
  coordinates: [number, number][]
): [number, number, number, number] | undefined {
  if (coordinates.length === 0) {
    return undefined
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity

  for (const [x, y] of coordinates) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  return [minX, minY, maxX, maxY]
}
