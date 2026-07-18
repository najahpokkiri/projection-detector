import { describe, it, expect, vi, beforeEach } from 'vitest'
import { parseGeoTiff, extractGeoKeyInfo } from './geotiffParser'

// Mock geotiff library
vi.mock('geotiff', () => ({
  fromArrayBuffer: vi.fn(),
}))

async function parseInspectionMock(
  fileDirectory: Record<string, unknown>,
  geoKeys: Record<string, unknown> = { GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 3857 },
  imageOverrides: Record<string, unknown> = {}
) {
  const geotiff = await import('geotiff')
  const mockImage = {
    getBoundingBox: () => [0, 0, 160, 160],
    getResolution: () => [10, -10],
    getWidth: () => fileDirectory.ImageWidth ?? 16,
    getHeight: () => fileDirectory.ImageLength ?? 16,
    getGeoKeys: () => geoKeys,
    getFileDirectory: () => fileDirectory,
    ...imageOverrides,
  }
  const mockTiff = { getImage: vi.fn().mockResolvedValue(mockImage) }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue(mockTiff as any)
  return parseGeoTiff(new ArrayBuffer(100))
}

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

    it('exposes dimensions, extent, transform, tiling, overviews, and compression for a known CRS', async () => {
      const result = await parseInspectionMock(
        {
          ImageWidth: 16,
          ImageLength: 16,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
          PhotometricInterpretation: 1,
          ModelTiepoint: [0, 0, 0, 100, 200, 0],
          ModelPixelScale: [10, 10, 0],
          TileWidth: 16,
          TileLength: 16,
          SubIFDs: [1, 2],
          Compression: 8,
        },
        { GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 3857 },
        { isTiled: true, getGDALNoData: () => null }
      )

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(3857)
      expect(result.metadata?.dimensions).toEqual([16, 16])
      expect(result.metadata?.extent).toEqual([0, 0, 160, 160])
      expect(result.metadata?.geotransform).toEqual([100, 10, 0, 200, 0, -10])
      expect(result.metadata?.tiled).toBe(true)
      expect(result.metadata?.overviewCount).toBe(2)
      expect(result.metadata?.compression).toBe('DEFLATE')
    })

    it('keeps unavailable inspection facts nullable when CRS GeoKeys and affine tags are absent', async () => {
      const result = await parseInspectionMock(
        {
          ImageWidth: 2,
          ImageLength: 2,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        },
        {}
      )

      expect(result.crs.status).toBe('UNKNOWN')
      expect(result.metadata?.geotransform).toBeNull()
      expect(result.metadata?.overviewCount).toBeNull()
      expect(result.metadata?.compression).toBeNull()
      expect(result.metadata?.tiled).toBeNull()
      expect(result.metadata?.nodata).toBeNull()
      expect(result.metadata?.palette).toBeNull()
    })

    it('describes a multiband continuous raster without inventing nodata', async () => {
      const result = await parseInspectionMock(
        {
          ImageWidth: 8,
          ImageLength: 8,
          BitsPerSample: [16, 16, 16],
          SampleFormat: [1, 1, 1],
          SamplesPerPixel: 3,
          PhotometricInterpretation: 2,
          Compression: 5,
          TileWidth: 8,
          TileLength: 8,
        },
        { GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 3857 },
        { isTiled: true, getGDALNoData: () => null }
      )

      expect(result.metadata?.bands).toEqual([
        { index: 1, dataType: 'UInt16', nodata: null, colorInterpretation: 'Red' },
        { index: 2, dataType: 'UInt16', nodata: null, colorInterpretation: 'Green' },
        { index: 3, dataType: 'UInt16', nodata: null, colorInterpretation: 'Blue' },
      ])
      expect(result.metadata?.palette).toBe(false)
      expect(result.metadata?.compression).toBe('LZW')
    })

    it('reports palette, nodata, and an explicit dataset mask', async () => {
      const result = await parseInspectionMock(
        {
          ImageWidth: 4,
          ImageLength: 3,
          BitsPerSample: [8],
          SampleFormat: [1],
          SamplesPerPixel: 1,
          PhotometricInterpretation: 3,
          ColorMap: [0, 1, 2],
          NewSubfileType: 4,
          Compression: 8,
        },
        { GTModelTypeGeoKey: 2, GeographicTypeGeoKey: 4326 },
        { getGDALNoData: () => 255 }
      )

      expect(result.crs.epsg).toBe(4326)
      expect(result.metadata?.bands).toEqual([
        { index: 1, dataType: 'Byte', nodata: 255, colorInterpretation: 'Palette' },
      ])
      expect(result.metadata?.palette).toBe(true)
      expect(result.metadata?.mask).toBe('per_dataset')
    })

    it('describes float elevation and categorical rasters using sample format and palette tags', async () => {
      const elevation = await parseInspectionMock(
        {
          ImageWidth: 5,
          ImageLength: 5,
          BitsPerSample: [32],
          SampleFormat: [3],
          SamplesPerPixel: 1,
          PhotometricInterpretation: 1,
          Compression: 34887,
        },
        { GTModelTypeGeoKey: 2, GeographicTypeGeoKey: 4326 },
        { getGDALNoData: () => -9999 }
      )
      expect(elevation.metadata?.bands).toEqual([
        { index: 1, dataType: 'Float32', nodata: -9999, colorInterpretation: 'Gray' },
      ])
      expect(elevation.metadata?.compression).toBe('LERC')

      const categorical = await parseInspectionMock(
        {
          ImageWidth: 6,
          ImageLength: 6,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
          PhotometricInterpretation: 3,
          ColorMap: [0, 1, 2],
        },
        { GTModelTypeGeoKey: 1, ProjectedCSTypeGeoKey: 32633 },
        { getGDALNoData: () => 0 }
      )
      expect(categorical.metadata?.bands).toEqual([
        { index: 1, dataType: 'Byte', nodata: 0, colorInterpretation: 'Palette' },
      ])
    })

    it('preserves user-facing malformed GeoTIFF errors', async () => {
      const geotiff = await import('geotiff')
      vi.mocked(geotiff.fromArrayBuffer).mockRejectedValueOnce(new Error('Not a TIFF file'))
      await expect(parseGeoTiff(new ArrayBuffer(10))).rejects.toThrow(
        'This file is not a valid TIFF/GeoTIFF. Please ensure you are uploading a GeoTIFF file.'
      )

      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValueOnce({
        getImage: vi.fn().mockRejectedValue(new Error('Offset is outside the bounds')),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)
      await expect(parseGeoTiff(new ArrayBuffer(10))).rejects.toThrow(
        'Invalid GeoTIFF structure. The file may be corrupted or use an unsupported format.'
      )
    })

    it('denies raster-bomb dimensions before requesting spatial metadata', async () => {
      const geotiff = await import('geotiff')
      const getBoundingBox = vi.fn(() => [0, 0, 1, 1])
      vi.mocked(geotiff.fromArrayBuffer).mockResolvedValue({
        getImage: vi.fn().mockResolvedValue({
          getBoundingBox,
          getResolution: () => [1, -1],
          getWidth: () => 32_769,
          getHeight: () => 1,
          getGeoKeys: () => ({}),
          getFileDirectory: () => ({ ImageWidth: 32_769, ImageLength: 1, BitsPerSample: [8], SamplesPerPixel: 1 }),
        }),
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any)

      await expect(parseGeoTiff(new ArrayBuffer(100))).rejects.toThrow(
        'GeoTIFF inspection denied: raster dimensions exceed the inspection limit.'
      )
      expect(getBoundingBox).not.toHaveBeenCalled()
    })

    it('denies declared raster resources and excessive band counts', async () => {
      await expect(
        parseInspectionMock({
          ImageWidth: 32_768,
          ImageLength: 16_385,
          BitsPerSample: [8],
          SamplesPerPixel: 1,
        })
      ).rejects.toThrow('GeoTIFF inspection denied: raster pixel count exceeds the inspection limit.')

      await expect(
        parseInspectionMock({
          ImageWidth: 16,
          ImageLength: 16,
          BitsPerSample: Array(17).fill(8),
          SamplesPerPixel: 17,
        })
      ).rejects.toThrow('GeoTIFF inspection denied: band count exceeds the inspection limit.')
    })

    it('accounts for repeated sample precision and denies malformed declarations', async () => {
      await expect(
        parseInspectionMock({
          ImageWidth: 20_000,
          ImageLength: 10_000,
          BitsPerSample: [8],
          SamplesPerPixel: 3,
        })
      ).rejects.toThrow('GeoTIFF inspection denied: declared raster resources exceed the inspection limit.')

      for (const BitsPerSample of [[0], [65], [8, 8], [8, Number.NaN, 8]]) {
        await expect(
          parseInspectionMock({
            ImageWidth: 16,
            ImageLength: 16,
            BitsPerSample,
            SamplesPerPixel: 3,
          })
        ).rejects.toThrow('GeoTIFF inspection denied: invalid sample precision metadata.')
      }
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
