/**
 * CSV Parser
 *
 * Parses CSV files with coordinate columns and converts to GeoJSON.
 * Detects lat/lon, x/y, easting/northing column patterns.
 */

import type { ParseResult, CRSResult, CRSCandidate } from '@/types'
import { getCRSDefinition, CRSRegistry, scoreCRSByCentroid } from '@/crs/registry'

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
  const lowerHeaders = headers.map((h) => h.toLowerCase().trim())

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
 * Parse CSV string to ParseResult
 */
export async function parseCSV(csvContent: string): Promise<ParseResult> {
  const lines = csvContent.trim().split(/\r?\n/)

  if (lines.length === 0) {
    throw new Error('Empty CSV file')
  }

  // Parse headers
  const headers = parseCSVLine(lines[0])

  // Detect coordinate columns
  const coordColumns = detectCoordinateColumns(headers)

  if (!coordColumns) {
    throw new Error(
      'Could not detect coordinate columns in CSV. Expected lat/lon, x/y, or easting/northing columns.'
    )
  }

  // Parse data rows
  const features: GeoJSON.Feature[] = []
  const coordinates: [number, number][] = []

  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue

    const values = parseCSVLine(line)

    const latValue = parseFloat(values[coordColumns.lat])
    const lonValue = parseFloat(values[coordColumns.lon])

    // Skip rows with invalid coordinates
    if (isNaN(latValue) || isNaN(lonValue)) {
      continue
    }

    // Build properties from other columns
    const properties: Record<string, string | number> = {}
    headers.forEach((header, idx) => {
      if (idx !== coordColumns.lat && idx !== coordColumns.lon) {
        const value = values[idx]
        if (value !== undefined && value !== '') {
          // Try to parse as number, otherwise keep as string
          const numValue = parseFloat(value)
          properties[header] = isNaN(numValue) ? value : numValue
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
    format: 'csv',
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
 * Parse a single CSV line handling quoted values
 */
function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]

    if (char === '"') {
      inQuotes = !inQuotes
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += char
    }
  }

  result.push(current.trim())
  return result
}

/**
 * Determine CRS based on coordinate values
 */
function determineCRS(coordinates: [number, number][]): CRSResult {
  if (coordinates.length === 0) {
    return {
      status: 'UNKNOWN',
      evidence: ['No valid coordinates found in CSV'],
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

  // Coordinates look projected - generate candidates
  const candidates = generateCandidates(coordinates)

  if (candidates.length > 0) {
    return {
      status: 'GUESSED',
      candidates,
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
 * Generate CRS candidates for projected coordinates
 */
function generateCandidates(coordinates: [number, number][]): CRSCandidate[] {
  const registry = new CRSRegistry()
  const candidates: CRSCandidate[] = []

  // Calculate centroid and bounds
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  let sumX = 0,
    sumY = 0

  for (const [x, y] of coordinates) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
    sumX += x
    sumY += y
  }

  const centroid: [number, number] = [sumX / coordinates.length, sumY / coordinates.length]

  // Score projected CRS
  const projectedCRS = registry.getByType('projected')

  for (const crs of projectedCRS) {
    const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

    // Check if bbox falls within CRS bounds
    const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

    if (withinBounds) {
      let score = 40

      // Centroid-based scoring
      const centroidScore = scoreCRSByCentroid(crs.epsg, centroid)
      score += Math.round(centroidScore * 0.25)

      // Unit bonus
      if (crs.unit === 'metre') {
        score += 10
      }

      // Common CRS bonus
      const commonCRS = [27700, 32632, 32633, 25832, 25833, 2154, 3857]
      if (commonCRS.includes(crs.epsg)) {
        score += 5
      }

      const evidence: string[] = [`Coordinates within ${crs.name} bounds`]
      if (crs.unit === 'metre') {
        evidence.push('Unit: metres')
      }
      if (crs.region) {
        evidence.push(`Region: ${crs.region}`)
      }

      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score: Math.min(score, 100),
        evidence,
      })
    }
  }

  // Sort by score and return top 5
  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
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
