/**
 * GeoJSON Parser
 *
 * Parses GeoJSON and determines CRS:
 * - Per RFC 7946, GeoJSON coordinates are WGS84 by default
 * - If coordinates are in degree range, assume WGS84 (FOUND)
 * - If coordinates are projected, generate candidates (GUESSED)
 * - If legacy crs property exists, use it
 */

import type { ParseResult, CRSResult, CRSCandidate, AxisOrder } from '@/types'
import { getCRSDefinition, CRSRegistry, scoreCRSByCentroid } from '@/crs/registry'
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
  const legacyCRSInfo = extractLegacyCRS(parsed as GeoJSONWithCRS)
  if (legacyCRSInfo) {
    const crsDef = getCRSDefinition(legacyCRSInfo.epsg)
    const evidence = legacyCRSInfo.isCRS84
      ? ['CRS84 detected (lon/lat axis order)']
      : ['CRS specified in GeoJSON crs property']

    return {
      format: 'geojson',
      crs: {
        status: 'FOUND',
        epsg: legacyCRSInfo.epsg,
        wkt: crsDef?.wkt,
        proj4: crsDef?.proj4,
        evidence,
        axisOrder: legacyCRSInfo.axisOrder,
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
 * CRS info extracted from legacy CRS property
 */
interface LegacyCRSInfo {
  epsg: number
  axisOrder: AxisOrder
  isCRS84: boolean
}

/**
 * Extract CRS info from legacy CRS property
 * Handles both EPSG codes and CRS84
 */
function extractLegacyCRS(geojson: GeoJSONWithCRS): LegacyCRSInfo | null {
  if (!geojson.crs) return null

  const name = geojson.crs.properties?.name
  if (!name) return null

  // Check for CRS84 formats
  // urn:ogc:def:crs:OGC:1.3:CRS84 or CRS:84
  if (name.includes('CRS84') || name.includes('CRS:84')) {
    return {
      epsg: 4326, // CRS84 is equivalent to EPSG:4326
      axisOrder: 'lon,lat',
      isCRS84: true,
    }
  }

  // Parse URN format: urn:ogc:def:crs:EPSG::27700
  const urnMatch = name.match(/EPSG::(\d+)/)
  if (urnMatch) {
    const epsg = parseInt(urnMatch[1], 10)
    return {
      epsg,
      // EPSG:4326 has lat,lon axis order per EPSG definition
      axisOrder: epsg === 4326 ? 'lat,lon' : 'lon,lat',
      isCRS84: false,
    }
  }

  // Parse EPSG format: EPSG:27700
  const epsgMatch = name.match(/EPSG:(\d+)/)
  if (epsgMatch) {
    const epsg = parseInt(epsgMatch[1], 10)
    return {
      epsg,
      axisOrder: epsg === 4326 ? 'lat,lon' : 'lon,lat',
      isCRS84: false,
    }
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
 * Detect if coordinates appear to have swapped axis order
 * If X values look like latitudes (between -90 and 90) and Y values look like longitudes,
 * the coordinates might be in lat,lon order instead of lon,lat
 */
function detectAxisSwap(analysis: ReturnType<typeof analyzeCoordinates>): boolean {
  const [minX, minY, maxX, maxY] = analysis.bbox

  // Check if X values are in latitude range (-90 to 90)
  // AND Y values are in longitude range but would be invalid as latitude
  const xLooksLikeLat = minX >= -90 && maxX <= 90
  const yLooksLikeLon = minY >= -180 && maxY <= 180

  // If X is in valid latitude range AND
  // Y is in longitude range but NOT in latitude range (i.e., |Y| > 90),
  // then coordinates are likely swapped
  if (xLooksLikeLat && yLooksLikeLon) {
    // Check if Y values exceed latitude range, suggesting they're actually longitudes
    // This is a strong indicator of axis swap
    if (Math.abs(minY) > 90 || Math.abs(maxY) > 90) {
      return true
    }

    // If both X and Y are within -90 to 90, check if X values are more "latitude-like"
    // Latitudes tend to have larger absolute values in typical European/North American data
    // This is a heuristic: if X > Y for most points, X might be lat
    const avgX = (minX + maxX) / 2
    const avgY = (minY + maxY) / 2

    // If X values are significantly larger than Y values, might be swapped
    // This catches cases like London (lat 51.5, lon -0.12) stored as [51.5, -0.12]
    if (Math.abs(avgX) > 30 && Math.abs(avgY) < 20) {
      return true
    }
  }

  return false
}

/**
 * Determine CRS based on coordinate analysis
 */
function determineCRS(analysis: ReturnType<typeof analyzeCoordinates>): CRSResult {
  // If coordinates look like degrees, assume WGS84 per RFC 7946
  if (analysis.looksLikeDegrees) {
    const wgs84 = getCRSDefinition(4326)
    const axisSwapDetected = detectAxisSwap(analysis)

    const evidence = ['Coordinates in degree range, assuming WGS84 per RFC 7946']
    if (axisSwapDetected) {
      evidence.push('Warning: Coordinates appear to be in lat,lon order instead of lon,lat')
    }

    return {
      status: 'FOUND',
      epsg: 4326,
      wkt: wgs84?.wkt,
      proj4: wgs84?.proj4,
      evidence,
      axisOrderWarning: axisSwapDetected || undefined,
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
    score += 40

    // Centroid-based scoring: how close is the data centroid to the CRS center?
    // This helps distinguish between CRS with overlapping bounds
    const centroidScore = scoreCRSByCentroid(crs.epsg, analysis.centroid)
    score += Math.round(centroidScore * 0.25) // Up to 25 points for centroid proximity

    // Bonus for being well within bounds (not at edges)
    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY

    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 10
    }
  }

  // Check unit compatibility
  if (analysis.looksLikeMeters && crs.unit === 'metre') {
    score += 10
  }
  if (analysis.looksLikeFeet && crs.unit === 'foot') {
    score += 10
  }

  // Common CRS bonus
  const commonCRS = [27700, 32632, 32633, 25832, 25833, 2154, 3857]
  if (commonCRS.includes(crs.epsg)) {
    score += 5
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
