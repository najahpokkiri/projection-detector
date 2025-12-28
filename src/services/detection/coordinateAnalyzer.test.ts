import { describe, it, expect } from 'vitest'
import { analyzeCoordinates, extractCoordinates } from './coordinateAnalyzer'

describe('CoordinateAnalyzer', () => {
  describe('analyzeCoordinates', () => {
    it('detects degree-like coordinates (WGS84 range)', () => {
      const coords: [number, number][] = [
        [-0.1246, 51.5007], // London
        [-0.0754, 51.5055],
        [-0.1419, 51.5014],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.looksLikeDegrees).toBe(true)
      expect(result.looksLikeMeters).toBe(false)
      expect(result.looksLikeFeet).toBe(false)
    })

    it('detects meter-like coordinates (British National Grid)', () => {
      const coords: [number, number][] = [
        [530273, 179757], // London in OSGB
        [533600, 180200],
        [528900, 179800],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.looksLikeDegrees).toBe(false)
      expect(result.looksLikeMeters).toBe(true)
    })

    it('detects UTM coordinates', () => {
      const coords: [number, number][] = [
        [500000, 5700000], // Somewhere in UTM zone
        [510000, 5710000],
        [520000, 5720000],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.looksLikeDegrees).toBe(false)
      expect(result.looksLikeMeters).toBe(true)
    })

    it('calculates correct bounding box', () => {
      const coords: [number, number][] = [
        [-10, 20],
        [30, -40],
        [5, 10],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.bbox).toEqual([-10, -40, 30, 20])
    })

    it('calculates centroid', () => {
      const coords: [number, number][] = [
        [0, 0],
        [10, 10],
        [20, 20],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.centroid[0]).toBeCloseTo(10)
      expect(result.centroid[1]).toBeCloseTo(10)
    })

    it('reports correct sample count', () => {
      const coords: [number, number][] = [
        [0, 0],
        [1, 1],
        [2, 2],
        [3, 3],
        [4, 4],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.sampleCount).toBe(5)
    })

    it('handles empty coordinate array', () => {
      const result = analyzeCoordinates([])

      expect(result.sampleCount).toBe(0)
      expect(result.looksLikeDegrees).toBe(false)
      expect(result.looksLikeMeters).toBe(false)
    })

    it('handles single coordinate', () => {
      const coords: [number, number][] = [[10, 20]]
      const result = analyzeCoordinates(coords)

      expect(result.sampleCount).toBe(1)
      expect(result.bbox).toEqual([10, 20, 10, 20])
      expect(result.centroid).toEqual([10, 20])
    })

    it('detects Web Mercator range', () => {
      // Web Mercator coordinates (meters)
      const coords: [number, number][] = [
        [-13865000, 4224074], // San Francisco
        [-8238310, 4970072], // New York
        [-74006, 5717316], // London area
      ]
      const result = analyzeCoordinates(coords)

      expect(result.looksLikeMeters).toBe(true)
      expect(result.looksLikeDegrees).toBe(false)
    })

    it('detects potential axis swap (lat/lon vs lon/lat)', () => {
      // Coordinates that look swapped: (lat, lon) instead of (lon, lat)
      const coords: [number, number][] = [
        [51.5007, -0.1246], // (lat, lon) - looks swapped
        [51.5055, -0.0754],
        [51.5014, -0.1419],
      ]
      const result = analyzeCoordinates(coords)

      expect(result.possibleAxisSwap).toBe(true)
    })

    it('detects coordinates within valid WGS84 bounds', () => {
      const coords: [number, number][] = [
        [-122.4194, 37.7749], // San Francisco
        [-73.9857, 40.7484], // New York
        [139.6917, 35.6895], // Tokyo
      ]
      const result = analyzeCoordinates(coords)

      expect(result.looksLikeDegrees).toBe(true)
      expect(result.withinWGS84Bounds).toBe(true)
    })
  })

  describe('extractCoordinates', () => {
    it('extracts coordinates from GeoJSON Point', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [10, 20] },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toContainEqual([10, 20])
    })

    it('extracts coordinates from GeoJSON LineString', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [0, 0],
                [10, 10],
                [20, 20],
              ],
            },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(3)
      expect(coords).toContainEqual([0, 0])
      expect(coords).toContainEqual([20, 20])
    })

    it('extracts coordinates from GeoJSON Polygon', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [0, 0],
                  [10, 0],
                  [10, 10],
                  [0, 10],
                  [0, 0],
                ],
              ],
            },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(5)
    })

    it('extracts coordinates from multiple features', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [1, 2] },
          },
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [3, 4] },
          },
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [5, 6] },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(3)
    })

    it('limits sample size when specified', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: Array.from({ length: 1000 }, (_, i) => ({
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates: [i, i] },
        })),
      }
      const coords = extractCoordinates(geojson, { sampleSize: 100 })
      expect(coords.length).toBeLessThanOrEqual(100)
    })

    it('handles MultiPoint geometry', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'MultiPoint',
              coordinates: [
                [0, 0],
                [10, 10],
              ],
            },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(2)
    })

    it('handles GeometryCollection', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'GeometryCollection',
              geometries: [
                { type: 'Point', coordinates: [0, 0] },
                { type: 'Point', coordinates: [10, 10] },
              ],
            },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(2)
    })

    it('skips features with null geometry', () => {
      const geojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'valid' },
            geometry: { type: 'Point', coordinates: [10, 20] },
          },
          {
            type: 'Feature',
            properties: { name: 'null geometry' },
            geometry: null as unknown as GeoJSON.Geometry,
          },
          {
            type: 'Feature',
            properties: { name: 'another valid' },
            geometry: { type: 'Point', coordinates: [30, 40] },
          },
        ],
      }
      const coords = extractCoordinates(geojson)
      expect(coords).toHaveLength(2)
      expect(coords).toContainEqual([10, 20])
      expect(coords).toContainEqual([30, 40])
    })
  })
})
