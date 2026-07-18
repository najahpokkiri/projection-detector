/**
 * GeoTIFF Parser
 *
 * Extracts CRS and metadata from GeoTIFF files using geotiff.js
 * Reads GeoKeys to determine the coordinate reference system.
 *
 * GeoKey Tags:
 * - GTModelTypeGeoKey (1024): 1=Projected, 2=Geographic, 3=Geocentric
 * - ProjectedCSTypeGeoKey (3072): EPSG code for projected CRS
 * - GeographicTypeGeoKey (2048): EPSG code for geographic CRS
 */

import * as GeoTIFF from 'geotiff'
import type { ParseResult, CRSResult, CRSCandidate } from '@/types'
import { getCRSDefinition, CRSRegistry, scoreCRSByCentroid } from '@/crs/registry'

/**
 * GeoKey tag definitions
 */
interface GeoKeys {
  GTModelTypeGeoKey?: number
  GTRasterTypeGeoKey?: number
  GeographicTypeGeoKey?: number
  ProjectedCSTypeGeoKey?: number
  ProjLinearUnitsGeoKey?: number
  GeogAngularUnitsGeoKey?: number
  GTCitationGeoKey?: string
  GeogCitationGeoKey?: string
  PCSCitationGeoKey?: string
}

type GeoTiffFileDirectory = Record<string, unknown>

interface GeoTiffInspectionImage {
  getGDALNoData?: () => number | null
  getOrigin?: () => Array<number>
  isTiled?: boolean
}

/**
 * Inspection is deliberately header-only, but headers still control allocation
 * and arithmetic in TIFF readers. Keep the envelope explicit and fail before
 * asking for a bounding box, resolution, or any pixel data.
 */
export const GEO_TIFF_INSPECTION_LIMITS = {
  maxInputBytes: 256 * 1024 * 1024,
  maxWidth: 32_768,
  maxHeight: 32_768,
  maxPixels: 268_435_456,
  maxBands: 16,
  maxDeclaredSampleBytes: 512 * 1024 * 1024,
} as const

/**
 * Extracted GeoKey information
 */
export interface GeoKeyInfo {
  modelType: 'projected' | 'geographic' | 'geocentric' | 'unknown'
  epsg?: number
  unit?: 'metre' | 'foot' | 'degree' | 'unknown'
  citation?: string
}

/**
 * Parse a GeoTIFF from an ArrayBuffer
 */
export async function parseGeoTiff(buffer: ArrayBuffer): Promise<ParseResult> {
  let tiff, image

  if (buffer.byteLength > GEO_TIFF_INSPECTION_LIMITS.maxInputBytes) {
    throw new Error(
      `GeoTIFF inspection denied: input exceeds the ${GEO_TIFF_INSPECTION_LIMITS.maxInputBytes}-byte limit.`
    )
  }

  // Parse the GeoTIFF with user-friendly error handling
  try {
    tiff = await GeoTIFF.fromArrayBuffer(buffer)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    // Handle common GeoTIFF parsing errors with user-friendly messages
    if (message.includes('Offset is outside')) {
      throw new Error('Invalid or corrupted GeoTIFF file. The file may be incomplete or damaged.')
    }
    if (message.includes('Not a TIFF')) {
      throw new Error(
        'This file is not a valid TIFF/GeoTIFF. Please ensure you are uploading a GeoTIFF file.'
      )
    }
    throw new Error(`Failed to read GeoTIFF: ${message}`)
  }

  try {
    image = await tiff.getImage()
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (message.includes('Offset is outside')) {
      throw new Error(
        'Invalid GeoTIFF structure. The file may be corrupted or use an unsupported format.'
      )
    }
    throw new Error(`Failed to read GeoTIFF image data: ${message}`)
  }

  const fileDirectory = image.getFileDirectory() as GeoTiffFileDirectory
  const width = image.getWidth()
  const height = image.getHeight()
  assertSafeRasterEnvelope(width, height, fileDirectory)

  // Extract GeoKeys
  const geoKeys = image.getGeoKeys() as GeoKeys

  // Get bounding box and resolution
  const bbox = image.getBoundingBox() as [number, number, number, number]
  const resolution = image.getResolution() as [number, number]

  // Extract CRS information from GeoKeys
  const geoKeyInfo = extractGeoKeyInfo(geoKeys)

  // Determine CRS result
  let crs: CRSResult

  // Check if EPSG was extracted from user-defined citation
  const isUserDefined =
    geoKeys.ProjectedCSTypeGeoKey === 32767 || geoKeys.GeographicTypeGeoKey === 32767

  if (geoKeyInfo.epsg) {
    const crsDef = getCRSDefinition(geoKeyInfo.epsg)
    const evidenceList = isUserDefined
      ? [
          `CRS extracted from user-defined GeoTIFF citation`,
          `Model type: ${geoKeyInfo.modelType}`,
          geoKeyInfo.citation ? `Citation: ${geoKeyInfo.citation}` : '',
        ]
      : [
          `CRS extracted from GeoTIFF GeoKeys`,
          `Model type: ${geoKeyInfo.modelType}`,
          geoKeyInfo.citation ? `Citation: ${geoKeyInfo.citation}` : '',
        ]
    crs = {
      status: 'FOUND',
      epsg: geoKeyInfo.epsg,
      wkt: crsDef?.wkt,
      proj4: crsDef?.proj4,
      evidence: evidenceList.filter(Boolean),
    }
  } else if (geoKeyInfo.modelType !== 'unknown') {
    // Has GeoKeys but couldn't determine EPSG
    crs = {
      status: 'UNKNOWN',
      evidence: [
        isUserDefined
          ? `GeoTIFF has user-defined ${geoKeyInfo.modelType} CRS that could not be matched`
          : `GeoTIFF has ${geoKeyInfo.modelType} model type but EPSG could not be determined`,
        geoKeyInfo.citation ? `Citation: ${geoKeyInfo.citation}` : 'No citation available',
      ].filter(Boolean),
    }
  } else {
    // No GeoKeys at all - try to infer from bbox
    crs = inferCRSFromBbox(bbox)
  }

  // Extract image metadata
  const metadata: Record<string, unknown> = {
    width,
    height,
    dimensions: [width, height],
    resolution,
    bitsPerSample: fileDirectory.BitsPerSample,
    samplesPerPixel: fileDirectory.SamplesPerPixel,
  }

  Object.assign(
    metadata,
    extractRasterInspectionFacts(
      fileDirectory as GeoTiffFileDirectory,
      image as unknown as GeoTiffInspectionImage,
      bbox,
      resolution
    )
  )

  if (geoKeyInfo.unit) {
    metadata.unit = geoKeyInfo.unit
  }

  return {
    format: 'geotiff',
    crs,
    bbox,
    metadata,
  }
}

function assertSafeRasterEnvelope(
  width: number,
  height: number,
  fileDirectory: GeoTiffFileDirectory
): void {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new Error('GeoTIFF inspection denied: invalid raster dimensions.')
  }
  if (width > GEO_TIFF_INSPECTION_LIMITS.maxWidth || height > GEO_TIFF_INSPECTION_LIMITS.maxHeight) {
    throw new Error('GeoTIFF inspection denied: raster dimensions exceed the inspection limit.')
  }

  const pixels = width * height
  if (!Number.isSafeInteger(pixels) || pixels > GEO_TIFF_INSPECTION_LIMITS.maxPixels) {
    throw new Error('GeoTIFF inspection denied: raster pixel count exceeds the inspection limit.')
  }

  const rawBits = fileDirectory.BitsPerSample
  const bits = numberArray(rawBits)
  const rawBitsLength =
    Array.isArray(rawBits)
      ? rawBits.length
      : ArrayBuffer.isView(rawBits) && !(rawBits instanceof DataView)
        ? (rawBits as unknown as ArrayLike<unknown>).length
        : rawBits === undefined || rawBits === null
          ? 0
          : null
  if (rawBitsLength === null || bits.length !== rawBitsLength) {
    throw new Error('GeoTIFF inspection denied: invalid sample precision metadata.')
  }

  const samplesPerPixel = finiteNumber(fileDirectory.SamplesPerPixel) ?? bits.length
  if (!Number.isSafeInteger(samplesPerPixel) || samplesPerPixel < 1 || samplesPerPixel > GEO_TIFF_INSPECTION_LIMITS.maxBands) {
    throw new Error('GeoTIFF inspection denied: band count exceeds the inspection limit.')
  }
  if (
    bits.some((value) => !Number.isSafeInteger(value) || value < 1 || value > 64) ||
    (bits.length !== 0 && bits.length !== 1 && bits.length !== samplesPerPixel)
  ) {
    throw new Error('GeoTIFF inspection denied: invalid sample precision metadata.')
  }
  const bitsPerPixel =
    bits.length === 0
      ? samplesPerPixel * 8
      : bits.length === 1
        ? bits[0] * samplesPerPixel
        : bits.reduce((total, value) => total + value, 0)
  const declaredSampleBytes = (pixels * bitsPerPixel) / 8
  if (!Number.isSafeInteger(declaredSampleBytes) || declaredSampleBytes > GEO_TIFF_INSPECTION_LIMITS.maxDeclaredSampleBytes) {
    throw new Error('GeoTIFF inspection denied: declared raster resources exceed the inspection limit.')
  }
}

/**
 * Extract inspection-only raster facts without reading pixels. TIFF tags are
 * optional, so every fact that cannot be established from the image remains
 * null rather than being inferred from a fixture or a default.
 */
function extractRasterInspectionFacts(
  fileDirectory: GeoTiffFileDirectory,
  image: GeoTiffInspectionImage,
  bbox: [number, number, number, number],
  resolution: [number, number]
): Record<string, unknown> {
  const width = finiteNumber(fileDirectory.ImageWidth)
  const height = finiteNumber(fileDirectory.ImageLength)
  const samplesPerPixel = finiteNumber(fileDirectory.SamplesPerPixel)
  const bitsPerSample = numberArray(fileDirectory.BitsPerSample)
  const sampleFormats = numberArray(fileDirectory.SampleFormat)
  const sampleCount = samplesPerPixel ?? bitsPerSample.length
  const photometric = finiteNumber(fileDirectory.PhotometricInterpretation)
  const hasPalette = photometric === 3 || numberArray(fileDirectory.ColorMap).length > 0
  const nodata = readNoData(fileDirectory, image)
  const bands =
    bitsPerSample.length > 0
      ? bitsPerSample.map((bits, index) => ({
          index: index + 1,
          dataType: sampleDataType(bits, sampleFormats[index]),
          nodata,
          colorInterpretation: colorInterpretation(photometric, hasPalette, index, sampleCount),
        }))
      : undefined

  return {
    bands,
    nodata,
    palette:
      hasPalette || photometric === 0 || photometric === 1 || photometric === 2 || photometric === 4
        ? hasPalette
        : null,
    geotransform: getGeoTransform(fileDirectory, image, resolution),
    extent: validBbox(bbox) ? bbox : null,
    tiled: getTiled(fileDirectory, image),
    overviewCount: getOverviewCount(fileDirectory),
    compression: compressionName(fileDirectory.Compression),
    mask: getMaskIndicator(fileDirectory, photometric),
    ...(width !== null && height !== null ? { dimensions: [width, height] } : {}),
  }
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function numberArray(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
  }
  if (ArrayBuffer.isView(value)) {
    if (value instanceof DataView) return []
    const view = value as unknown as ArrayLike<unknown>
    return Array.from(view).filter(
      (item): item is number => typeof item === 'number' && Number.isFinite(item)
    )
  }
  return []
}

function sampleDataType(bits: number, sampleFormat?: number): string {
  const format = sampleFormat ?? 1
  if (format === 1) {
    if (bits <= 8) return 'Byte'
    if (bits <= 16) return 'UInt16'
    if (bits <= 32) return 'UInt32'
    if (bits === 64) return 'UInt64'
  }
  if (format === 2) {
    if (bits <= 8) return 'Int8'
    if (bits <= 16) return 'Int16'
    if (bits <= 32) return 'Int32'
    if (bits === 64) return 'Int64'
  }
  if (format === 3) {
    if (bits === 16) return 'Float16'
    if (bits === 32) return 'Float32'
    if (bits === 64) return 'Float64'
  }
  return 'Unknown'
}

function readNoData(
  fileDirectory: GeoTiffFileDirectory,
  image: GeoTiffInspectionImage
): number | null {
  if (typeof image.getGDALNoData === 'function') {
    const value = finiteNumber(image.getGDALNoData())
    if (value !== null) return value
  }

  const raw = fileDirectory.GDAL_NODATA
  if (typeof raw === 'number') return finiteNumber(raw)
  if (typeof raw === 'string') {
    const value = Number(raw.trim())
    return Number.isFinite(value) ? value : null
  }
  return null
}

function colorInterpretation(
  photometric: number | null,
  hasPalette: boolean,
  index: number,
  sampleCount: number | null
): string | null {
  if (hasPalette) return 'Palette'
  if (photometric === 0 || photometric === 1) return 'Gray'
  if (photometric === 2) {
    if (index === 0) return 'Red'
    if (index === 1) return 'Green'
    if (index === 2) return 'Blue'
    if (index === 3 && (sampleCount ?? 0) >= 4) return 'Alpha'
  }
  if (photometric === 4) return 'Mask'
  return null
}

function validBbox(bbox: [number, number, number, number]): boolean {
  return bbox.length === 4 && bbox.every((value) => Number.isFinite(value))
}

function getGeoTransform(
  fileDirectory: GeoTiffFileDirectory,
  image: GeoTiffInspectionImage,
  resolution: [number, number]
): number[] | null {
  const transformation = numberArray(fileDirectory.ModelTransformation)
  if (transformation.length >= 16) {
    const [m0, m1, , m3, m4, m5, , m7] = transformation
    if ([m0, m1, m3, m4, m5, m7].every((value) => Number.isFinite(value))) {
      return [m3, m0, m1, m7, m4, m5]
    }
  }

  const tiepoint = numberArray(fileDirectory.ModelTiepoint)
  const scale = numberArray(fileDirectory.ModelPixelScale)
  if (tiepoint.length >= 6 && scale.length >= 2) {
    const [pixelI, pixelJ, , modelX, modelY] = tiepoint
    const [scaleX, scaleY] = scale
    if ([pixelI, pixelJ, modelX, modelY, scaleX, scaleY].every((value) => Number.isFinite(value))) {
      return [modelX - pixelI * scaleX, scaleX, 0, modelY - pixelJ * scaleY, 0, -Math.abs(scaleY)]
    }
  }

  if (typeof image.getOrigin === 'function') {
    try {
      const origin = image.getOrigin()
      if (
        origin.length >= 2 &&
        Number.isFinite(origin[0]) &&
        Number.isFinite(origin[1]) &&
        Number.isFinite(resolution[0]) &&
        Number.isFinite(resolution[1])
      ) {
        return [origin[0], resolution[0], 0, origin[1], 0, resolution[1]]
      }
    } catch {
      // Missing affine tags are represented as null inspection facts.
    }
  }
  return null
}

function getTiled(
  fileDirectory: GeoTiffFileDirectory,
  image: GeoTiffInspectionImage
): boolean | null {
  if (typeof image.isTiled === 'boolean') return image.isTiled
  if (
    finiteNumber(fileDirectory.TileWidth) !== null &&
    finiteNumber(fileDirectory.TileLength) !== null
  ) {
    return true
  }
  if (fileDirectory.StripOffsets !== undefined || fileDirectory.RowsPerStrip !== undefined) {
    return false
  }
  return null
}

function getOverviewCount(fileDirectory: GeoTiffFileDirectory): number | null {
  const subIfds = numberArray(fileDirectory.SubIFDs)
  return subIfds.length > 0 ? subIfds.length : null
}

function compressionName(value: unknown): string | null {
  const compression = finiteNumber(value)
  if (compression === null) return null
  const names: Record<number, string> = {
    1: 'NONE',
    5: 'LZW',
    6: 'OJPEG',
    7: 'JPEG',
    8: 'DEFLATE',
    32773: 'PACKBITS',
    34887: 'LERC',
    50001: 'WEBP',
  }
  return names[compression] ?? 'UNKNOWN'
}

function getMaskIndicator(
  fileDirectory: GeoTiffFileDirectory,
  photometric: number | null
): string | null {
  const newSubfileType = finiteNumber(fileDirectory.NewSubfileType)
  if (photometric === 4 || (newSubfileType !== null && (newSubfileType & 4) !== 0)) {
    return 'per_dataset'
  }
  const extraSamples = numberArray(fileDirectory.ExtraSamples)
  return extraSamples.some((sample) => sample === 1 || sample === 2) ? 'alpha' : null
}

/**
 * Extract CRS information from GeoKeys
 */
export function extractGeoKeyInfo(geoKeys: GeoKeys): GeoKeyInfo {
  const info: GeoKeyInfo = {
    modelType: 'unknown',
  }

  // Determine model type
  switch (geoKeys.GTModelTypeGeoKey) {
    case 1:
      info.modelType = 'projected'
      break
    case 2:
      info.modelType = 'geographic'
      break
    case 3:
      info.modelType = 'geocentric'
      break
  }

  // Extract citation first (used for user-defined CRS parsing)
  info.citation =
    geoKeys.GTCitationGeoKey || geoKeys.PCSCitationGeoKey || geoKeys.GeogCitationGeoKey

  // Extract EPSG code based on model type
  if (info.modelType === 'projected') {
    const projCode = geoKeys.ProjectedCSTypeGeoKey
    // 32767 means user-defined
    if (projCode && projCode !== 32767) {
      info.epsg = projCode
    } else if (projCode === 32767 && info.citation) {
      // Try to extract EPSG from citation
      info.epsg = extractEpsgFromCitation(info.citation) ?? undefined
    }

    // Determine unit
    info.unit = getLinearUnit(geoKeys.ProjLinearUnitsGeoKey)
  } else if (info.modelType === 'geographic') {
    const geogCode = geoKeys.GeographicTypeGeoKey
    // 32767 means user-defined
    if (geogCode && geogCode !== 32767) {
      info.epsg = geogCode
    } else if (geogCode === 32767 && info.citation) {
      // Try to extract EPSG from citation
      info.epsg = extractEpsgFromCitation(info.citation) ?? undefined
    }

    // Determine unit
    info.unit = getAngularUnit(geoKeys.GeogAngularUnitsGeoKey)
  }

  return info
}

/**
 * Extract EPSG code from citation string (WKT or name)
 */
export function extractEpsgFromCitation(citation: string): number | null {
  // First try to find AUTHORITY tag in WKT
  const authorityMatch = citation.match(/AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/i)
  if (authorityMatch) {
    return parseInt(authorityMatch[1], 10)
  }

  // Try to match known projection patterns
  return matchCitationToEpsg(citation)
}

/**
 * Match citation string to known EPSG codes based on name patterns
 */
function matchCitationToEpsg(citation: string): number | null {
  const upper = citation.toUpperCase()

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
    // Check for UTM zones
    const utmMatch = citation.match(/UTM[_\s]*Zone[_\s]*(\d+)[_\s]*([NS])?/i)
    if (utmMatch) {
      const zone = parseInt(utmMatch[1], 10)
      const isNorth = !utmMatch[2] || utmMatch[2].toUpperCase() === 'N'
      return isNorth ? 32600 + zone : 32700 + zone
    }
    // Plain WGS 84 geographic
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4326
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

  // NAD83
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

  // ETRS89
  if (upper.includes('ETRS89') || upper.includes('ETRS_1989')) {
    const utmMatch = citation.match(/UTM[_\s]*Zone[_\s]*(\d+)/i)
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
 * Convert linear unit code to string
 */
function getLinearUnit(code?: number): 'metre' | 'foot' | 'unknown' {
  switch (code) {
    case 9001: // Linear_Meter
      return 'metre'
    case 9002: // Linear_Foot
    case 9003: // Linear_Foot_US_Survey
      return 'foot'
    default:
      // Default to metres for projected CRS
      return 'metre'
  }
}

/**
 * Convert angular unit code to string
 */
function getAngularUnit(code?: number): 'degree' | 'unknown' {
  switch (code) {
    case 9101: // Angular_Radian
    case 9102: // Angular_Degree
    case 9105: // Angular_Grad
    case 9106: // Angular_Gon
    case 9107: // Angular_DMS
    case 9108: // Angular_DMS_Hemisphere
      return 'degree' // Simplify all angular units to degree
    default:
      return 'degree'
  }
}

/**
 * Infer CRS from bounding box coordinates when no GeoKeys are present
 */
function inferCRSFromBbox(bbox: [number, number, number, number]): CRSResult {
  const [minX, minY, maxX, maxY] = bbox

  // Check if coordinates look like geographic degrees
  const looksLikeDegrees =
    minX >= -180 &&
    maxX <= 180 &&
    minY >= -90 &&
    maxY <= 90 &&
    Math.abs(minX) < 360 &&
    Math.abs(minY) < 360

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
        `Bounding box: [${bbox.join(', ')}]`,
      ],
    }
  }

  // Check if coordinates look like projected meters
  const hasLargeValues =
    Math.abs(minX) > 1000 || Math.abs(maxX) > 1000 || Math.abs(minY) > 1000 || Math.abs(maxY) > 1000

  if (hasLargeValues) {
    // Generate CRS candidates based on bbox
    const candidates = generateCandidatesFromBbox(bbox)

    if (candidates.length > 0) {
      return {
        status: 'GUESSED',
        candidates,
        evidence: [
          'Coordinates appear to be projected (meters)',
          `Bounding box: [${bbox.join(', ')}]`,
          'No GeoKeys found - generating candidates based on coordinate ranges',
        ],
      }
    }
  }

  // Cannot determine
  return {
    status: 'UNKNOWN',
    evidence: [
      'No GeoKeys found in GeoTIFF',
      `Bounding box: [${bbox.join(', ')}]`,
      'Could not infer CRS from coordinate values',
    ],
  }
}

/**
 * Generate CRS candidates based on bounding box
 */
function generateCandidatesFromBbox(bbox: [number, number, number, number]): CRSCandidate[] {
  const registry = new CRSRegistry()
  const candidates: CRSCandidate[] = []

  // Get all projected CRS and score them
  const projectedCRS = registry.getByType('projected')
  const centroid: [number, number] = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]

  for (const crs of projectedCRS) {
    const score = scoreCRSForBbox(crs, bbox, centroid)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateBboxEvidence(crs, bbox),
      })
    }
  }

  // Sort by score descending and take top 5
  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a CRS based on how well the bbox fits within its bounds
 */
function scoreCRSForBbox(
  crs: ReturnType<typeof getCRSDefinition>,
  bbox: [number, number, number, number],
  centroid: [number, number]
): number {
  if (!crs) return 0

  const [minX, minY, maxX, maxY] = bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  // Check if bbox falls within CRS bounds
  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    score += 40

    // Centroid-based scoring
    const centroidScore = scoreCRSByCentroid(crs.epsg, centroid)
    score += Math.round(centroidScore * 0.25)

    // Bonus for being well within bounds
    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY

    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 10
    }
  }

  // Unit compatibility (assuming meters for now)
  if (crs.unit === 'metre') {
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
 * Generate evidence for a CRS candidate based on bbox
 */
function generateBboxEvidence(
  crs: ReturnType<typeof getCRSDefinition>,
  bbox: [number, number, number, number]
): string[] {
  if (!crs) return []

  const evidence: string[] = []

  const [minX, minY, maxX, maxY] = bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  if (crs.unit === 'metre') {
    evidence.push('Unit: metres')
  } else if (crs.unit === 'foot') {
    evidence.push('Unit: US survey feet')
  }

  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  return evidence
}
