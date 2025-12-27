/**
 * GeoJSON Parser
 *
 * Parses GeoJSON and determines CRS:
 * - Per RFC 7946, GeoJSON coordinates are WGS84 by default
 * - If coordinates are in degree range, assume WGS84 (FOUND)
 * - If coordinates are projected, generate candidates (GUESSED)
 * - If legacy crs property exists, use it
 */

import type { ParseResult, CRSResult, CRSCandidate } from '@/types'
import { getCRSDefinition, CRSRegistry } from '@/crs/registry'
import { analyzeCoordinates, extractCoordinates } from '@/services/detection/coordinateAnalyzer'

interface GeoJSONWithCRS extends GeoJSON.FeatureCollection {
  crs?: {
    type: string
    properties: {
      name: string
    }
  }
  name?: string
}

/**
 * Parse GeoJSON string and detect CRS
 */
export async function parseGeoJSON(content: string): Promise<ParseResult> {
  // Parse JSON
  let parsed: unknown
  try {
    parsed = JSON.parse(content)
  } catch {
    throw new Error('Invalid JSON')
  }

  // Validate GeoJSON structure
  if (!isGeoJSON(parsed)) {
    throw new Error('Invalid GeoJSON: missing type property')
  }

  // Normalize to FeatureCollection
  const featureCollection = normalizeToFeatureCollection(parsed)

  // Extract metadata
  const metadata: Record<string, unknown> = {}
  if ('name' in parsed && typeof parsed.name === 'string') {
    metadata.name = parsed.name
  }

  // Handle empty FeatureCollection
  if (featureCollection.features.length === 0) {
    return {
      format: 'geojson',
      crs: { status: 'UNKNOWN', evidence: ['No features to analyze'] },
      features: featureCollection,
      metadata,
    }
  }

  // Check for legacy CRS property
  const legacyCRS = extractLegacyCRS(parsed as GeoJSONWithCRS)
  if (legacyCRS) {
    const crsDef = getCRSDefinition(legacyCRS)
    return {
      format: 'geojson',
      crs: {
        status: 'FOUND',
        epsg: legacyCRS,
        wkt: crsDef?.wkt,
        proj4: crsDef?.proj4,
        evidence: ['CRS specified in GeoJSON crs property'],
      },
      features: featureCollection,
      bbox: extractBBox(featureCollection),
      metadata,
    }
  }

  // Analyze coordinates to determine CRS
  const coords = extractCoordinates(featureCollection, { sampleSize: 100 })
  const analysis = analyzeCoordinates(coords)
  const bbox = analysis.bbox

  // Determine CRS based on coordinate analysis
  const crs = determineCRS(analysis)

  return {
    format: 'geojson',
    crs,
    features: featureCollection,
    bbox,
    metadata,
  }
}

/**
 * Check if object is valid GeoJSON
 */
function isGeoJSON(obj: unknown): obj is GeoJSON.GeoJsonObject {
  if (typeof obj !== 'object' || obj === null) return false
  if (!('type' in obj)) return false

  const type = (obj as { type: string }).type
  const validTypes = [
    'Point',
    'MultiPoint',
    'LineString',
    'MultiLineString',
    'Polygon',
    'MultiPolygon',
    'GeometryCollection',
    'Feature',
    'FeatureCollection',
  ]

  return validTypes.includes(type)
}

/**
 * Normalize any GeoJSON to FeatureCollection
 */
function normalizeToFeatureCollection(geojson: GeoJSON.GeoJsonObject): GeoJSON.FeatureCollection {
  if (geojson.type === 'FeatureCollection') {
    return geojson as GeoJSON.FeatureCollection
  }

  if (geojson.type === 'Feature') {
    return {
      type: 'FeatureCollection',
      features: [geojson as GeoJSON.Feature],
    }
  }

  // It's a raw geometry
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: geojson as GeoJSON.Geometry,
      },
    ],
  }
}

/**
 * Extract EPSG code from legacy CRS property
 */
function extractLegacyCRS(geojson: GeoJSONWithCRS): number | null {
  if (!geojson.crs) return null

  const name = geojson.crs.properties?.name
  if (!name) return null

  // Parse URN format: urn:ogc:def:crs:EPSG::27700
  const urnMatch = name.match(/EPSG::(\d+)/)
  if (urnMatch) {
    return parseInt(urnMatch[1], 10)
  }

  // Parse EPSG format: EPSG:27700
  const epsgMatch = name.match(/EPSG:(\d+)/)
  if (epsgMatch) {
    return parseInt(epsgMatch[1], 10)
  }

  return null
}

/**
 * Extract bounding box from FeatureCollection
 */
function extractBBox(
  geojson: GeoJSON.FeatureCollection
): [number, number, number, number] | undefined {
  const coords = extractCoordinates(geojson)
  if (coords.length === 0) return undefined

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const [x, y] of coords) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }

  return [minX, minY, maxX, maxY]
}

/**
 * Determine CRS based on coordinate analysis
 */
function determineCRS(analysis: ReturnType<typeof analyzeCoordinates>): CRSResult {
  // If coordinates look like degrees, assume WGS84 per RFC 7946
  if (analysis.looksLikeDegrees) {
    const wgs84 = getCRSDefinition(4326)
    return {
      status: 'FOUND',
      epsg: 4326,
      wkt: wgs84?.wkt,
      proj4: wgs84?.proj4,
      evidence: ['Coordinates in degree range, assuming WGS84 per RFC 7946'],
    }
  }

  // If coordinates look projected, generate candidates
  if (analysis.looksLikeMeters || analysis.looksLikeFeet) {
    const candidates = generateCandidates(analysis)
    return {
      status: 'GUESSED',
      candidates,
      evidence: [
        'Coordinates appear to be projected (not in degree range)',
        `Bounding box: [${analysis.bbox.join(', ')}]`,
      ],
    }
  }

  // Unknown
  return {
    status: 'UNKNOWN',
    evidence: ['Could not determine coordinate type'],
  }
}

/**
 * Generate CRS candidates based on coordinate analysis
 */
function generateCandidates(analysis: ReturnType<typeof analyzeCoordinates>): CRSCandidate[] {
  const registry = new CRSRegistry()
  const candidates: CRSCandidate[] = []

  // Get all projected CRS and score them
  const projectedCRS = registry.getByType('projected')

  for (const crs of projectedCRS) {
    const score = scoreCRS(crs, analysis)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateEvidence(crs, analysis),
      })
    }
  }

  // Sort by score descending and take top 5
  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a CRS based on how well it matches the coordinate analysis
 */
function scoreCRS(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): number {
  if (!crs) return 0

  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  // Check if coordinates fall within CRS bounds
  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    score += 50

    // Bonus for being well within bounds (not at edges)
    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY

    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 20
    }
  }

  // Check unit compatibility
  if (analysis.looksLikeMeters && crs.unit === 'metre') {
    score += 15
  }
  if (analysis.looksLikeFeet && crs.unit === 'foot') {
    score += 15
  }

  // Common CRS bonus
  const commonCRS = [27700, 32632, 32633, 25832, 25833, 2154, 3857]
  if (commonCRS.includes(crs.epsg)) {
    score += 10
  }

  return Math.min(score, 100)
}

/**
 * Generate human-readable evidence for a CRS candidate
 */
function generateEvidence(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): string[] {
  if (!crs) return []

  const evidence: string[] = []

  // Check bounds
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  // Unit info
  if (crs.unit === 'metre') {
    evidence.push('Unit: metres')
  } else if (crs.unit === 'foot') {
    evidence.push('Unit: US survey feet')
  }

  // Region info
  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  return evidence
}
