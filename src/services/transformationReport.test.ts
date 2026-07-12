import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  generateTransformationReport,
  extractTransformationParameters,
  generateTransformationReportHtml,
} from './transformationReport'
import type { CRSResult, ParseResult } from '@/types'

const WGS84_CRS: CRSResult = {
  status: 'FOUND',
  epsg: 4326,
  wkt: 'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]',
  proj4: '+proj=longlat +datum=WGS84 +no_defs +type=crs',
  evidence: ['Coordinates in degree range'],
}

const BNG_CRS: CRSResult = {
  status: 'FOUND',
  epsg: 27700,
  wkt: 'PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["OSGB_1936",SPHEROID["Airy 1830",6377563.396,299.3249646],TOWGS84[446.448,-125.157,542.06,0.15,0.247,0.842,-20.489]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1]]',
  proj4:
    '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs +type=crs',
  evidence: ['CRS extracted from .prj file'],
}

describe('transformationReport', () => {
  describe('extractTransformationParameters', () => {
    it('extracts TOWGS84 params (7-parameter)', () => {
      const wkt =
        'PROJCS["Test",GEOGCS["GCS",DATUM["D",SPHEROID["S",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],TOWGS84[446.448,-125.157,542.06,0.15,0.247,0.842,-20.489],PROJECTION["Transverse_Mercator"],UNIT["metre",1]]'
      const params = extractTransformationParameters(wkt)
      expect(params.towgs84).toEqual([446.448, -125.157, 542.06, 0.15, 0.247, 0.842, -20.489])
    })

    it('extracts projection method and parameters', () => {
      const params = extractTransformationParameters(BNG_CRS.wkt!)
      expect(params.projectionMethod).toBe('Transverse_Mercator')
      expect(params.centralMeridian).toBe(-2)
      expect(params.latitudeOfOrigin).toBe(49)
      expect(params.scaleFactor).toBeCloseTo(0.9996012717, 8)
      expect(params.falseEasting).toBe(400000)
      expect(params.falseNorthing).toBe(-100000)
    })

    it('extracts spheroid, datum, prime meridian and unit', () => {
      const params = extractTransformationParameters(BNG_CRS.wkt!)
      expect(params.spheroid).toEqual({
        name: 'Airy 1830',
        semiMajorAxis: 6377563.396,
        inverseFlattening: 299.3249646,
      })
      expect(params.datum).toBe('OSGB_1936')
      expect(params.primeMeridian).toBe('Greenwich')
      expect(params.unit).toBe('metre')
    })

    it('extracts standard parallels for conic projections', () => {
      const wkt =
        'PROJCS["Lambert",GEOGCS["GCS",DATUM["D",SPHEROID["S",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["standard_parallel_1",49],PARAMETER["standard_parallel_2",44],UNIT["metre",1]]'
      const params = extractTransformationParameters(wkt)
      expect(params.standardParallels).toEqual([49, 44])
      expect(params.projectionMethod).toBe('Lambert_Conformal_Conic_2SP')
    })

    it('returns all-null fields for empty WKT', () => {
      const params = extractTransformationParameters(null)
      expect(params.towgs84).toBeNull()
      expect(params.projectionMethod).toBeNull()
      expect(params.centralMeridian).toBeNull()
      expect(params.spheroid).toBeNull()
      expect(params.standardParallels).toEqual([])
    })

    it('handles WKT2 (GEOGCRS/PROJCRS) keywords', () => {
      const wkt2 =
        'PROJCRS["WGS 84 / UTM zone 33N",BASEGEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0]],CONVERSION["UTM zone 33N",METHOD["Transverse Mercator",ID["EPSG",9807]],PARAMETER["Latitude of natural origin",0,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Longitude of natural origin",15,ANGLEUNIT["degree",0.0174532925199433]],PARAMETER["Scale factor at natural origin",0.9996,SCALEUNIT["unity",1]],PARAMETER["False easting",500000,LENGTHUNIT["metre",1]],PARAMETER["False northing",0,LENGTHUNIT["metre",1]]],CS[Cartesian,2],AXIS["easting",east],AXIS["northing",north],LENGTHUNIT["metre",1]]'
      const params = extractTransformationParameters(wkt2)
      expect(params.projectionMethod).toBe('Transverse Mercator')
      expect(params.centralMeridian).toBe(15)
      expect(params.latitudeOfOrigin).toBe(0)
      expect(params.scaleFactor).toBeCloseTo(0.9996, 4)
      expect(params.falseEasting).toBe(500000)
      expect(params.unit).toBe('metre')
    })
  })

  describe('generateTransformationReport', () => {
    beforeEach(() => {
      vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-01-01T00:00:00.000Z')
    })

    it('reports the detected CRS with EPSG, name, WKT, and PROJ4', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.detectedCRS.epsg).toBe(27700)
      expect(report.detectedCRS.name).toContain('British National Grid')
      expect(report.detectedCRS.wkt).toBe(BNG_CRS.wkt)
      expect(report.detectedCRS.proj4).toBe(BNG_CRS.proj4)
    })

    it('includes the WGS 84 equivalent', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.wgs84Equivalent.epsg).toBe(4326)
      expect(report.wgs84Equivalent.name).toBe('WGS 84')
      expect(report.wgs84Equivalent.wkt).toContain('GEOGCS')
      expect(report.wgs84Equivalent.proj4).toContain('longlat')
    })

    it('marks WGS 84 as same when detected CRS is EPSG:4326', () => {
      const report = generateTransformationReport(WGS84_CRS)
      expect(report.isSameAsWgs84).toBe(true)
    })

    it('marks WGS 84 as different when detected CRS is projected', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.isSameAsWgs84).toBe(false)
    })

    it('extracts transformation parameters from the WKT', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.transformationParameters.projectionMethod).toBe('Transverse_Mercator')
      expect(report.transformationParameters.centralMeridian).toBe(-2)
      expect(report.transformationParameters.towgs84).toEqual([
        446.448, -125.157, 542.06, 0.15, 0.247, 0.842, -20.489,
      ])
    })

    it('produces a coordinate sample from the file bbox', () => {
      const parseResult: ParseResult = {
        format: 'geojson',
        crs: BNG_CRS,
        bbox: [530000, 180000, 535000, 185000],
      }
      const report = generateTransformationReport(BNG_CRS, { parseResult })
      expect(report.coordinateSample).not.toBeNull()
      // Centroid of bbox = (532500, 182500)
      expect(report.coordinateSample!.source.x).toBeCloseTo(532500, 0)
      expect(report.coordinateSample!.source.y).toBeCloseTo(182500, 0)
      expect(report.coordinateSample!.source.epsg).toBe(27700)
      expect(report.coordinateSample!.target.epsg).toBe(4326)
      // Transformed to WGS84 — should be roughly London area
      expect(report.coordinateSample!.target.lon).toBeGreaterThan(-1)
      expect(report.coordinateSample!.target.lon).toBeLessThan(1)
      expect(report.coordinateSample!.target.lat).toBeGreaterThan(51)
      expect(report.coordinateSample!.target.lat).toBeLessThan(52)
    })

    it('uses CRS bounds centroid when no parseResult is provided', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.coordinateSample).not.toBeNull()
      expect(report.coordinateSample!.source.epsg).toBe(27700)
    })

    it('produces identical before/after when detected CRS is WGS 84', () => {
      const parseResult: ParseResult = {
        format: 'geojson',
        crs: WGS84_CRS,
        bbox: [-0.12, 51.5, -0.1, 51.51],
      }
      const report = generateTransformationReport(WGS84_CRS, { parseResult })
      expect(report.coordinateSample).not.toBeNull()
      expect(report.coordinateSample!.source.x).toBeCloseTo(-0.11, 5)
      expect(report.coordinateSample!.source.y).toBeCloseTo(51.505, 5)
      expect(report.coordinateSample!.target.lon).toBeCloseTo(-0.11, 5)
      expect(report.coordinateSample!.target.lat).toBeCloseTo(51.505, 5)
      expect(report.coordinateSample!.note).toContain('no transformation')
    })

    it('includes source format and file name when provided', () => {
      const report = generateTransformationReport(BNG_CRS, {
        fileName: 'streets.gpkg',
        parseResult: {
          format: 'geopackage',
          crs: BNG_CRS,
        },
      })
      expect(report.fileName).toBe('streets.gpkg')
      expect(report.sourceFormat).toBe('geopackage')
    })

    it('returns null coordinate sample when no EPSG is available', () => {
      const unknown: CRSResult = {
        status: 'UNKNOWN',
        evidence: ['Could not determine CRS'],
      }
      const report = generateTransformationReport(unknown)
      expect(report.detectedCRS.epsg).toBeNull()
      expect(report.coordinateSample).toBeNull()
    })

    it('carries evidence from the CRS result', () => {
      const report = generateTransformationReport(BNG_CRS)
      expect(report.evidence).toContain('CRS extracted from .prj file')
    })
  })

  describe('generateTransformationReportHtml', () => {
    it('produces a complete HTML document', () => {
      const report = generateTransformationReport(BNG_CRS, {
        fileName: 'test.shp',
        parseResult: {
          format: 'shapefile',
          crs: BNG_CRS,
          bbox: [530000, 180000, 535000, 185000],
        },
      })
      const html = generateTransformationReportHtml(report)

      expect(html).toContain('<!doctype html>')
      expect(html).toContain('<html')
      expect(html).toContain('</html>')
      expect(html).toContain('Transformation Report')
      expect(html).toContain('EPSG:27700')
      expect(html).toContain('British National Grid')
      expect(html).toContain('WGS 84')
      expect(html).toContain('Transverse_Mercator')
      expect(html).toContain('TOWGS84')
      expect(html).toContain('Before')
      expect(html).toContain('After')
      expect(html).toContain('test.shp')
    })

    it('escapes special characters in WKT', () => {
      const wktWithSpecialChars =
        'PROJCS["Test <script>alert(1)</script>",GEOGCS["GCS",DATUM["D",SPHEROID["S",6378137,298.257223563]]]]'
      const crs: CRSResult = {
        status: 'FOUND',
        epsg: 27700,
        wkt: wktWithSpecialChars,
        evidence: [],
      }
      const report = generateTransformationReport(crs)
      const html = generateTransformationReportHtml(report)

      expect(html).not.toContain('<script>alert(1)</script>')
      expect(html).toContain('&lt;script&gt;')
    })

    it('notes when detected CRS is the same as WGS 84', () => {
      const report = generateTransformationReport(WGS84_CRS)
      const html = generateTransformationReportHtml(report)
      expect(html).toContain('Same as WGS 84')
    })

    it('renders evidence list when evidence is present', () => {
      const report = generateTransformationReport(BNG_CRS)
      const html = generateTransformationReportHtml(report)
      expect(html).toContain('Detection Evidence')
      expect(html).toContain('CRS extracted from .prj file')
    })
  })
})
