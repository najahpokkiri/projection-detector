import { describe, it, expect } from 'vitest'
import { matchWktToEpsg } from './wktMatcher'

describe('wktMatcher', () => {
  describe('AUTHORITY tag exact match', () => {
    it('extracts EPSG from AUTHORITY tag (WKT1)', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]`
      const res = matchWktToEpsg(wkt)
      expect(res.exact).toBe(true)
      expect(res.epsg).toBe(4326)
      expect(res.confidence).toBe(100)
    })

    it('extracts EPSG from AUTHORITY tag (projected)', () => {
      const wkt = `PROJCS["WGS 84 / UTM zone 33N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1],AUTHORITY["EPSG","32633"]]`
      const res = matchWktToEpsg(wkt)
      expect(res.exact).toBe(true)
      expect(res.epsg).toBe(32633)
    })

    it('handles AUTHORITY without quotes on number', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],AUTHORITY["EPSG",4326]]`
      const res = matchWktToEpsg(wkt)
      expect(res.exact).toBe(true)
      expect(res.epsg).toBe(4326)
    })
  })

  describe('WKT format detection', () => {
    it('detects WKT1', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]]]`
      const res = matchWktToEpsg(wkt)
      expect(res.source).toBe('wkt1')
    })

    it('detects WKT2', () => {
      const wkt = `GEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563]],CS[ellipsoidal,2]]`
      const res = matchWktToEpsg(wkt)
      expect(res.source).toBe('wkt2')
    })

    it('detects PROJ string', () => {
      const proj = '+proj=longlat +datum=WGS84 +no_defs'
      const res = matchWktToEpsg(proj)
      expect(res.source).toBe('proj')
    })

    it('detects PROJJSON', () => {
      const json = JSON.stringify({ id: { code: 4326, authority: 'EPSG' } })
      const res = matchWktToEpsg(json)
      expect(res.source).toBe('projjson')
      expect(res.exact).toBe(true)
      expect(res.epsg).toBe(4326)
    })
  })

  describe('Pattern matching without AUTHORITY', () => {
    it('matches WGS 84 geographic (no AUTHORITY)', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(4326)
      expect(res.confidence).toBeGreaterThan(50)
    })

    it('matches NAD83 geographic (no AUTHORITY)', () => {
      const wkt = `GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(4269)
      expect(res.confidence).toBeGreaterThan(40)
    })

    it('matches ETRS89 geographic (no AUTHORITY)', () => {
      const wkt = `GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(4258)
      expect(res.confidence).toBeGreaterThan(40)
    })

    it('matches British National Grid (no AUTHORITY)', () => {
      const wkt = `PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["OSGB_1936",SPHEROID["Airy 1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(27700)
      expect(res.confidence).toBeGreaterThan(40)
    })

    it('matches UTM zone from WKT', () => {
      const wkt = `PROJCS["WGS 84 / UTM Zone 33N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",15],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(32633)
      expect(res.confidence).toBeGreaterThan(40)
    })

    it('matches ETRS89 UTM zone from WKT', () => {
      const wkt = `PROJCS["ETRS89 / UTM Zone 32N",GEOGCS["ETRS89",DATUM["European_Terrestrial_Reference_System_1989",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]`
      const res = matchWktToEpsg(wkt)
      expect(res.epsg).toBe(25832)
      expect(res.confidence).toBeGreaterThan(40)
    })
  })

  describe('edge cases', () => {
    it('returns error for empty input', () => {
      const res = matchWktToEpsg('')
      expect(res.epsg).toBeNull()
      expect(res.error).toBeTruthy()
    })

    it('returns error for whitespace-only input', () => {
      const res = matchWktToEpsg('   \n\t  ')
      expect(res.epsg).toBeNull()
      expect(res.error).toBeTruthy()
    })

    it('handles BOM in input', () => {
      const wkt = `\uFEFFGEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],AUTHORITY["EPSG","4326"]]`
      const res = matchWktToEpsg(wkt)
      expect(res.exact).toBe(true)
      expect(res.epsg).toBe(4326)
    })

    it('returns candidates for unrecognized WKT', () => {
      const wkt = `PROJCS["Custom / Custom",GEOGCS["Custom",DATUM["Custom_Datum",SPHEROID["Custom",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["central_meridian",0],UNIT["metre",1]]`
      const res = matchWktToEpsg(wkt)
      expect(res.exact).toBe(false)
      // Should still have some candidates based on spheroid match
      expect(res.candidates.length).toBeGreaterThan(0)
    })
  })

  describe('candidate ranking', () => {
    it('returns candidates sorted by confidence', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const res = matchWktToEpsg(wkt)
      const confidences = res.candidates.map((c) => c.confidence)
      const sorted = [...confidences].sort((a, b) => b - a)
      expect(confidences).toEqual(sorted)
    })

    it('limits candidates to 5', () => {
      const wkt = `PROJCS["Custom",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["central_meridian",0],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]`
      const res = matchWktToEpsg(wkt)
      expect(res.candidates.length).toBeLessThanOrEqual(5)
    })
  })
})
