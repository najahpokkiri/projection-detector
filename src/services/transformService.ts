/**
 * Transform Service
 *
 * Handles coordinate transformations using proj4.
 * Transforms coordinates from source CRS to WGS84 for map preview.
 */

import proj4 from 'proj4'
import { getCRSDefinition, CRSRegistry } from '@/crs/registry'

// Initialize proj4 with common CRS definitions
function initializeProj4(): void {
  const registry = new CRSRegistry()
  const allCRS = registry.getAllTier1()

  for (const crs of allCRS) {
    proj4.defs(`EPSG:${crs.epsg}`, crs.proj4)
  }
}

// Initialize on module load
initializeProj4()

/**
 * Transform a single coordinate from source CRS to WGS84
 */
export function transformToWGS84(coord: [number, number], sourceEPSG: number): [number, number] {
  const crsDef = getCRSDefinition(sourceEPSG)

  if (!crsDef) {
    // Unknown CRS, assume already WGS84
    return coord
  }

  try {
    // proj4 returns [lon, lat] which is what we want for GeoJSON
    return proj4(`EPSG:${sourceEPSG}`, 'EPSG:4326', coord) as [number, number]
  } catch {
    // If transformation fails, return original
    return coord
  }
}

/**
 * Transform an array of coordinates from source CRS to WGS84
 */
export function transformCoordsToWGS84(
  coords: [number, number][],
  sourceEPSG: number
): [number, number][] {
  return coords.map((coord) => transformToWGS84(coord, sourceEPSG))
}

/**
 * Transform a GeoJSON FeatureCollection to WGS84
 */
export function transformFeaturesToWGS84(
  features: GeoJSON.FeatureCollection,
  sourceEPSG: number
): GeoJSON.FeatureCollection {
  // If already WGS84, return as-is
  if (sourceEPSG === 4326) {
    return features
  }

  const crsDef = getCRSDefinition(sourceEPSG)
  if (!crsDef) {
    // Unknown CRS, return as-is
    return features
  }

  // Deep clone and transform
  const transformed: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: features.features.map((feature) => ({
      ...feature,
      geometry: transformGeometry(feature.geometry, sourceEPSG),
    })),
  }

  return transformed
}

/**
 * Transform a geometry to WGS84
 */
function transformGeometry(geometry: GeoJSON.Geometry, sourceEPSG: number): GeoJSON.Geometry {
  switch (geometry.type) {
    case 'Point':
      return {
        type: 'Point',
        coordinates: transformToWGS84(
          [geometry.coordinates[0], geometry.coordinates[1]],
          sourceEPSG
        ),
      }

    case 'MultiPoint':
      return {
        type: 'MultiPoint',
        coordinates: geometry.coordinates.map((c) => transformToWGS84([c[0], c[1]], sourceEPSG)),
      }

    case 'LineString':
      return {
        type: 'LineString',
        coordinates: geometry.coordinates.map((c) => transformToWGS84([c[0], c[1]], sourceEPSG)),
      }

    case 'MultiLineString':
      return {
        type: 'MultiLineString',
        coordinates: geometry.coordinates.map((line) =>
          line.map((c) => transformToWGS84([c[0], c[1]], sourceEPSG))
        ),
      }

    case 'Polygon':
      return {
        type: 'Polygon',
        coordinates: geometry.coordinates.map((ring) =>
          ring.map((c) => transformToWGS84([c[0], c[1]], sourceEPSG))
        ),
      }

    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((polygon) =>
          polygon.map((ring) => ring.map((c) => transformToWGS84([c[0], c[1]], sourceEPSG)))
        ),
      }

    case 'GeometryCollection':
      return {
        type: 'GeometryCollection',
        geometries: geometry.geometries.map((g) => transformGeometry(g, sourceEPSG)),
      }

    default:
      return geometry
  }
}

/**
 * Transform a bounding box to WGS84
 */
export function transformBBoxToWGS84(
  bbox: [number, number, number, number],
  sourceEPSG: number
): [number, number, number, number] {
  if (sourceEPSG === 4326) {
    return bbox
  }

  const [minX, minY, maxX, maxY] = bbox
  const sw = transformToWGS84([minX, minY], sourceEPSG)
  const ne = transformToWGS84([maxX, maxY], sourceEPSG)

  return [sw[0], sw[1], ne[0], ne[1]]
}

/**
 * Check if an EPSG code is valid for transformation
 */
export function canTransform(epsg: number): boolean {
  return getCRSDefinition(epsg) !== undefined
}
