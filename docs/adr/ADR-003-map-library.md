# ADR-003: Map Library Selection

**Status:** Accepted
**Date:** 2024-12-27
**Decision Makers:** Chief Architect

## Context

The tool needs a map preview feature for "sanity-checking" transformed GIS data. Users select a CRS candidate and see the data rendered on a basemap to verify it looks correct (e.g., London data should appear in the UK, not the ocean).

Requirements:
- Display vector features (points, lines, polygons)
- Render 100-5,000 features smoothly
- Lightweight (map is a secondary feature, not the core product)
- Good React integration
- Support offline/self-hosted tiles for PWA

## Options Considered

| Library | Bundle Size | React Integration | Performance | Offline Tiles |
|---------|-------------|-------------------|-------------|---------------|
| **Leaflet + react-leaflet** | ~50 KB | Good (hooks, components) | Good (<10K features) | Easy |
| **MapLibre GL + react-map-gl** | ~240 KB | Excellent (vis.gl maintained) | Excellent (WebGL) | Medium |
| **OpenLayers + rlayers** | ~100-180 KB | Fair (community wrapper) | Good-Excellent | Medium |

## Decision

**We will use Leaflet with react-leaflet v4.**

## Rationale

1. **Bundle Size:** At ~50 KB gzipped (Leaflet + react-leaflet), it's the smallest option. MapLibre's 240 KB is hard to justify for a preview feature.

2. **Sufficient Performance:** Canvas rendering handles thousands of features adequately. Performance issues only appear at 10,000+ features—beyond our typical use case.

3. **Good React Integration:** react-leaflet v4 provides declarative components and hooks:
   ```tsx
   <MapContainer center={[51.5, -0.1]} zoom={13}>
     <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
     <GeoJSON data={transformedData} />
   </MapContainer>
   ```

4. **Simple Offline Setup:** Easy to configure with self-hosted tiles or tile caching via Service Worker.

5. **Lower Cognitive Load:** Simple API means faster implementation and maintenance.

## When to Reconsider

- If we need to render 10,000+ features with smooth pan/zoom → MapLibre GL
- If we need complex CRS transformations in the map layer → OpenLayers
- If we add vector tile basemaps as a core feature → MapLibre GL

## Consequences

### Positive

- Smallest bundle size impact
- Fast implementation
- Good enough for preview use case
- Well-documented, mature library

### Negative

- No WebGL acceleration (acceptable for our scale)
- Less capable than MapLibre for complex visualizations

## Implementation

### Installation

```bash
npm install leaflet react-leaflet
npm install -D @types/leaflet
```

### Basic Component

```tsx
// src/components/MapPreview.tsx
import { MapContainer, TileLayer, GeoJSON } from 'react-leaflet'
import { LatLngBounds } from 'leaflet'
import 'leaflet/dist/leaflet.css'

interface MapPreviewProps {
  geoJsonData: GeoJSON.FeatureCollection | null
  bounds?: [[number, number], [number, number]]
}

export function MapPreview({ geoJsonData, bounds }: MapPreviewProps) {
  return (
    <MapContainer
      center={[0, 0]}
      zoom={2}
      style={{ height: '400px', width: '100%' }}
      bounds={bounds ? new LatLngBounds(bounds) : undefined}
    >
      <TileLayer
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://openstreetmap.org">OpenStreetMap</a>'
      />
      {geoJsonData && (
        <GeoJSON
          key={JSON.stringify(geoJsonData).slice(0, 100)} // Force re-render on data change
          data={geoJsonData}
          style={() => ({
            color: '#3b82f6',
            weight: 2,
            fillOpacity: 0.3,
          })}
        />
      )}
    </MapContainer>
  )
}
```

### Auto-Fit Bounds Component

```tsx
// src/components/MapBoundsUpdater.tsx
import { useEffect } from 'react'
import { useMap } from 'react-leaflet'
import { LatLngBounds, GeoJSON as LeafletGeoJSON } from 'leaflet'

interface MapBoundsUpdaterProps {
  geoJsonData: GeoJSON.FeatureCollection | null
}

export function MapBoundsUpdater({ geoJsonData }: MapBoundsUpdaterProps) {
  const map = useMap()

  useEffect(() => {
    if (!geoJsonData || geoJsonData.features.length === 0) return

    const layer = new LeafletGeoJSON(geoJsonData)
    const bounds = layer.getBounds()

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [20, 20] })
    }
  }, [geoJsonData, map])

  return null
}
```

### Offline Tile Strategy

For PWA offline support, cache OSM tiles in the Service Worker:

```typescript
// vite.config.ts (vite-plugin-pwa configuration)
VitePWA({
  workbox: {
    runtimeCaching: [
      {
        urlPattern: /^https:\/\/[abc]\.tile\.openstreetmap\.org\/.*/i,
        handler: 'CacheFirst',
        options: {
          cacheName: 'osm-tiles',
          expiration: {
            maxEntries: 500, // Limit cached tiles
            maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
          },
          cacheableResponse: {
            statuses: [0, 200],
          },
        },
      },
    ],
  },
})
```

## Related ADRs

- ADR-001: Build Tooling
- ADR-005: CRS Database Strategy
