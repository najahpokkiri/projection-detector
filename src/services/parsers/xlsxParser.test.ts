import { describe, it, expect } from 'vitest'
import { parseXLSX, detectCoordinateColumns } from './xlsxParser'

describe('XLSX Parser', () => {
  describe('detectCoordinateColumns', () => {
    it('detects lat/lon columns', () => {
      const headers = ['name', 'latitude', 'longitude', 'value']
      const result = detectCoordinateColumns(headers)
      expect(result).toEqual({ lat: 1, lon: 2 })
    })

    it('detects x/y columns', () => {
      const headers = ['id', 'x', 'y']
      const result = detectCoordinateColumns(headers)
      expect(result).toEqual({ lat: 2, lon: 1 })
    })

    it('detects easting/northing columns', () => {
      const headers = ['easting', 'northing', 'elevation']
      const result = detectCoordinateColumns(headers)
      expect(result).toEqual({ lat: 1, lon: 0 })
    })

    it('returns null when no coordinate columns found', () => {
      const headers = ['name', 'value', 'category']
      const result = detectCoordinateColumns(headers)
      expect(result).toBeNull()
    })

    it('handles case-insensitive headers', () => {
      const headers = ['Name', 'LATITUDE', 'Longitude']
      const result = detectCoordinateColumns(headers)
      expect(result).toEqual({ lat: 1, lon: 2 })
    })
  })

  describe('parseXLSX', () => {
    it('parses XLSX buffer with coordinate data', async () => {
      // Create a simple XLSX-like structure for testing
      const mockData = createMockXLSX([
        ['latitude', 'longitude', 'name'],
        [51.5074, -0.1278, 'London'],
        [48.8566, 2.3522, 'Paris'],
      ])

      const result = await parseXLSX(mockData)

      expect(result.format).toBe('xlsx')
      expect(result.features).toBeDefined()
      expect(result.features!.features).toHaveLength(2)
      const geometry = result.features!.features[0].geometry as GeoJSON.Point
      expect(geometry.coordinates).toEqual([-0.1278, 51.5074])
    })

    it('detects WGS84 for degree coordinates', async () => {
      const mockData = createMockXLSX([
        ['lat', 'lon'],
        [51.5074, -0.1278],
        [48.8566, 2.3522],
      ])

      const result = await parseXLSX(mockData)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })

    it('handles projected coordinates', async () => {
      const mockData = createMockXLSX([
        ['x', 'y'],
        [530048, 181583],
        [532000, 182500],
      ])

      const result = await parseXLSX(mockData)

      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
      expect(result.crs.candidates!.length).toBeGreaterThan(0)
    })

    it('throws error when no coordinate columns found', async () => {
      const mockData = createMockXLSX([
        ['name', 'value'],
        ['Item1', 100],
        ['Item2', 200],
      ])

      await expect(parseXLSX(mockData)).rejects.toThrow(/coordinate columns/)
    })

    it('includes properties from other columns', async () => {
      const mockData = createMockXLSX([
        ['name', 'latitude', 'longitude', 'category'],
        ['Hospital A', 51.5074, -0.1278, 'Medical'],
      ])

      const result = await parseXLSX(mockData)

      expect(result.features).toBeDefined()
      expect(result.features!.features[0].properties).toEqual({
        name: 'Hospital A',
        category: 'Medical',
      })
    })

    it('calculates bounding box', async () => {
      const mockData = createMockXLSX([
        ['lat', 'lon'],
        [50, -1],
        [52, 1],
      ])

      const result = await parseXLSX(mockData)

      expect(result.bbox).toEqual([-1, 50, 1, 52])
    })

    it('skips rows with invalid coordinates', async () => {
      const mockData = createMockXLSX([
        ['lat', 'lon'],
        [51.5074, -0.1278],
        ['invalid', 'data'],
        [48.8566, 2.3522],
      ])

      const result = await parseXLSX(mockData)

      expect(result.features).toBeDefined()
      expect(result.features!.features).toHaveLength(2)
    })

    it('includes metadata with row count and columns', async () => {
      const mockData = createMockXLSX([
        ['latitude', 'longitude', 'name'],
        [51.5074, -0.1278, 'London'],
      ])

      const result = await parseXLSX(mockData)

      expect(result.metadata).toEqual({
        rowCount: 1,
        columns: ['latitude', 'longitude', 'name'],
      })
    })
  })
})

/**
 * Helper to create mock XLSX data using the xlsx library
 */
function createMockXLSX(data: (string | number)[][]): ArrayBuffer {
  // We need to import xlsx to create test data
  // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
  const XLSX = require('xlsx')

  const worksheet = XLSX.utils.aoa_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Sheet1')

  // XLSX.write with type: 'array' returns an ArrayBuffer directly
  const arrayBuffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  return arrayBuffer
}
