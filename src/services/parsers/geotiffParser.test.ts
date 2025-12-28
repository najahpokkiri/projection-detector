import { describe, it, expect, vi, beforeEach } from 'vitest'
import { parseGeoTiff, extractGeoKeyInfo } from './geotiffParser'

// Mock geotiff library
vi.mock('geotiff', () => ({
  fromArrayBuffer: vi.fn(),
}))

describe('GeoTIFF Parser', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  describe('parseGeoTiff', () => {
    it('extracts CRS from GeoTIFF with GTModelTypeGeoKey = 1 (projected)', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [0, 0, 700000, 1300000],
        getResolution: () => [1, -1],
        getWidth: () => 1000,
        getHeight: () => 1000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1, // Projected
          GTRasterTypeGeoKey: 1, // PixelIsArea
          ProjectedCSTypeGeoKey: 27700, // British National Grid
          ProjLinearUnitsGeoKey: 9001, // Meters
        }),
        getFileDirectory: () => ({
          ImageWidth: 1000,
          ImageLength: 1000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.format).toBe('geotiff')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
    })

    it('extracts CRS from GeoTIFF with GTModelTypeGeoKey = 2 (geographic)', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [-180, -90, 180, 90],
        getResolution: () => [0.1, -0.1],
        getWidth: () => 3600,
        getHeight: () => 1800,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 2, // Geographic
          GTRasterTypeGeoKey: 1, // PixelIsArea
          GeographicTypeGeoKey: 4326, // WGS84
          GeogAngularUnitsGeoKey: 9102, // Degrees
        }),
        getFileDirectory: () => ({
          ImageWidth: 3600,
          ImageLength: 1800,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.format).toBe('geotiff')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })

    it('returns UNKNOWN status when no GeoKeys present', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [0, 0, 1000, 1000],
        getResolution: () => [1, -1],
        getWidth: () => 1000,
        getHeight: () => 1000,
        getGeoKeys: () => ({}),
        getFileDirectory: () => ({
          ImageWidth: 1000,
          ImageLength: 1000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.format).toBe('geotiff')
      expect(result.crs.status).toBe('UNKNOWN')
    })

    it('extracts bbox and resolution metadata', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [100, 200, 300, 400],
        getResolution: () => [10, -10],
        getWidth: () => 20,
        getHeight: () => 20,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1,
          ProjectedCSTypeGeoKey: 32632,
        }),
        getFileDirectory: () => ({
          ImageWidth: 20,
          ImageLength: 20,
          BitsPerSample: [8, 8, 8],
          SamplesPerPixel: 3,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.bbox).toEqual([100, 200, 300, 400])
      expect(result.metadata?.resolution).toEqual([10, -10])
      expect(result.metadata?.width).toBe(20)
      expect(result.metadata?.height).toBe(20)
    })

    it('handles UTM zones correctly', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [500000, 5000000, 600000, 5100000],
        getResolution: () => [10, -10],
        getWidth: () => 10000,
        getHeight: () => 10000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1,
          ProjectedCSTypeGeoKey: 32633, // UTM zone 33N
        }),
        getFileDirectory: () => ({
          ImageWidth: 10000,
          ImageLength: 10000,
          BitsPerSample: [16],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.epsg).toBe(32633)
      expect(result.crs.status).toBe('FOUND')
    })
  })

  describe('extractGeoKeyInfo', () => {
    it('extracts projected CRS info', () => {
      const geoKeys = {
        GTModelTypeGeoKey: 1,
        ProjectedCSTypeGeoKey: 27700,
        ProjLinearUnitsGeoKey: 9001,
      }

      const info = extractGeoKeyInfo(geoKeys)

      expect(info.modelType).toBe('projected')
      expect(info.epsg).toBe(27700)
      expect(info.unit).toBe('metre')
    })

    it('extracts geographic CRS info', () => {
      const geoKeys = {
        GTModelTypeGeoKey: 2,
        GeographicTypeGeoKey: 4326,
        GeogAngularUnitsGeoKey: 9102,
      }

      const info = extractGeoKeyInfo(geoKeys)

      expect(info.modelType).toBe('geographic')
      expect(info.epsg).toBe(4326)
      expect(info.unit).toBe('degree')
    })

    it('handles user-defined CRS', () => {
      const geoKeys = {
        GTModelTypeGeoKey: 1,
        ProjectedCSTypeGeoKey: 32767, // User-defined
        GTCitationGeoKey: 'Custom Projection',
      }

      const info = extractGeoKeyInfo(geoKeys)

      expect(info.modelType).toBe('projected')
      expect(info.epsg).toBeUndefined()
      expect(info.citation).toBe('Custom Projection')
    })
  })

  describe('User-defined CRS citation parsing', () => {
    it('extracts EPSG from WKT citation containing AUTHORITY tag', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [0, 0, 700000, 1300000],
        getResolution: () => [1, -1],
        getWidth: () => 1000,
        getHeight: () => 1000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1, // Projected
          ProjectedCSTypeGeoKey: 32767, // User-defined
          PCSCitationGeoKey:
            'PROJCS["OSGB 1936 / British National Grid",AUTHORITY["EPSG","27700"]]',
        }),
        getFileDirectory: () => ({
          ImageWidth: 1000,
          ImageLength: 1000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
      expect(result.crs.evidence).toContainEqual(expect.stringMatching(/citation/i))
    })

    it('extracts EPSG from citation containing WKT with known projection name', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [0, 0, 700000, 1300000],
        getResolution: () => [1, -1],
        getWidth: () => 1000,
        getHeight: () => 1000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1, // Projected
          ProjectedCSTypeGeoKey: 32767, // User-defined
          PCSCitationGeoKey:
            'PROJCS["British_National_Grid",GEOGCS["GCS_OSGB_1936",DATUM["D_OSGB_1936"]]]',
        }),
        getFileDirectory: () => ({
          ImageWidth: 1000,
          ImageLength: 1000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
    })

    it('extracts WGS84 UTM zone from citation', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [500000, 5000000, 600000, 5100000],
        getResolution: () => [10, -10],
        getWidth: () => 10000,
        getHeight: () => 10000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1, // Projected
          ProjectedCSTypeGeoKey: 32767, // User-defined
          GTCitationGeoKey: 'WGS 84 / UTM Zone 32N',
        }),
        getFileDirectory: () => ({
          ImageWidth: 10000,
          ImageLength: 10000,
          BitsPerSample: [16],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(32632)
    })

    it('returns UNKNOWN when citation cannot be parsed to EPSG', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [0, 0, 1000, 1000],
        getResolution: () => [1, -1],
        getWidth: () => 1000,
        getHeight: () => 1000,
        getGeoKeys: () => ({
          GTModelTypeGeoKey: 1, // Projected
          ProjectedCSTypeGeoKey: 32767, // User-defined
          GTCitationGeoKey: 'Some Unknown Custom Projection',
        }),
        getFileDirectory: () => ({
          ImageWidth: 1000,
          ImageLength: 1000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('UNKNOWN')
      expect(result.crs.evidence).toContainEqual(
        expect.stringMatching(/citation|could not|user.*defined/i)
      )
    })
  })

  describe('Bbox-based CRS detection for files without GeoKeys', () => {
    it('returns GUESSED status with candidates when no GeoKeys but bbox looks like meters', async () => {
      const geotiff = await import('geotiff')

      // Gaza-like coordinates in projected CRS (Israel Transverse Mercator or similar)
      const mockImage = {
        getBoundingBox: () => [3110500, 3786800, 3137900, 3830000],
        getResolution: () => [100, -100],
        getWidth: () => 274,
        getHeight: () => 432,
        getGeoKeys: () => ({}), // No GeoKeys
        getFileDirectory: () => ({
          ImageWidth: 274,
          ImageLength: 432,
          BitsPerSample: [32],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
      expect(result.crs.candidates!.length).toBeGreaterThan(0)
      expect(result.crs.evidence).toContainEqual(
        expect.stringMatching(/coordinates.*projected|meters/i)
      )
    })

    it('returns FOUND with WGS84 when bbox looks like degrees', async () => {
      const geotiff = await import('geotiff')

      // Typical WGS84 bbox
      const mockImage = {
        getBoundingBox: () => [34.2, 31.2, 35.5, 32.5],
        getResolution: () => [0.01, -0.01],
        getWidth: () => 130,
        getHeight: () => 130,
        getGeoKeys: () => ({}), // No GeoKeys
        getFileDirectory: () => ({
          ImageWidth: 130,
          ImageLength: 130,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      expect(result.crs.evidence).toContainEqual(expect.stringMatching(/degrees|WGS84|geographic/i))
    })

    it('generates CRS candidates based on bbox coordinate ranges', async () => {
      const geotiff = await import('geotiff')

      // British National Grid-like coordinates
      const mockImage = {
        getBoundingBox: () => [400000, 100000, 450000, 150000],
        getResolution: () => [10, -10],
        getWidth: () => 5000,
        getHeight: () => 5000,
        getGeoKeys: () => ({}), // No GeoKeys
        getFileDirectory: () => ({
          ImageWidth: 5000,
          ImageLength: 5000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
      // Should have British National Grid as a candidate
      const bngCandidate = result.crs.candidates!.find((c) => c.epsg === 27700)
      expect(bngCandidate).toBeDefined()
    })

    it('includes bbox info in evidence', async () => {
      const geotiff = await import('geotiff')

      const mockImage = {
        getBoundingBox: () => [500000, 5500000, 600000, 5600000],
        getResolution: () => [10, -10],
        getWidth: () => 10000,
        getHeight: () => 10000,
        getGeoKeys: () => ({}),
        getFileDirectory: () => ({
          ImageWidth: 10000,
          ImageLength: 10000,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        }),
      }

      const mockTiff = {
        getImage: vi.fn().mockResolvedValue(mockImage),
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)

      const result = await parseGeoTiff(new ArrayBuffer(100))

      expect(result.crs.evidence).toContainEqual(expect.stringMatching(/bounding box/i))
    })
  })
})
