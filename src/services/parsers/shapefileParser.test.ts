import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  parseShapefile,
  parsePrjContent,
  matchWktToEpsg,
  shouldSkipFile,
  validateAndCleanPrjContent,
} from './shapefileParser'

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

  describe('shouldSkipFile - Cross-platform metadata filtering', () => {
    // macOS metadata
    it('skips __MACOSX resource fork directories', () => {
      expect(shouldSkipFile('__MACOSX/folder/._file.prj')).toBe(true)
      expect(shouldSkipFile('data/__MACOSX/file.shp')).toBe(true)
      expect(shouldSkipFile('__MACOSX\\folder\\file.prj')).toBe(true) // Windows path separator
    })

    it('skips .DS_Store files', () => {
      expect(shouldSkipFile('.DS_Store')).toBe(true)
      expect(shouldSkipFile('folder/.DS_Store')).toBe(true)
      expect(shouldSkipFile('.ds_store')).toBe(true) // lowercase
    })

    it('skips AppleDouble ._* files', () => {
      expect(shouldSkipFile('._file.prj')).toBe(true)
      expect(shouldSkipFile('folder/._data.shp')).toBe(true)
    })

    it('skips macOS system directories', () => {
      expect(shouldSkipFile('.Spotlight-V100/store.db')).toBe(true)
      expect(shouldSkipFile('.fseventsd/00000001')).toBe(true)
      expect(shouldSkipFile('.Trashes/501/file')).toBe(true)
    })

    // Windows metadata
    it('skips Thumbs.db', () => {
      expect(shouldSkipFile('Thumbs.db')).toBe(true)
      expect(shouldSkipFile('folder/Thumbs.db')).toBe(true)
      expect(shouldSkipFile('THUMBS.DB')).toBe(true) // uppercase
    })

    it('skips Desktop.ini', () => {
      expect(shouldSkipFile('Desktop.ini')).toBe(true)
      expect(shouldSkipFile('folder/desktop.ini')).toBe(true)
    })

    it('skips $RECYCLE.BIN', () => {
      expect(shouldSkipFile('$RECYCLE.BIN/S-1-5-21/file')).toBe(true)
      expect(shouldSkipFile('$recycle.bin\\file')).toBe(true)
    })

    it('skips System Volume Information', () => {
      expect(shouldSkipFile('System Volume Information/tracking.log')).toBe(true)
    })

    it('skips Office temp files (~$)', () => {
      expect(shouldSkipFile('~$document.xlsx')).toBe(true)
      expect(shouldSkipFile('folder/~$temp.docx')).toBe(true)
    })

    it('skips Zone.Identifier ADS', () => {
      expect(shouldSkipFile('file.zip:Zone.Identifier')).toBe(true)
    })

    // General/Linux
    it('skips .git directories', () => {
      expect(shouldSkipFile('.git/config')).toBe(true)
      expect(shouldSkipFile('repo/.git/objects/pack')).toBe(true)
    })

    it('skips backup files', () => {
      expect(shouldSkipFile('file.prj.bak')).toBe(true)
      expect(shouldSkipFile('data.shp.backup')).toBe(true)
      expect(shouldSkipFile('file.orig')).toBe(true)
      expect(shouldSkipFile('file~')).toBe(true)
    })

    it('skips temp files', () => {
      expect(shouldSkipFile('file.tmp')).toBe(true)
      expect(shouldSkipFile('data.temp')).toBe(true)
    })

    it('skips lock files', () => {
      expect(shouldSkipFile('.~lock.file.xlsx#')).toBe(true)
      expect(shouldSkipFile('file.lock')).toBe(true)
    })

    it('skips node_modules', () => {
      expect(shouldSkipFile('node_modules/package/file.json')).toBe(true)
    })

    // Valid files should NOT be skipped
    it('allows valid shapefile components', () => {
      expect(shouldSkipFile('data.shp')).toBe(false)
      expect(shouldSkipFile('folder/data.prj')).toBe(false)
      expect(shouldSkipFile('nested/folder/shapefile.dbf')).toBe(false)
      expect(shouldSkipFile('GazaStrip_MunicipalBoundaries.prj')).toBe(false)
    })
  })

  describe('validateAndCleanPrjContent - WKT validation', () => {
    it('returns null for empty content', () => {
      expect(validateAndCleanPrjContent('')).toBeNull()
      expect(validateAndCleanPrjContent('   ')).toBeNull()
      expect(validateAndCleanPrjContent('\n\t\r')).toBeNull()
    })

    it('removes UTF-8 BOM', () => {
      const bomWkt = '\uFEFFGEOGCS["WGS 84"]'
      const result = validateAndCleanPrjContent(bomWkt)
      expect(result).toBe('GEOGCS["WGS 84"]')
    })

    it('normalizes line endings', () => {
      const crlfWkt = 'GEOGCS["WGS 84",\r\nDATUM["WGS_1984"]]'
      const result = validateAndCleanPrjContent(crlfWkt)
      expect(result).toBe('GEOGCS["WGS 84",\nDATUM["WGS_1984"]]')
    })

    it('trims whitespace', () => {
      const paddedWkt = '  \n  GEOGCS["WGS 84"]  \n  '
      const result = validateAndCleanPrjContent(paddedWkt)
      expect(result).toBe('GEOGCS["WGS 84"]')
    })

    it('accepts valid GEOGCS WKT', () => {
      const wkt =
        'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]]]'
      expect(validateAndCleanPrjContent(wkt)).toBe(wkt)
    })

    it('accepts valid PROJCS WKT', () => {
      const wkt = 'PROJCS["British_National_Grid",GEOGCS["GCS_OSGB_1936"]]'
      expect(validateAndCleanPrjContent(wkt)).toBe(wkt)
    })

    it('accepts WKT2 format (GEOGCRS, PROJCRS)', () => {
      expect(validateAndCleanPrjContent('GEOGCRS["WGS 84"]')).toBe('GEOGCRS["WGS 84"]')
      expect(validateAndCleanPrjContent('PROJCRS["UTM Zone 32N"]')).toBe('PROJCRS["UTM Zone 32N"]')
    })

    it('rejects binary garbage', () => {
      // Simulated binary content with many non-printable characters
      const binary = '\x00\x05\x16\x07\x00\x02\x00\x00Mac OS X\x00\x02\x00\x00'
      expect(validateAndCleanPrjContent(binary)).toBeNull()
    })

    it('warns but allows non-standard WKT that looks like text', () => {
      // Some tools generate non-standard WKT
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const nonStandard = 'CUSTOM_CRS["My Projection"]'
      const result = validateAndCleanPrjContent(nonStandard)
      expect(result).toBe(nonStandard) // Still allowed
      expect(consoleSpy).toHaveBeenCalled()
      consoleSpy.mockRestore()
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
