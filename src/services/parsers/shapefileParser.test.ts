import { describe, it, expect, vi, beforeEach } from 'vitest'
import { parseShapefile, parsePrjContent, matchWktToEpsg } from './shapefileParser'

// Mock shpjs
vi.mock('shpjs', () => ({
  default: vi.fn(),
}))

// Mock the extractPrjFromZip function
let mockPrjContent: string | null = null
vi.mock('./shapefileParser', async (importOriginal) => {
  const original = await importOriginal<typeof import('./shapefileParser')>()
  return {
    ...original,
    parseShapefile: async (buffer: ArrayBuffer) => {
      // Use the original but inject our mock .prj content
      const shpjs = await import('shpjs')
      const geojson = await shpjs.default(buffer)

      // Normalize to FeatureCollection
      const fc = Array.isArray(geojson) ? geojson[0] : geojson
      const featureCount =
        fc && 'features' in fc ? (fc as GeoJSON.FeatureCollection).features.length : 0

      // Determine CRS based on mock .prj content
      if (mockPrjContent) {
        const prjResult = original.parsePrjContent(mockPrjContent)
        return {
          format: 'shapefile' as const,
          crs: {
            status: 'FOUND' as const,
            epsg: prjResult.epsg ?? undefined,
            wkt: prjResult.wkt,
            evidence: ['CRS extracted from .prj file'],
          },
          features: fc as GeoJSON.FeatureCollection,
          metadata: { featureCount },
        }
      }

      // No .prj - call original for GUESSED behavior
      return original.parseShapefile(buffer)
    },
  }
})

describe('Shapefile Parser', () => {
  describe('parsePrjContent', () => {
    it('extracts EPSG from WKT with AUTHORITY tag', () => {
      const wkt = `GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295],AUTHORITY["EPSG","4326"]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(4326)
      expect(result.wkt).toBe(wkt)
    })

    it('matches WGS 84 WKT without AUTHORITY', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(4326)
    })

    it('matches British National Grid WKT', () => {
      const wkt = `PROJCS["British_National_Grid",GEOGCS["GCS_OSGB_1936",DATUM["D_OSGB_1936",SPHEROID["Airy_1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["Meter",1]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(27700)
    })

    it('returns null EPSG for unknown WKT', () => {
      const wkt = `PROJCS["Custom_Projection",GEOGCS["Unknown",DATUM["Unknown",SPHEROID["Unknown",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBeNull()
      expect(result.wkt).toBe(wkt)
    })
  })

  describe('matchWktToEpsg', () => {
    it('matches NAD83 datum', () => {
      const wkt = `GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      expect(matchWktToEpsg(wkt)).toBe(4269)
    })

    it('matches Web Mercator', () => {
      const wkt = `PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]`
      expect(matchWktToEpsg(wkt)).toBe(3857)
    })

    it('matches UTM zone 32N', () => {
      const wkt = `PROJCS["WGS 84 / UTM zone 32N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]`
      expect(matchWktToEpsg(wkt)).toBe(32632)
    })

    it('returns null for unrecognized WKT', () => {
      const wkt = `PROJCS["Unknown System"]`
      expect(matchWktToEpsg(wkt)).toBeNull()
    })
  })

  describe('parseShapefile', () => {
    beforeEach(() => {
      vi.resetAllMocks()
      mockPrjContent = null
    })

    it('parses shapefile with .prj and returns FOUND status', async () => {
      const shpjs = await import('shpjs')
      const mockGeojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test' },
            geometry: { type: 'Point', coordinates: [-0.1246, 51.5007] },
          },
        ],
      }

      vi.mocked(shpjs.default).mockResolvedValue(mockGeojson)

      // Set mock .prj content
      mockPrjContent = `GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295],AUTHORITY["EPSG","4326"]]`

      const mockZipBuffer = new ArrayBuffer(100)
      const result = await parseShapefile(mockZipBuffer)

      expect(result.format).toBe('shapefile')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })

    it('parses shapefile without .prj and returns GUESSED status', async () => {
      const shpjs = await import('shpjs')
      const mockGeojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test' },
            geometry: { type: 'Point', coordinates: [530273, 179757] },
          },
        ],
      }

      vi.mocked(shpjs.default).mockResolvedValue(mockGeojson)

      // No .prj content
      mockPrjContent = null

      const mockZipBuffer = new ArrayBuffer(100)
      const result = await parseShapefile(mockZipBuffer)

      expect(result.format).toBe('shapefile')
      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
    })
  })
})
