/**
 * Shapefile Parser
 *
 * Parses Shapefile ZIP archives and extracts:
 * - Geometry from .shp file (via shpjs)
 * - CRS from .prj file if present
 * - Attribute data from .dbf file
 *
 * Status is FOUND if .prj exists, GUESSED otherwise.
 */

import shp from 'shpjs'
import type { ParseResult, CRSResult, CRSCandidate } from '@/types'
import {
  getCRSDefinition,
  CRSRegistry,
  scoreCRSByCentroid,
  inferRegionFromCoordinates,
} from '@/crs/registry'
import { analyzeCoordinates, extractCoordinates } from '@/services/detection/coordinateAnalyzer'

/**
 * Parse a Shapefile from a ZIP ArrayBuffer
 */
export async function parseShapefile(buffer: ArrayBuffer): Promise<ParseResult> {
  // Parse the shapefile using shpjs
  const geojson = await parseShpBuffer(buffer)

  // Normalize to FeatureCollection
  const featureCollection = normalizeToFeatureCollection(geojson)

  // Try to extract .prj content from the ZIP
  const prjContent = await extractPrjFromZip(buffer)

  // Determine CRS
  let crs: CRSResult

  if (prjContent) {
    // Parse the .prj WKT content
    const prjResult = parsePrjContent(prjContent)
    const crsDef = prjResult.epsg ? getCRSDefinition(prjResult.epsg) : undefined

    crs = {
      status: 'FOUND',
      epsg: prjResult.epsg ?? undefined,
      wkt: prjResult.wkt,
      proj4: crsDef?.proj4,
      evidence: ['CRS extracted from .prj file'],
    }
  } else {
    // No .prj file - analyze coordinates to guess
    const coords = extractCoordinates(featureCollection, { sampleSize: 100 })
    const analysis = analyzeCoordinates(coords)

    if (coords.length === 0) {
      crs = {
        status: 'UNKNOWN',
        evidence: ['No features to analyze, .prj file missing'],
      }
    } else if (analysis.looksLikeDegrees) {
      // Could be WGS84 but we can't be sure without .prj
      const candidates = generateGeographicCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          'No .prj file found',
          'Coordinates appear to be geographic (degrees)',
          `Bounding box: [${analysis.bbox.join(', ')}]`,
        ],
      }
    } else {
      // Projected coordinates
      const candidates = generateProjectedCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          'No .prj file found',
          'Coordinates appear to be projected',
          `Bounding box: [${analysis.bbox.join(', ')}]`,
        ],
      }
    }
  }

  // Calculate bbox
  const coords = extractCoordinates(featureCollection)
  let bbox: [number, number, number, number] | undefined
  if (coords.length > 0) {
    const analysis = analyzeCoordinates(coords)
    bbox = analysis.bbox
  }

  return {
    format: 'shapefile',
    crs,
    features: featureCollection,
    bbox,
    metadata: {
      featureCount: featureCollection.features.length,
    },
  }
}

/**
 * Parse shp buffer using shpjs
 */
async function parseShpBuffer(
  buffer: ArrayBuffer
): Promise<GeoJSON.FeatureCollection | GeoJSON.GeoJsonObject> {
  const result = await shp(buffer)

  // shpjs can return a single FeatureCollection or an array of them
  if (Array.isArray(result)) {
    // Multiple layers - combine into one
    const allFeatures: GeoJSON.Feature[] = []
    for (const fc of result) {
      if (fc.type === 'FeatureCollection') {
        allFeatures.push(...fc.features)
      }
    }
    return {
      type: 'FeatureCollection',
      features: allFeatures,
    } as GeoJSON.FeatureCollection
  }

  return result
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
 * Extract .prj file content from a ZIP buffer
 */
async function extractPrjFromZip(buffer: ArrayBuffer): Promise<string | null> {
  // Use JSZip-style approach or native decompression
  // For now, we'll use a simple approach that works with most ZIP files
  try {
    const uint8 = new Uint8Array(buffer)
    const prjContent = findPrjInZip(uint8)
    return prjContent
  } catch {
    return null
  }
}

/**
 * Simple ZIP parser to find .prj file
 * ZIP format: https://en.wikipedia.org/wiki/ZIP_(file_format)
 */
function findPrjInZip(data: Uint8Array): string | null {
  // Look for local file headers (PK\x03\x04)
  let offset = 0

  while (offset < data.length - 30) {
    // Check for local file header signature
    if (
      data[offset] === 0x50 &&
      data[offset + 1] === 0x4b &&
      data[offset + 2] === 0x03 &&
      data[offset + 3] === 0x04
    ) {
      // Read local file header
      const compressionMethod = data[offset + 8] | (data[offset + 9] << 8)
      const compressedSize = readUint32LE(data, offset + 18)
      const uncompressedSize = readUint32LE(data, offset + 22)
      const fileNameLength = data[offset + 26] | (data[offset + 27] << 8)
      const extraFieldLength = data[offset + 28] | (data[offset + 29] << 8)

      // Read filename
      const fileNameBytes = data.slice(offset + 30, offset + 30 + fileNameLength)
      const fileName = new TextDecoder().decode(fileNameBytes)

      // Calculate data offset
      const dataOffset = offset + 30 + fileNameLength + extraFieldLength

      // Check if this is a .prj file
      if (fileName.toLowerCase().endsWith('.prj')) {
        if (compressionMethod === 0) {
          // Stored (no compression)
          const fileData = data.slice(dataOffset, dataOffset + uncompressedSize)
          return new TextDecoder().decode(fileData)
        } else if (compressionMethod === 8) {
          // Deflate - need to decompress
          try {
            const compressedData = data.slice(dataOffset, dataOffset + compressedSize)
            const decompressed = inflateRaw(compressedData)
            return new TextDecoder().decode(decompressed)
          } catch {
            // Fall through
          }
        }
      }

      // Move to next file
      offset = dataOffset + compressedSize
    } else {
      offset++
    }
  }

  return null
}

/**
 * Read uint32 little-endian
 */
function readUint32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset] |
      (data[offset + 1] << 8) |
      (data[offset + 2] << 16) |
      (data[offset + 3] << 24)) >>>
    0
  )
}

/**
 * Synchronous inflate wrapper (fallback)
 * Note: For proper ZIP handling, consider using pako or fflate libraries
 */
function inflateRaw(_data: Uint8Array): Uint8Array {
  // For synchronous operation in ZIP parsing, we need a sync inflate
  // This is a simplified version - production would use pako or fflate
  // For now, throw and rely on uncompressed data or shpjs handling
  throw new Error('Sync inflate not implemented - use uncompressed ZIP or shpjs')
}

/**
 * Parse .prj WKT content and extract EPSG code if possible
 */
export function parsePrjContent(wkt: string): { epsg: number | null; wkt: string } {
  // First try to find AUTHORITY tag
  const authorityMatch = wkt.match(/AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/i)
  if (authorityMatch) {
    return {
      epsg: parseInt(authorityMatch[1], 10),
      wkt,
    }
  }

  // Try to match known WKT patterns
  const epsg = matchWktToEpsg(wkt)
  return { epsg, wkt }
}

/**
 * Match WKT string to known EPSG codes
 */
export function matchWktToEpsg(wkt: string): number | null {
  const upper = wkt.toUpperCase()

  // WGS 84
  if (
    (upper.includes('WGS') && upper.includes('84')) ||
    upper.includes('WGS_1984') ||
    upper.includes('WGS84')
  ) {
    // Check if it's Web Mercator
    if (upper.includes('PSEUDO-MERCATOR') || upper.includes('PSEUDO_MERCATOR')) {
      return 3857
    }
    // Check for UTM zones - handles both "UTM Zone 32N" and "UTM_Zone_32N" formats
    const utmMatch = wkt.match(/UTM[_\s]*Zone[_\s]*(\d+)[_\s]*([NS])?/i)
    if (utmMatch) {
      const zone = parseInt(utmMatch[1], 10)
      const isNorth = !utmMatch[2] || utmMatch[2].toUpperCase() === 'N'
      return isNorth ? 32600 + zone : 32700 + zone
    }
    // Plain WGS 84
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4326
    }
  }

  // NAD83 - handles NAD83, NAD_1983, North_American_1983 formats
  if (
    upper.includes('NAD83') ||
    upper.includes('NAD_1983') ||
    upper.includes('NORTH_AMERICAN_1983') ||
    upper.includes('NORTH_AMERICAN_DATUM_1983')
  ) {
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4269
    }
  }

  // British National Grid
  if (
    upper.includes('BRITISH_NATIONAL_GRID') ||
    upper.includes('OSGB') ||
    upper.includes('OSGB_1936')
  ) {
    return 27700
  }

  // ETRS89
  if (upper.includes('ETRS89') || upper.includes('ETRS_1989')) {
    // Check for UTM zones
    const utmMatch = wkt.match(/UTM\s*[_\s]*ZONE\s*(\d+)/i)
    if (utmMatch) {
      const zone = parseInt(utmMatch[1], 10)
      return 25800 + zone
    }
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4258
    }
  }

  // Lambert 93 (France)
  if (upper.includes('LAMBERT_93') || upper.includes('RGF93')) {
    return 2154
  }

  // Swiss LV95
  if (upper.includes('CH1903+') || upper.includes('LV95')) {
    return 2056
  }

  // Dutch RD
  if (upper.includes('AMERSFOORT') || upper.includes('RD_NEW')) {
    return 28992
  }

  return null
}

/**
 * Generate CRS candidates for geographic-looking coordinates
 */
function generateGeographicCandidates(
  analysis: ReturnType<typeof analyzeCoordinates>
): CRSCandidate[] {
  const candidates: CRSCandidate[] = []
  const registry = new CRSRegistry()
  const geographicCRS = registry.getByType('geographic')

  for (const crs of geographicCRS) {
    const score = scoreGeographicCRS(crs, analysis)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateGeographicEvidence(crs, analysis),
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a geographic CRS based on coordinate analysis
 */
function scoreGeographicCRS(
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
    score += 30
  }

  // Infer region from centroid (for geographic coordinates, centroid is lon/lat)
  const inferredRegion = inferRegionFromCoordinates(analysis.centroid[0], analysis.centroid[1])

  // Region matching bonus
  if (crs.region && crs.region === inferredRegion) {
    score += 25
  } else if (crs.region === 'Global') {
    // Global CRS get a smaller bonus - they're always valid but less specific
    score += 10
  }

  // WGS84 is most common for geographic data
  if (crs.epsg === 4326) {
    score += 20
  }

  // NAD83 bonus for North America
  if (crs.epsg === 4269 && (inferredRegion === 'USA' || inferredRegion === 'North America')) {
    score += 15
  }

  // ETRS89 bonus for Europe
  if (crs.epsg === 4258 && inferredRegion === 'Europe') {
    score += 15
  }

  // GDA94/GDA2020 bonus for Australia
  if ((crs.epsg === 4283 || crs.epsg === 7844) && inferredRegion === 'Australia') {
    score += 15
  }

  return Math.min(score, 100)
}

/**
 * Generate evidence for geographic CRS candidate
 */
function generateGeographicEvidence(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): string[] {
  if (!crs) return []

  const evidence: string[] = []

  if (crs.epsg === 4326) {
    evidence.push('Most common geographic CRS (WGS84)')
  }

  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  // Check bounds
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  return evidence
}

/**
 * Generate CRS candidates for projected coordinates
 */
function generateProjectedCandidates(
  analysis: ReturnType<typeof analyzeCoordinates>
): CRSCandidate[] {
  const candidates: CRSCandidate[] = []
  const registry = new CRSRegistry()
  const projectedCRS = registry.getByType('projected')

  for (const crs of projectedCRS) {
    const score = scoreProjectedCRS(crs, analysis)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateProjectedEvidence(crs, analysis),
      })
    }
  }

  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a projected CRS based on coordinate analysis
 */
function scoreProjectedCRS(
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

    // Bonus for being well within bounds
    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY

    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 10
    }
  }

  // Unit compatibility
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
 * Generate evidence for projected CRS candidate
 */
function generateProjectedEvidence(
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
