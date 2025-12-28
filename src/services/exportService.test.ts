import { describe, it, expect } from 'vitest'
import { generateGeoJSONExport, getExportOptions } from './exportService'
import type { ParseResult } from '@/types'

describe('Export Service - GeoJSON Export', () => {
  describe('generateGeoJSONExport', () => {
    const mockFeatures: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { name: 'Test Point' },
          geometry: {
            type: 'Point',
            coordinates: [530000, 180000], // BNG coordinates
          },
        },
      ],
    }

    const mockResult: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'FOUND',
        epsg: 27700,
        evidence: ['CRS extracted from file'],
      },
      features: mockFeatures,
      bbox: [530000, 180000, 535000, 185000],
    }

    it('transforms features to WGS84 when source CRS is known', () => {
      const exported = generateGeoJSONExport(mockResult, 27700)

      expect(exported).toBeDefined()
      expect(exported!.type).toBe('FeatureCollection')
      expect(exported!.features.length).toBe(1)

      // Transformed coordinates should be in degree range
      const geometry = exported!.features[0].geometry
      if (geometry.type === 'Point') {
        expect(geometry.coordinates[0]).toBeGreaterThan(-1) // lon
        expect(geometry.coordinates[0]).toBeLessThan(1)
        expect(geometry.coordinates[1]).toBeGreaterThan(50) // lat
        expect(geometry.coordinates[1]).toBeLessThan(55)
      }
    })

    it('returns features as-is when source is already WGS84', () => {
      const wgs84Features: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [-0.12, 51.5],
            },
          },
        ],
      }

      const wgs84Result: ParseResult = {
        format: 'geojson',
        crs: { status: 'FOUND', epsg: 4326, evidence: [] },
        features: wgs84Features,
      }

      const exported = generateGeoJSONExport(wgs84Result, 4326)

      expect(exported!.features[0].geometry).toEqual(wgs84Features.features[0].geometry)
    })

    it('returns null when no features are available', () => {
      const noFeaturesResult: ParseResult = {
        format: 'geotiff',
        crs: { status: 'FOUND', epsg: 27700, evidence: [] },
      }

      const exported = generateGeoJSONExport(noFeaturesResult, 27700)

      expect(exported).toBeNull()
    })

    it('returns null when source EPSG is not provided', () => {
      const exported = generateGeoJSONExport(mockResult, undefined)

      expect(exported).toBeNull()
    })
  })

  describe('getExportOptions', () => {
    it('includes canDownloadGeoJSON when features are available and CRS is known', () => {
      const result: ParseResult = {
        format: 'geojson',
        crs: { status: 'FOUND', epsg: 27700, evidence: [] },
        features: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [0, 0] },
            },
          ],
        },
      }

      const options = getExportOptions(result)

      expect(options.canDownloadGeoJSON).toBe(true)
    })

    it('canDownloadGeoJSON is false when no features', () => {
      const result: ParseResult = {
        format: 'geotiff',
        crs: { status: 'FOUND', epsg: 27700, evidence: [] },
      }

      const options = getExportOptions(result)

      expect(options.canDownloadGeoJSON).toBe(false)
    })

    it('canDownloadGeoJSON is true when features and selected candidate', () => {
      const result: ParseResult = {
        format: 'geojson',
        crs: {
          status: 'GUESSED',
          candidates: [{ epsg: 27700, name: 'BNG', score: 80, evidence: [] }],
          evidence: [],
        },
        features: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'Point', coordinates: [0, 0] },
            },
          ],
        },
      }

      const options = getExportOptions(result, {
        epsg: 27700,
        name: 'BNG',
        score: 80,
        evidence: [],
      })

      expect(options.canDownloadGeoJSON).toBe(true)
    })
  })
})
