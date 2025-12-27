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

interface MapPreviewProps {
  features?: GeoJSON.FeatureCollection
  bbox?: [number, number, number, number] // [minX, minY, maxX, maxY]
  isLoading?: boolean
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

export function MapPreview({ features, bbox, isLoading }: MapPreviewProps) {
  const featureCount = features?.features.length ?? 0

  // Convert bbox to Leaflet bounds format
  const rectangleBounds: [[number, number], [number, number]] | null = useMemo(() => {
    if (!bbox) return null
    return [
      [bbox[1], bbox[0]], // [minLat, minLon]
      [bbox[3], bbox[2]], // [maxLat, maxLon]
    ]
  }, [bbox])

  // No features provided yet
  if (!features) {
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

  // No features in the collection
  if (featureCount === 0) {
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

  // Render map with features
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

          <GeoJSON
            data={features}
            style={{
              color: '#3b82f6',
              weight: 2,
              fillColor: '#3b82f6',
              fillOpacity: 0.2,
            }}
          />

          {rectangleBounds && (
            <Rectangle
              bounds={rectangleBounds}
              pathOptions={{
                color: '#ef4444',
                weight: 2,
                fillOpacity: 0.1,
                dashArray: '5, 5',
              }}
            />
          )}

          <FitBounds features={features} bbox={bbox} />
        </MapContainer>
      </div>

      {/* Feature count overlay */}
      <div className="absolute bottom-2 right-2 rounded bg-white px-2 py-1 text-xs text-gray-600 shadow">
        {featureCount} feature{featureCount !== 1 ? 's' : ''}
      </div>
    </div>
  )
}
