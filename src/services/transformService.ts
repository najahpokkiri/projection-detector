/**
 * Deterministic coordinate transformation service.
 *
 * These functions perform a reprojection to WGS84. They never assign a CRS or
 * reinterpret coordinates: callers must provide the CRS that describes the
 * source coordinates. A failed reprojection throws TransformError rather than
 * returning the original coordinates under a WGS84 label.
 */

import proj4 from 'proj4'
import { getCRSDefinition, CRSRegistry } from '@/crs/registry'

export type TransformFailureCode =
  | 'UNKNOWN_SOURCE_CRS'
  | 'INVALID_SOURCE_COORDINATE'
  | 'INVALID_ENVELOPE'
  | 'TRANSFORM_UNAVAILABLE'
  | 'INVALID_TRANSFORMED_COORDINATE'

/** A stable, safe-to-display failure for a transformation that cannot be trusted. */
export class TransformError extends Error {
  readonly name = 'TransformError'

  constructor(readonly code: TransformFailureCode) {
    super(code)
  }
}

type Projection = (source: string, target: string, coordinate: [number, number]) => [number, number]

const projectWithProj4: Projection = (source, target, coordinate) =>
  proj4(source, target, coordinate) as [number, number]

let project: Projection = projectWithProj4

// Test-only seam for representing unavailable grids or invalid transform pipelines.
export function _setProjectionForTesting(projection?: Projection): void {
  project = projection ?? projectWithProj4
}

const WGS84 = 'EPSG:4326'
const DENSIFY_SEGMENTS_PER_EDGE = 16

// Initialize proj4 with common CRS definitions.
function initializeProj4(): void {
  const registry = new CRSRegistry()
  const allCRS = registry.getAllTier1()

  for (const crs of allCRS) {
    proj4.defs(`EPSG:${crs.epsg}`, crs.proj4)
  }
}

initializeProj4()

function assertKnownSourceCRS(sourceEPSG: number): void {
  if (!Number.isInteger(sourceEPSG) || !getCRSDefinition(sourceEPSG)) {
    throw new TransformError('UNKNOWN_SOURCE_CRS')
  }
}

function assertFiniteCoordinate(coord: readonly number[]): void {
  if (coord.length < 2 || !coord.every(Number.isFinite)) {
    throw new TransformError('INVALID_SOURCE_COORDINATE')
  }
}

function assertValidWGS84Coordinate(coord: readonly number[]): void {
  if (
    coord.length < 2 ||
    !coord.every(Number.isFinite) ||
    coord[0] < -180 ||
    coord[0] > 180 ||
    coord[1] < -90 ||
    coord[1] > 90
  ) {
    throw new TransformError('INVALID_TRANSFORMED_COORDINATE')
  }
}

function assertValidBBox(bbox: readonly number[]): void {
  if (bbox.length !== 4 || !bbox.every(Number.isFinite) || bbox[0] > bbox[2] || bbox[1] > bbox[3]) {
    throw new TransformError('INVALID_ENVELOPE')
  }
}

/**
 * Transform a single coordinate from its declared source CRS to WGS84.
 *
 * EPSG:4326 is an identity reprojection, but is still validated so malformed
 * coordinates cannot flow into a successful WGS84 artifact.
 */
export function transformToWGS84(coord: [number, number], sourceEPSG: number): [number, number] {
  assertKnownSourceCRS(sourceEPSG)
  assertFiniteCoordinate(coord)

  if (sourceEPSG === 4326) {
    assertValidWGS84Coordinate(coord)
    return [coord[0], coord[1]]
  }

  let transformed: [number, number]
  try {
    transformed = project(`EPSG:${sourceEPSG}`, WGS84, coord)
  } catch {
    throw new TransformError('TRANSFORM_UNAVAILABLE')
  }

  assertValidWGS84Coordinate(transformed)
  return [transformed[0], transformed[1]]
}

/** Transform an array atomically: one bad coordinate invalidates the full result. */
export function transformCoordsToWGS84(
  coords: [number, number][],
  sourceEPSG: number
): [number, number][] {
  assertKnownSourceCRS(sourceEPSG)
  return coords.map((coord) => transformToWGS84(coord, sourceEPSG))
}

/** Transform a GeoJSON FeatureCollection atomically to WGS84. */
export function transformFeaturesToWGS84(
  features: GeoJSON.FeatureCollection,
  sourceEPSG: number
): GeoJSON.FeatureCollection {
  assertKnownSourceCRS(sourceEPSG)

  return {
    type: 'FeatureCollection',
    features: features.features.map((feature) => ({
      // A GeoJSON feature bbox is in source-coordinate units. Omit it unless a
      // caller explicitly derives a fresh WGS84 envelope from the transformed geometry.
      type: 'Feature',
      ...(feature.id === undefined ? {} : { id: feature.id }),
      properties: feature.properties,
      geometry: transformGeometry(feature.geometry, sourceEPSG),
    })),
  }
}

function transformPosition(position: GeoJSON.Position, sourceEPSG: number): GeoJSON.Position {
  assertFiniteCoordinate(position)
  const transformed = transformToWGS84([position[0], position[1]], sourceEPSG)
  return [transformed[0], transformed[1], ...position.slice(2)]
}

function transformGeometry(geometry: GeoJSON.Geometry, sourceEPSG: number): GeoJSON.Geometry {
  switch (geometry.type) {
    case 'Point':
      return { type: 'Point', coordinates: transformPosition(geometry.coordinates, sourceEPSG) }
    case 'MultiPoint':
      return {
        type: 'MultiPoint',
        coordinates: geometry.coordinates.map((coordinate) =>
          transformPosition(coordinate, sourceEPSG)
        ),
      }
    case 'LineString':
      return {
        type: 'LineString',
        coordinates: geometry.coordinates.map((coordinate) =>
          transformPosition(coordinate, sourceEPSG)
        ),
      }
    case 'MultiLineString':
      return {
        type: 'MultiLineString',
        coordinates: geometry.coordinates.map((line) =>
          line.map((coordinate) => transformPosition(coordinate, sourceEPSG))
        ),
      }
    case 'Polygon':
      return {
        type: 'Polygon',
        coordinates: geometry.coordinates.map((ring) =>
          ring.map((coordinate) => transformPosition(coordinate, sourceEPSG))
        ),
      }
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((polygon) =>
          polygon.map((ring) => ring.map((coordinate) => transformPosition(coordinate, sourceEPSG)))
        ),
      }
    case 'GeometryCollection':
      return {
        type: 'GeometryCollection',
        geometries: geometry.geometries.map((child) => transformGeometry(child, sourceEPSG)),
      }
    default:
      throw new TransformError('TRANSFORM_UNAVAILABLE')
  }
}

function densifyEnvelope(bbox: [number, number, number, number]): [number, number][] {
  const [minX, minY, maxX, maxY] = bbox
  const points: [number, number][] = []

  for (let index = 0; index <= DENSIFY_SEGMENTS_PER_EDGE; index += 1) {
    const progress = index / DENSIFY_SEGMENTS_PER_EDGE
    const x = minX + (maxX - minX) * progress
    const y = minY + (maxY - minY) * progress
    points.push([x, minY], [maxX, y], [x, maxY], [minX, y])
  }

  return points
}

/**
 * Transform an envelope by densifying all four source edges before deriving
 * its WGS84 extent. Two transformed corners are not sufficient for curved,
 * polar, or axis-sensitive projections.
 */
export function transformBBoxToWGS84(
  bbox: [number, number, number, number],
  sourceEPSG: number
): [number, number, number, number] {
  assertKnownSourceCRS(sourceEPSG)
  assertValidBBox(bbox)

  const transformed = densifyEnvelope(bbox).map((coordinate) =>
    transformToWGS84(coordinate, sourceEPSG)
  )
  const longitudes = transformed.map(([longitude]) => longitude)
  const latitudes = transformed.map(([, latitude]) => latitude)

  const result: [number, number, number, number] = [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ]
  assertValidBBox(result)
  return result
}

/** Check whether the bundled registry has a definition for an EPSG code. */
export function canTransform(epsg: number): boolean {
  return Number.isInteger(epsg) && getCRSDefinition(epsg) !== undefined
}
