import { describe, it, expect } from 'vitest'
import { parseGeoJSON } from './geojsonParser'

describe('GeoJSON Parser', () => {
  describe('parseGeoJSON', () => {
    it('parses valid GeoJSON and assumes WGS84 for degree coordinates', async () => {
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [-0.1246, 51.5007] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.format).toBe('geojson')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      expect(result.crs.evidence).toContain(
        'Coordinates in degree range, assuming WGS84 per RFC 7946'
      )
    })

    it('identifies projected coordinates and returns GUESSED status', async () => {
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [530273, 179757] },
          },
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [533600, 180200] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.format).toBe('geojson')
      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
      expect(result.crs.candidates!.length).toBeGreaterThan(0)
    })

    it('extracts bbox from features', async () => {
      const geojson = {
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
            geometry: { type: 'Point', coordinates: [10, 10] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.bbox).toEqual([0, 0, 10, 10])
    })

    it('includes features in result', async () => {
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test' },
            geometry: { type: 'Point', coordinates: [0, 0] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.features).toBeDefined()
      expect(result.features?.features).toHaveLength(1)
      expect(result.features?.features[0].properties?.name).toBe('Test')
    })

    it('handles GeoJSON with explicit CRS property (legacy)', async () => {
      const geojson = {
        type: 'FeatureCollection',
        crs: {
          type: 'name',
          properties: { name: 'urn:ogc:def:crs:EPSG::27700' },
        },
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [530273, 179757] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
      expect(result.crs.evidence).toContain('CRS specified in GeoJSON crs property')
    })

    it('handles empty FeatureCollection', async () => {
      const geojson = {
        type: 'FeatureCollection',
        features: [],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.format).toBe('geojson')
      expect(result.crs.status).toBe('UNKNOWN')
      expect(result.features?.features).toHaveLength(0)
    })

    it('throws on invalid JSON', async () => {
      await expect(parseGeoJSON('not valid json')).rejects.toThrow()
    })

    it('throws on non-GeoJSON object', async () => {
      await expect(parseGeoJSON('{"name": "not geojson"}')).rejects.toThrow('Invalid GeoJSON')
    })

    it('parses single Feature as well as FeatureCollection', async () => {
      const geojson = {
        type: 'Feature',
        properties: { name: 'Single' },
        geometry: { type: 'Point', coordinates: [1.5, 48.8] },
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.format).toBe('geojson')
      expect(result.features?.features).toHaveLength(1)
    })

    it('parses raw Geometry object', async () => {
      const geojson = {
        type: 'Point',
        coordinates: [1.5, 48.8],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.format).toBe('geojson')
      expect(result.features?.features).toHaveLength(1)
    })

    it('stores metadata from name property', async () => {
      const geojson = {
        type: 'FeatureCollection',
        name: 'My Dataset',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [0, 0] },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.metadata?.name).toBe('My Dataset')
    })
  })
})
