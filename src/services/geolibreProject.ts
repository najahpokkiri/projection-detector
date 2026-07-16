/**
 * GeoLibre project generator.
 *
 * Produces a `.geolibre.json` project from a Projection Finder parse result,
 * with the data reprojected to WGS84 (EPSG:4326) so GeoLibre can render it
 * inline.  The project is a self-contained JSON file uploaded to R2 via the
 * Worker's /project endpoint; GeoLibre loads it from the share URL.
 *
 * @see https://github.com/opengeos/GeoLibre — docs/project-format.md
 */

import {
  TransformError,
  transformFeaturesToWGS84,
  transformBBoxToWGS84,
  canTransform,
} from '@/services/transformService'
import type { ParseResult, CRSCandidate } from '@/types'

const GEO_VERSION = '0.1.0'
const DEFAULT_BASEMAP = 'https://tiles.openfreemap.org/styles/positron'

export interface GeoLibreStyle {
  minZoom: number
  maxZoom: number
  fillColor: string
  strokeColor: string
  strokeWidth: number
  fillOpacity: number
  circleRadius: number
  rasterBrightnessMin: number
  rasterBrightnessMax: number
  rasterSaturation: number
  rasterContrast: number
  rasterHueRotate: number
}

export interface GeoLibreLayer {
  id: string
  name: string
  type: 'geojson'
  source: { type: 'geojson' }
  visible: boolean
  opacity: number
  style: GeoLibreStyle
  metadata: Record<string, unknown>
  geojson: GeoJSON.FeatureCollection
}

export interface GeoLibreProject {
  version: string
  name: string
  mapView: {
    center: [number, number]
    zoom: number
    bearing: number
    pitch: number
    bbox?: [number, number, number, number]
  }
  basemapStyleUrl: string
  basemapVisible: boolean
  basemapOpacity: number
  layers: GeoLibreLayer[]
  styles: Record<string, GeoLibreStyle>
  metadata: Record<string, unknown>
}

function defaultStyle(): GeoLibreStyle {
  return {
    minZoom: 0,
    maxZoom: 24,
    fillColor: '#3b82f6',
    strokeColor: '#1e40af',
    strokeWidth: 2,
    fillOpacity: 0.6,
    circleRadius: 6,
    rasterBrightnessMin: 0,
    rasterBrightnessMax: 1,
    rasterSaturation: 0,
    rasterContrast: 0,
    rasterHueRotate: 0,
  }
}

function zoomFromBBox(bbox: [number, number, number, number]): number {
  const [west, south, east, north] = bbox
  const width = Math.abs(east - west)
  const height = Math.abs(north - south)
  const maxSpan = Math.max(width, height)
  if (maxSpan === 0) return 14
  const zoom = Math.log2(360 / maxSpan)
  return Math.max(0, Math.min(20, Math.round(zoom)))
}

function resolveSourceEpsg(result: ParseResult, selected?: CRSCandidate): number | undefined {
  return selected?.epsg ?? result.crs.epsg
}

/**
 * Generate a GeoLibre project from a parsed file, reprojected to WGS84.
 *
 * Returns null when the parse result has no vector features (e.g. GeoTIFF),
 * so callers can skip the share button.
 */
export function generateGeoLibreProject(
  result: ParseResult,
  selectedCandidate?: CRSCandidate
): GeoLibreProject | null {
  const features = result.features
  if (!features || features.features.length === 0) return null

  const sourceEpsg = resolveSourceEpsg(result, selectedCandidate)
  if (sourceEpsg === undefined || !canTransform(sourceEpsg)) return null

  let reprojected: GeoJSON.FeatureCollection
  let wgs84BBox: [number, number, number, number]
  try {
    reprojected = transformFeaturesToWGS84(features, sourceEpsg)
    wgs84BBox = result.bbox
      ? transformBBoxToWGS84(result.bbox, sourceEpsg)
      : computeBBoxFromFeatures(reprojected)
  } catch (error) {
    if (error instanceof TransformError) return null
    throw error
  }

  const center: [number, number] = [
    (wgs84BBox[0] + wgs84BBox[2]) / 2,
    (wgs84BBox[1] + wgs84BBox[3]) / 2,
  ]
  const zoom = zoomFromBBox(wgs84BBox)

  const layerId = crypto.randomUUID()
  const style = defaultStyle()
  const epsgLabel = selectedCandidate?.epsg ?? sourceEpsg
  const layerName = `${result.format.toUpperCase()} (EPSG:${epsgLabel} → WGS84)`

  return {
    version: GEO_VERSION,
    name: `Projection Finder — ${layerName}`,
    mapView: {
      center,
      zoom,
      bearing: 0,
      pitch: 0,
      bbox: wgs84BBox,
    },
    basemapStyleUrl: DEFAULT_BASEMAP,
    basemapVisible: true,
    basemapOpacity: 1,
    layers: [
      {
        id: layerId,
        name: layerName,
        type: 'geojson',
        source: { type: 'geojson' },
        visible: true,
        opacity: 1,
        style,
        metadata: {
          sourceEpsg: sourceEpsg,
          sourceFormat: result.format,
          generatedBy: 'projection-finder',
        },
        geojson: reprojected,
      },
    ],
    styles: { [layerId]: style },
    metadata: {
      'projection-finder:sourceEpsg': sourceEpsg,
      'projection-finder:detectedStatus': result.crs.status,
    },
  }
}

function computeBBoxFromFeatures(fc: GeoJSON.FeatureCollection): [number, number, number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  for (const feature of fc.features) {
    const coords = extractCoords(feature.geometry)
    for (const [x, y] of coords) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }

  if (minX === Infinity) return [-180, -85, 180, 85]
  return [minX, minY, maxX, maxY]
}

function extractCoords(geometry: GeoJSON.Geometry | null): [number, number][] {
  if (!geometry) return []

  switch (geometry.type) {
    case 'Point':
      return [[geometry.coordinates[0], geometry.coordinates[1]]]
    case 'MultiPoint':
    case 'LineString':
      return geometry.coordinates.map((c) => [c[0], c[1]] as [number, number])
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates.flat().map((c) => [c[0], c[1]] as [number, number])
    case 'MultiPolygon':
      return geometry.coordinates.flat(2).map((c) => [c[0], c[1]] as [number, number])
    case 'GeometryCollection':
      return geometry.geometries.flatMap(extractCoords)
    default:
      return []
  }
}
