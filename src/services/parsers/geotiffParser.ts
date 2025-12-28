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
import type { ParseResult, CRSResult } from '@/types'
import { getCRSDefinition } from '@/crs/registry'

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
  // Parse the GeoTIFF
  const tiff = await GeoTIFF.fromArrayBuffer(buffer)
  const image = await tiff.getImage()

  // Extract GeoKeys
  const geoKeys = image.getGeoKeys() as GeoKeys
  const fileDirectory = image.getFileDirectory()

  // Get bounding box and resolution
  const bbox = image.getBoundingBox() as [number, number, number, number]
  const resolution = image.getResolution() as [number, number]
  const width = image.getWidth()
  const height = image.getHeight()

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
    // No GeoKeys at all
    crs = {
      status: 'UNKNOWN',
      evidence: ['No GeoKeys found in GeoTIFF - CRS is undefined'],
    }
  }

  // Extract image metadata
  const metadata: Record<string, unknown> = {
    width,
    height,
    resolution,
    bitsPerSample: fileDirectory.BitsPerSample,
    samplesPerPixel: fileDirectory.SamplesPerPixel,
  }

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
