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

    describe('CRS84 Recognition', () => {
      it('recognizes CRS84 URN format and returns axis order info', async () => {
        const geojson = {
          type: 'FeatureCollection',
          crs: {
            type: 'name',
            properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' },
          },
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [-0.12, 51.5] },
            },
          ],
        }

        const result = await parseGeoJSON(JSON.stringify(geojson))

        expect(result.crs.status).toBe('FOUND')
        expect(result.crs.epsg).toBe(4326) // CRS84 is equivalent to EPSG:4326
        expect(result.crs.axisOrder).toBe('lon,lat')
        expect(result.crs.evidence).toContain('CRS84 detected (lon/lat axis order)')
      })

      it('marks EPSG:4326 with lat,lon axis order', async () => {
        const geojson = {
          type: 'FeatureCollection',
          crs: {
            type: 'name',
            properties: { name: 'urn:ogc:def:crs:EPSG::4326' },
          },
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [51.5, -0.12] },
            },
          ],
        }

        const result = await parseGeoJSON(JSON.stringify(geojson))

        expect(result.crs.status).toBe('FOUND')
        expect(result.crs.epsg).toBe(4326)
        expect(result.crs.axisOrder).toBe('lat,lon')
      })

      it('handles CRS:84 short format', async () => {
        const geojson = {
          type: 'FeatureCollection',
          crs: {
            type: 'name',
            properties: { name: 'CRS:84' },
          },
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [-0.12, 51.5] },
            },
          ],
        }

        const result = await parseGeoJSON(JSON.stringify(geojson))

        expect(result.crs.status).toBe('FOUND')
        expect(result.crs.epsg).toBe(4326)
        expect(result.crs.axisOrder).toBe('lon,lat')
      })
    })

    describe('Axis Order Detection', () => {
      it('warns about potentially swapped coordinates when X looks like latitude', async () => {
        const geojson = {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [51.5, -0.12] }, // lat, lon (swapped)
            },
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [48.85, 2.35] }, // Paris lat, lon
            },
          ],
        }

        const result = await parseGeoJSON(JSON.stringify(geojson))

        expect(result.crs.status).toBe('FOUND')
        expect(result.crs.axisOrderWarning).toBe(true)
        expect(result.crs.evidence).toContainEqual(
          expect.stringMatching(/axis.*swap|coordinates.*appear.*lat.*lon/i)
        )
      })

      it('does not warn when coordinates are in standard lon,lat order', async () => {
        const geojson = {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [-0.12, 51.5] }, // lon, lat (correct)
            },
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [2.35, 48.85] }, // Paris lon, lat
            },
          ],
        }

        const result = await parseGeoJSON(JSON.stringify(geojson))

        expect(result.crs.status).toBe('FOUND')
        expect(result.crs.axisOrderWarning).toBeFalsy()
      })
    })
  })
})
