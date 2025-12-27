import { describe, it, expect } from 'vitest'
import {
  transformToWGS84,
  transformCoordsToWGS84,
  transformFeaturesToWGS84,
  transformBBoxToWGS84,
  canTransform,
} from './transformService'

describe('transformService', () => {
  describe('transformToWGS84', () => {
    it('returns coordinates as-is for WGS84', () => {
      const coord: [number, number] = [-0.1246, 51.5007]
      const result = transformToWGS84(coord, 4326)
      expect(result).toEqual(coord)
    })

    it('transforms British National Grid to WGS84', () => {
      // Tower of London in BNG: approximately 533500, 180100
      const coord: [number, number] = [533500, 180100]
      const result = transformToWGS84(coord, 27700)

      // Should be approximately -0.076, 51.508
      expect(result[0]).toBeCloseTo(-0.076, 1)
      expect(result[1]).toBeCloseTo(51.508, 1)
    })

    it('transforms UTM zone 33N to WGS84', () => {
      // Berlin TV Tower in UTM 33N: approximately 390700, 5820000
      const coord: [number, number] = [390700, 5820000]
      const result = transformToWGS84(coord, 32633)

      // Should be approximately 13.4, 52.5
      expect(result[0]).toBeCloseTo(13.4, 0)
      expect(result[1]).toBeCloseTo(52.5, 0)
    })

    it('returns original for unknown CRS', () => {
      const coord: [number, number] = [100, 200]
      const result = transformToWGS84(coord, 99999)
      expect(result).toEqual(coord)
    })
  })

  describe('transformCoordsToWGS84', () => {
    it('transforms array of coordinates', () => {
      const coords: [number, number][] = [
        [530000, 180000],
        [540000, 190000],
      ]
      const results = transformCoordsToWGS84(coords, 27700)

      expect(results).toHaveLength(2)
      // First coord should be around London
      expect(results[0][0]).toBeCloseTo(-0.1, 0)
      expect(results[0][1]).toBeCloseTo(51.5, 0)
    })
  })

  describe('transformFeaturesToWGS84', () => {
    it('returns features as-is for WGS84', () => {
      const features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [-0.1246, 51.5007],
            },
          },
        ],
      }

      const result = transformFeaturesToWGS84(features, 4326)
      expect(result).toEqual(features)
    })

    it('transforms Point geometry', () => {
      const features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test' },
            geometry: {
              type: 'Point',
              coordinates: [533500, 180100],
            },
          },
        ],
      }

      const result = transformFeaturesToWGS84(features, 27700)
      const coords = result.features[0].geometry as GeoJSON.Point

      expect(coords.coordinates[0]).toBeCloseTo(-0.076, 1)
      expect(coords.coordinates[1]).toBeCloseTo(51.508, 1)
    })

    it('transforms LineString geometry', () => {
      const features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [530000, 180000],
                [540000, 190000],
              ],
            },
          },
        ],
      }

      const result = transformFeaturesToWGS84(features, 27700)
      const coords = result.features[0].geometry as GeoJSON.LineString

      expect(coords.coordinates).toHaveLength(2)
      expect(coords.coordinates[0][0]).toBeCloseTo(-0.1, 0)
    })

    it('transforms Polygon geometry', () => {
      const features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [530000, 180000],
                  [540000, 180000],
                  [540000, 190000],
                  [530000, 190000],
                  [530000, 180000],
                ],
              ],
            },
          },
        ],
      }

      const result = transformFeaturesToWGS84(features, 27700)
      const coords = result.features[0].geometry as GeoJSON.Polygon

      expect(coords.coordinates[0]).toHaveLength(5)
    })

    it('preserves feature properties', () => {
      const features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test', value: 123 },
            geometry: {
              type: 'Point',
              coordinates: [530000, 180000],
            },
          },
        ],
      }

      const result = transformFeaturesToWGS84(features, 27700)
      expect(result.features[0].properties).toEqual({ name: 'Test', value: 123 })
    })
  })

  describe('transformBBoxToWGS84', () => {
    it('returns bbox as-is for WGS84', () => {
      const bbox: [number, number, number, number] = [-1, 50, 1, 52]
      const result = transformBBoxToWGS84(bbox, 4326)
      expect(result).toEqual(bbox)
    })

    it('transforms bbox from BNG to WGS84', () => {
      // Roughly central London area in BNG
      const bbox: [number, number, number, number] = [525000, 175000, 535000, 185000]
      const result = transformBBoxToWGS84(bbox, 27700)

      // Should produce a bbox around London in degrees
      expect(result[0]).toBeCloseTo(-0.2, 0) // min lon
      expect(result[1]).toBeCloseTo(51.4, 0) // min lat
      expect(result[2]).toBeCloseTo(-0.05, 0) // max lon
      expect(result[3]).toBeCloseTo(51.6, 0) // max lat
    })
  })

  describe('canTransform', () => {
    it('returns true for known EPSG codes', () => {
      expect(canTransform(4326)).toBe(true)
      expect(canTransform(27700)).toBe(true)
      expect(canTransform(32632)).toBe(true)
    })

    it('returns false for unknown EPSG codes', () => {
      expect(canTransform(99999)).toBe(false)
      expect(canTransform(0)).toBe(false)
    })
  })
})
