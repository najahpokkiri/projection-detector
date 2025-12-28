import { describe, it, expect } from 'vitest'
import { parseCSV, detectCoordinateColumns } from './csvParser'

describe('CSV Parser', () => {
  describe('detectCoordinateColumns', () => {
    it('detects lat/lon columns', () => {
      const headers = ['name', 'latitude', 'longitude', 'description']
      const result = detectCoordinateColumns(headers)

      expect(result).toEqual({ lat: 1, lon: 2 })
    })

    it('detects lat/lng columns', () => {
      const headers = ['id', 'lat', 'lng']
      const result = detectCoordinateColumns(headers)

      expect(result).toEqual({ lat: 1, lon: 2 })
    })

    it('detects y/x columns', () => {
      const headers = ['id', 'x', 'y', 'name']
      const result = detectCoordinateColumns(headers)

      expect(result).toEqual({ lat: 2, lon: 1 })
    })

    it('detects easting/northing columns', () => {
      const headers = ['id', 'easting', 'northing']
      const result = detectCoordinateColumns(headers)

      expect(result).toEqual({ lat: 2, lon: 1 })
    })

    it('returns null when no coordinate columns found', () => {
      const headers = ['name', 'description', 'value']
      const result = detectCoordinateColumns(headers)

      expect(result).toBeNull()
    })

    it('handles case-insensitive matching', () => {
      const headers = ['Name', 'LATITUDE', 'Longitude']
      const result = detectCoordinateColumns(headers)

      expect(result).toEqual({ lat: 1, lon: 2 })
    })
  })

  describe('parseCSV', () => {
    it('parses CSV with lat/lon columns', async () => {
      const csv = `name,latitude,longitude
London,-0.1246,51.5007
Paris,2.3522,48.8566`

      const result = await parseCSV(csv)

      expect(result.format).toBe('csv')
      expect(result.features).toBeDefined()
      expect(result.features!.features.length).toBe(2)
    })

    it('creates point features from coordinates', async () => {
      const csv = `name,lat,lon
Test,51.5,-0.1`

      const result = await parseCSV(csv)

      const feature = result.features!.features[0]
      expect(feature.geometry.type).toBe('Point')
      // CSV coordinates are lon, lat in GeoJSON
      expect((feature.geometry as GeoJSON.Point).coordinates).toEqual([-0.1, 51.5])
    })

    it('preserves properties from CSV columns', async () => {
      const csv = `name,description,lat,lon
Test,A test point,51.5,-0.1`

      const result = await parseCSV(csv)

      const feature = result.features!.features[0]
      expect(feature.properties).toEqual({
        name: 'Test',
        description: 'A test point',
      })
    })

    it('detects WGS84 for degree-like coordinates', async () => {
      const csv = `name,lat,lon
London,51.5,-0.1
Paris,48.8,2.35`

      const result = await parseCSV(csv)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })

    it('returns GUESSED for projected coordinates', async () => {
      const csv = `name,easting,northing
Point1,530000,180000
Point2,535000,185000`

      const result = await parseCSV(csv)

      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
    })

    it('throws error when no coordinate columns detected', async () => {
      const csv = `name,description
Test,No coordinates here`

      await expect(parseCSV(csv)).rejects.toThrow(/coordinate/i)
    })

    it('handles empty CSV', async () => {
      const csv = `name,lat,lon`

      const result = await parseCSV(csv)

      expect(result.features!.features.length).toBe(0)
      expect(result.crs.status).toBe('UNKNOWN')
    })

    it('skips rows with invalid coordinates', async () => {
      const csv = `name,lat,lon
Valid,51.5,-0.1
Invalid,not_a_number,also_not
Another,52.0,0.0`

      const result = await parseCSV(csv)

      expect(result.features!.features.length).toBe(2)
    })

    it('calculates bounding box', async () => {
      const csv = `name,lat,lon
London,51.5,-0.1
Paris,48.8,2.35`

      const result = await parseCSV(csv)

      expect(result.bbox).toBeDefined()
      expect(result.bbox![0]).toBeCloseTo(-0.1) // minX (lon)
      expect(result.bbox![1]).toBeCloseTo(48.8) // minY (lat)
      expect(result.bbox![2]).toBeCloseTo(2.35) // maxX (lon)
      expect(result.bbox![3]).toBeCloseTo(51.5) // maxY (lat)
    })

    it('includes row count in metadata', async () => {
      const csv = `name,lat,lon
London,51.5,-0.1
Paris,48.8,2.35
Berlin,52.5,13.4`

      const result = await parseCSV(csv)

      expect(result.metadata?.rowCount).toBe(3)
    })
  })
})
