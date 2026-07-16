import { describe, it, expect, vi, beforeAll } from 'vitest'
import { generateGeoLibreProject } from './geolibreProject'
import type { ParseResult } from '@/types'

// Stub crypto.randomUUID so layer IDs are deterministic in tests.
const TEST_UUID = '00000000-0000-0000-0000-000000000000'
beforeAll(() => {
  if (!globalThis.crypto?.randomUUID) {
    Object.defineProperty(globalThis, 'crypto', {
      value: { randomUUID: vi.fn(() => TEST_UUID) },
    })
  } else {
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue(TEST_UUID)
  }
})

describe('generateGeoLibreProject', () => {
  it('returns null when there are no features (raster-only)', () => {
    const result: ParseResult = {
      format: 'geotiff',
      crs: { status: 'UNKNOWN' },
    }
    expect(generateGeoLibreProject(result)).toBeNull()
  })

  it('returns null when features array is empty', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: { type: 'FeatureCollection', features: [] },
    }
    expect(generateGeoLibreProject(result)).toBeNull()
  })

  it('returns null rather than labeling unknown source coordinates as WGS84', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'UNKNOWN' },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [500000, 200000] },
            properties: {},
          },
        ],
      },
      bbox: [500000, 200000, 500000, 200000],
    }

    expect(generateGeoLibreProject(result)).toBeNull()
  })

  it('passes WGS84 features through unchanged', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-0.12, 51.5] },
            properties: { name: 'London' },
          },
        ],
      },
      bbox: [-0.12, 51.5, -0.12, 51.5],
    }
    const project = generateGeoLibreProject(result)
    expect(project).not.toBeNull()
    const coords = (project!.layers[0].geojson.features[0].geometry as GeoJSON.Point).coordinates
    expect(coords).toEqual([-0.12, 51.5])
  })

  it('reprojects a projected CRS (BNG) to WGS84', () => {
    const candidate = { epsg: 27700, name: 'British National Grid', score: 90, evidence: [] }
    const result: ParseResult = {
      format: 'shapefile',
      crs: { status: 'GUESSED', candidates: [candidate] },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [500000, 200000] },
            properties: {},
          },
        ],
      },
      bbox: [500000, 200000, 500000, 200000],
    }
    const project = generateGeoLibreProject(result, candidate)
    expect(project).not.toBeNull()
    const coords = (project!.layers[0].geojson.features[0].geometry as GeoJSON.Point).coordinates
    // Reprojected to degree range, not the original meter coordinates
    expect(Math.abs(coords[0])).toBeLessThan(180)
    expect(Math.abs(coords[1])).toBeLessThan(90)
    expect(coords[0]).not.toBe(500000)
  })

  it('produces a valid project structure', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-1.9, 52.5] },
            properties: {},
          },
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-1.8, 52.4] },
            properties: {},
          },
        ],
      },
      bbox: [-1.9, 52.4, -1.8, 52.5],
    }
    const project = generateGeoLibreProject(result)
    expect(project).not.toBeNull()
    expect(project!.version).toBe('0.1.0')
    expect(project!.name).toContain('Projection Finder')
    expect(project!.basemapStyleUrl).toContain('openfreemap')
    expect(project!.layers).toHaveLength(1)
    const layer = project!.layers[0]
    expect(layer.type).toBe('geojson')
    expect(layer.visible).toBe(true)
    expect(layer.geojson.features).toHaveLength(2)
    expect(project!.styles[layer.id]).toBeDefined()
    expect(project!.metadata['projection-finder:sourceEpsg']).toBe(4326)
  })

  it('computes mapView from the reprojected bbox', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-1.0, 52.0] },
            properties: {},
          },
        ],
      },
      bbox: [-2.0, 51.0, 0.0, 53.0],
    }
    const project = generateGeoLibreProject(result)
    expect(project).not.toBeNull()
    expect(project!.mapView.bbox).toEqual([-2.0, 51.0, 0.0, 53.0])
    expect(project!.mapView.center).toEqual([-1.0, 52.0])
    // 2° span → zoom around 7
    expect(project!.mapView.zoom).toBeGreaterThan(5)
    expect(project!.mapView.zoom).toBeLessThan(12)
    expect(project!.mapView.bearing).toBe(0)
    expect(project!.mapView.pitch).toBe(0)
  })

  it('uses selected candidate epsg over result crs epsg', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'GUESSED',
        epsg: 3857,
        candidates: [{ epsg: 27700, name: 'BNG', score: 80, evidence: [] }],
      },
      features: {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [500000, 200000] },
            properties: {},
          },
        ],
      },
      bbox: [500000, 200000, 500000, 200000],
    }
    const candidate = result.crs.candidates![0]
    const project = generateGeoLibreProject(result, candidate)
    expect(project).not.toBeNull()
    expect(project!.metadata['projection-finder:sourceEpsg']).toBe(27700)
  })

  it('computes bbox from features when result.bbox is missing', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Point', coordinates: [10, 20] }, properties: {} },
          { type: 'Feature', geometry: { type: 'Point', coordinates: [30, 40] }, properties: {} },
        ],
      },
    }
    const project = generateGeoLibreProject(result)
    expect(project).not.toBeNull()
    expect(project!.mapView.bbox).toEqual([10, 20, 30, 40])
    expect(project!.mapView.center).toEqual([20, 30])
  })
})
