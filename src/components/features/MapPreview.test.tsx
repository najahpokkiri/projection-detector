import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MapPreview } from './MapPreview'

// Mock Leaflet - it doesn't work well in jsdom
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="map-container">{children}</div>
  ),
  TileLayer: () => <div data-testid="tile-layer" />,
  GeoJSON: ({ data }: { data: GeoJSON.FeatureCollection }) => (
    <div data-testid="geojson-layer" data-features={data.features.length} />
  ),
  Rectangle: ({ bounds }: { bounds: [[number, number], [number, number]] }) => (
    <div data-testid="rectangle" data-bounds={JSON.stringify(bounds)} />
  ),
  useMap: () => ({
    fitBounds: vi.fn(),
    invalidateSize: vi.fn(),
  }),
}))

vi.mock('leaflet', () => ({
  default: {
    Icon: {
      Default: {
        prototype: {
          _getIconUrl: vi.fn(),
        },
        mergeOptions: vi.fn(),
      },
    },
  },
}))

describe('MapPreview', () => {
  const mockFeatures: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: 'Test Feature' },
        geometry: {
          type: 'Point',
          coordinates: [-0.1246, 51.5007],
        },
      },
    ],
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders map container', () => {
    render(<MapPreview features={mockFeatures} />)

    expect(screen.getByTestId('map-container')).toBeInTheDocument()
  })

  it('renders tile layer', () => {
    render(<MapPreview features={mockFeatures} />)

    expect(screen.getByTestId('tile-layer')).toBeInTheDocument()
  })

  it('renders GeoJSON layer with features', () => {
    render(<MapPreview features={mockFeatures} />)

    const geojsonLayer = screen.getByTestId('geojson-layer')
    expect(geojsonLayer).toBeInTheDocument()
    expect(geojsonLayer).toHaveAttribute('data-features', '1')
  })

  it('renders bbox rectangle when provided', () => {
    const bbox: [number, number, number, number] = [-1, 50, 1, 52]
    render(<MapPreview features={mockFeatures} bbox={bbox} />)

    const rectangle = screen.getByTestId('rectangle')
    expect(rectangle).toBeInTheDocument()
  })

  it('shows loading state when isLoading is true', () => {
    render(<MapPreview features={mockFeatures} isLoading />)

    expect(screen.getByText(/loading preview/i)).toBeInTheDocument()
  })

  it('shows empty state when no features', () => {
    const emptyFeatures: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [],
    }
    render(<MapPreview features={emptyFeatures} />)

    expect(screen.getByText(/no features to display/i)).toBeInTheDocument()
  })

  it('handles undefined features gracefully', () => {
    render(<MapPreview />)

    expect(screen.getByText(/drop a file to preview/i)).toBeInTheDocument()
  })

  it('displays feature count', () => {
    const multipleFeatures: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [0, 0] },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [1, 1] },
        },
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: [2, 2] },
        },
      ],
    }
    render(<MapPreview features={multipleFeatures} />)

    expect(screen.getByText(/3 features/i)).toBeInTheDocument()
  })

  describe('Raster/Bbox Only Preview', () => {
    it('renders map with bbox rectangle when only bbox is provided (raster files)', () => {
      const bbox: [number, number, number, number] = [-1, 50, 1, 52]
      render(<MapPreview bbox={bbox} isRaster />)

      expect(screen.getByTestId('map-container')).toBeInTheDocument()
      expect(screen.getByTestId('rectangle')).toBeInTheDocument()
    })

    it('does not render GeoJSON layer for raster files', () => {
      const bbox: [number, number, number, number] = [-1, 50, 1, 52]
      render(<MapPreview bbox={bbox} isRaster />)

      expect(screen.queryByTestId('geojson-layer')).not.toBeInTheDocument()
    })

    it('shows raster dimensions when provided', () => {
      const bbox: [number, number, number, number] = [-1, 50, 1, 52]
      render(<MapPreview bbox={bbox} isRaster rasterDimensions={{ width: 274, height: 432 }} />)

      expect(screen.getByText(/274 × 432/i)).toBeInTheDocument()
    })

    it('shows empty state when no features and no bbox', () => {
      render(<MapPreview />)

      expect(screen.getByText(/drop a file to preview/i)).toBeInTheDocument()
    })

    it('shows "raster extent" label when isRaster is true', () => {
      const bbox: [number, number, number, number] = [-1, 50, 1, 52]
      render(<MapPreview bbox={bbox} isRaster />)

      expect(screen.getByText(/raster extent/i)).toBeInTheDocument()
    })
  })
})
