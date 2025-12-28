/**
 * MapPreview Component
 *
 * Displays GeoJSON features on a Leaflet map for visual validation.
 * Shows bbox overlay and feature count.
 */

import { useEffect, useMemo } from 'react'
import { MapContainer, TileLayer, GeoJSON, Rectangle, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

// Fix Leaflet default icon issues with bundlers
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

/**
 * Raster dimensions for display
 */
export interface RasterDimensions {
  width: number
  height: number
}

interface MapPreviewProps {
  features?: GeoJSON.FeatureCollection
  bbox?: [number, number, number, number] // [minX, minY, maxX, maxY]
  isLoading?: boolean
  isRaster?: boolean // True for raster files (GeoTIFF) - shows bbox only
  rasterDimensions?: RasterDimensions // Optional dimensions for raster files
}

/**
 * Component to fit map bounds to features
 */
function FitBounds({
  features,
  bbox,
}: {
  features?: GeoJSON.FeatureCollection
  bbox?: [number, number, number, number]
}) {
  const map = useMap()

  useEffect(() => {
    if (bbox) {
      // bbox is [minX, minY, maxX, maxY] which is [minLon, minLat, maxLon, maxLat]
      const bounds: L.LatLngBoundsExpression = [
        [bbox[1], bbox[0]], // [minLat, minLon]
        [bbox[3], bbox[2]], // [maxLat, maxLon]
      ]
      map.fitBounds(bounds, { padding: [20, 20] })
    } else if (features && features.features.length > 0) {
      // Calculate bounds from features
      const featureBounds = calculateBounds(features)
      if (featureBounds) {
        map.fitBounds(featureBounds, { padding: [20, 20] })
      }
    }

    // Invalidate size after render to ensure proper display
    setTimeout(() => map.invalidateSize(), 100)
  }, [map, features, bbox])

  return null
}

/**
 * Calculate bounds from GeoJSON features
 */
function calculateBounds(features: GeoJSON.FeatureCollection): L.LatLngBoundsExpression | null {
  let minLat = Infinity
  let minLon = Infinity
  let maxLat = -Infinity
  let maxLon = -Infinity
  let hasCoords = false

  function processCoords(coords: number[]): void {
    if (coords.length >= 2) {
      const [lon, lat] = coords
      minLon = Math.min(minLon, lon)
      minLat = Math.min(minLat, lat)
      maxLon = Math.max(maxLon, lon)
      maxLat = Math.max(maxLat, lat)
      hasCoords = true
    }
  }

  function processGeometry(geometry: GeoJSON.Geometry): void {
    switch (geometry.type) {
      case 'Point':
        processCoords(geometry.coordinates)
        break
      case 'MultiPoint':
      case 'LineString':
        geometry.coordinates.forEach(processCoords)
        break
      case 'MultiLineString':
      case 'Polygon':
        geometry.coordinates.forEach((ring) => ring.forEach(processCoords))
        break
      case 'MultiPolygon':
        geometry.coordinates.forEach((polygon) =>
          polygon.forEach((ring) => ring.forEach(processCoords))
        )
        break
      case 'GeometryCollection':
        geometry.geometries.forEach(processGeometry)
        break
    }
  }

  features.features.forEach((feature) => {
    if (feature.geometry) {
      processGeometry(feature.geometry)
    }
  })

  if (!hasCoords) return null

  return [
    [minLat, minLon],
    [maxLat, maxLon],
  ]
}

// Maximum features to render on map for performance
const MAX_PREVIEW_FEATURES = 500

export function MapPreview({
  features,
  bbox,
  isLoading,
  isRaster,
  rasterDimensions,
}: MapPreviewProps) {
  const featureCount = features?.features.length ?? 0
  const hasFeatures = featureCount > 0
  const hasBbox = !!bbox
  const isSampled = featureCount > MAX_PREVIEW_FEATURES

  // Sample features if there are too many to render efficiently
  const displayFeatures = useMemo(() => {
    if (!features || featureCount <= MAX_PREVIEW_FEATURES) {
      return features
    }
    // Sample features evenly across the dataset
    const step = Math.ceil(featureCount / MAX_PREVIEW_FEATURES)
    const sampled: GeoJSON.Feature[] = []
    for (let i = 0; i < featureCount && sampled.length < MAX_PREVIEW_FEATURES; i += step) {
      sampled.push(features.features[i])
    }
    return {
      type: 'FeatureCollection' as const,
      features: sampled,
    }
  }, [features, featureCount])

  // Convert bbox to Leaflet bounds format
  const rectangleBounds: [[number, number], [number, number]] | null = useMemo(() => {
    if (!bbox) return null
    return [
      [bbox[1], bbox[0]], // [minLat, minLon]
      [bbox[3], bbox[2]], // [maxLat, maxLon]
    ]
  }, [bbox])

  // No content provided yet
  if (!features && !bbox) {
    return (
      <div className="flex h-80 items-center justify-center rounded-lg border border-gray-200 bg-gray-50">
        <div className="text-center">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
            />
          </svg>
          <p className="mt-2 text-sm text-gray-500">Drop a file to preview</p>
        </div>
      </div>
    )
  }

  // Loading state
  if (isLoading) {
    return (
      <div className="flex h-80 items-center justify-center rounded-lg border border-gray-200 bg-gray-50">
        <div className="text-center">
          <svg
            className="mx-auto h-8 w-8 animate-spin text-blue-500"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
          <p className="mt-2 text-sm text-gray-500">Loading preview...</p>
        </div>
      </div>
    )
  }

  // No features in the collection and not a raster file with bbox
  if (!hasFeatures && !hasBbox) {
    return (
      <div className="flex h-80 items-center justify-center rounded-lg border border-gray-200 bg-gray-50">
        <div className="text-center">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4"
            />
          </svg>
          <p className="mt-2 text-sm text-gray-500">No features to display</p>
        </div>
      </div>
    )
  }

  // Render map with features and/or bbox
  return (
    <div className="relative">
      <div className="h-80 overflow-hidden rounded-lg border border-gray-200">
        <MapContainer
          center={[51.505, -0.09]}
          zoom={2}
          className="h-full w-full"
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {/* Render GeoJSON features if provided (using sampled for performance) */}
          {hasFeatures && displayFeatures && (
            <GeoJSON
              data={displayFeatures}
              style={{
                color: '#3b82f6',
                weight: 2,
                fillColor: '#3b82f6',
                fillOpacity: 0.2,
              }}
            />
          )}

          {/* Render bbox rectangle */}
          {rectangleBounds && (
            <Rectangle
              bounds={rectangleBounds}
              pathOptions={{
                color: isRaster ? '#f97316' : '#ef4444', // Orange for raster, red for vector bbox
                weight: 2,
                fillOpacity: isRaster ? 0.2 : 0.1,
                dashArray: isRaster ? undefined : '5, 5',
              }}
            />
          )}

          <FitBounds features={displayFeatures} bbox={bbox} />
        </MapContainer>
      </div>

      {/* Info overlay */}
      <div className="absolute bottom-2 right-2 rounded bg-white px-2 py-1 text-xs text-gray-600 shadow">
        {isRaster
          ? rasterDimensions
            ? `${rasterDimensions.width} × ${rasterDimensions.height}px • Raster extent`
            : 'Raster extent'
          : hasFeatures
            ? isSampled
              ? `${featureCount.toLocaleString()} features (showing ${MAX_PREVIEW_FEATURES} sample)`
              : `${featureCount} feature${featureCount !== 1 ? 's' : ''}`
            : 'Bounding box'}
      </div>
    </div>
  )
}
