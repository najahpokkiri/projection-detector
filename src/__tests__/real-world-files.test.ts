/**
 * Real-World File Tests
 * Tests against actual GIS files downloaded from the internet
 * to validate CRS detection accuracy
 */
import { describe, it, expect } from 'vitest'
import { matchWktToEpsg, parsePrjContent } from '../services/parsers/shapefileParser'
import { parseGeoJSON } from '../services/parsers/geojsonParser'

describe('Real-World File Tests', () => {
  describe('ESRI WKT Parsing (Critical Gap)', () => {
    it('should detect WGS84 from Natural Earth ESRI WKT (no AUTHORITY tag)', () => {
      // This is the actual content from Natural Earth .prj file
      const esriWkt = `GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.017453292519943295]]`

      const epsg = matchWktToEpsg(esriWkt)

      // Should detect via WGS_1984 pattern matching
      expect(epsg).toBe(4326)
    })

    it('should detect British National Grid from OSGB ESRI WKT (no AUTHORITY tag)', () => {
      // Actual content from OSGB_Grid shapefile .prj
      const osgbWkt = `PROJCS["OSGB_1936_British_National_Grid",GEOGCS["GCS_OSGB 1936",DATUM["D_OSGB_1936",SPHEROID["Airy_1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["Meter",1]]`

      const epsg = matchWktToEpsg(osgbWkt)

      // Should detect via OSGB pattern matching
      expect(epsg).toBe(27700)
    })

    it('should detect UTM zone 32N from ESRI WKT format', () => {
      const utmWkt = `PROJCS["WGS_1984_UTM_Zone_32N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["Meter",1]]`

      const epsg = matchWktToEpsg(utmWkt)

      // CURRENTLY FAILS - UTM regex needs improvement
      expect(epsg).toBe(32632)
    })

    it('should detect NAD83 from ESRI WKT format', () => {
      const nad83Wkt = `GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983",SPHEROID["GRS_1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]]`

      const epsg = matchWktToEpsg(nad83Wkt)

      // CURRENTLY FAILS - pattern matching doesn't handle North_American_1983
      expect(epsg).toBe(4269)
    })

    it('should detect Lambert 93 (France) from ESRI WKT', () => {
      const lambertWkt = `PROJCS["RGF_1993_Lambert_93",GEOGCS["GCS_RGF_1993",DATUM["D_RGF_1993",SPHEROID["GRS_1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]],PROJECTION["Lambert_Conformal_Conic_2SP"],PARAMETER["False_Easting",700000],PARAMETER["False_Northing",6600000],PARAMETER["Central_Meridian",3],PARAMETER["Standard_Parallel_1",49],PARAMETER["Standard_Parallel_2",44],PARAMETER["Latitude_Of_Origin",46.5],UNIT["Meter",1]]`

      const epsg = matchWktToEpsg(lambertWkt)

      // Should work via Lambert_93 pattern matching
      expect(epsg).toBe(2154)
    })
  })

  describe('CRS84 vs EPSG:4326 (Axis Order)', () => {
    it('should recognize CRS84 URN format', async () => {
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
            geometry: {
              type: 'Point',
              coordinates: [-0.12, 51.5], // lon, lat (CRS84 order)
            },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      // CURRENTLY FAILS - CRS84 URN is not recognized
      // GeoJSON parser only matches EPSG::XXXX patterns
      expect(result.crs.status).toBe('FOUND')
    })

    it('should handle EPSG:4326 URN format', async () => {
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
            geometry: {
              type: 'Point',
              coordinates: [51.5, -0.12], // lat, lon (EPSG:4326 order)
            },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })
  })

  describe('Southern Hemisphere UTM Zones', () => {
    it('should detect UTM zone 32S (Southern hemisphere)', () => {
      const utmSouthWkt = `PROJCS["WGS_1984_UTM_Zone_32S",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",10000000],UNIT["Meter",1]]`

      const epsg = matchWktToEpsg(utmSouthWkt)

      // CURRENTLY FAILS - pattern only matches "N" zones explicitly
      expect(epsg).toBe(32732)
    })
  })

  describe('Coordinate Analysis Edge Cases', () => {
    it('should detect axis-swapped coordinates (lat, lon instead of lon, lat)', async () => {
      // Coordinates that look like they're swapped
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [51.5, -0.12], // This looks like lat, lon (swapped)
            },
          },
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [48.85, 2.35], // Paris - also looks like lat, lon
            },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      // FUTURE: Should detect that coordinates appear swapped
      // Currently just returns FOUND with WGS84 because coords are in degree range
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      // Future enhancement: evidence should mention axis swap possibility
    })

    it('should handle antimeridian-crossing data', async () => {
      // Data that crosses the antimeridian (longitude > 180)
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [
                [170, 0],
                [180, 0],
                [-170, 0], // Crosses antimeridian
              ],
            },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      // Should still detect as geographic coordinates
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })
  })

  describe('State Plane Coordinates (US Feet)', () => {
    it('should rank State Plane zones for large coordinate values', async () => {
      // California Zone 3 coordinates (US feet)
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Point',
              coordinates: [6000000, 2000000], // Typical CA State Plane values
            },
          },
        ],
      }

      const result = await parseGeoJSON(JSON.stringify(geojson))

      // Should detect as projected (feet) and suggest State Plane
      expect(result.crs.status).toBe('GUESSED')
      // Should include State Plane in candidates
      // Currently limited because only 3 State Plane zones in registry
    })
  })
})

describe('WKT Pattern Matching Coverage', () => {
  // Test patterns with more realistic WKT fragments

  describe('Geographic CRS', () => {
    it('should detect WGS84 from AUTHORITY tag', () => {
      const wkt = 'GEOGCS["WGS 84",AUTHORITY["EPSG","4326"]]'
      expect(matchWktToEpsg(wkt)).toBe(4326)
    })

    it('should detect WGS84 from ESRI naming convention', () => {
      const wkt = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]'
      expect(matchWktToEpsg(wkt)).toBe(4326)
    })

    it('should detect NAD83 from ESRI naming convention', () => {
      // CURRENTLY FAILS - pattern needs North_American
      const wkt = 'GEOGCS["GCS_North_American_1983",DATUM["D_North_American_1983"]]'
      expect(matchWktToEpsg(wkt)).toBe(4269)
    })

    it('should detect ETRS89 from ESRI naming convention', () => {
      // CURRENTLY FAILS - needs ETRS pattern without underscore
      const wkt = 'GEOGCS["GCS_ETRS_1989",DATUM["D_ETRS_1989"]]'
      expect(matchWktToEpsg(wkt)).toBe(4258)
    })
  })

  describe('UTM Zones', () => {
    it('should detect UTM zone from WKT with Zone_32N format', () => {
      // CURRENTLY FAILS - regex needs adjustment
      const wkt = 'PROJCS["WGS_1984_UTM_Zone_32N",PROJECTION["Transverse_Mercator"]]'
      expect(matchWktToEpsg(wkt)).toBe(32632)
    })

    it('should detect Southern UTM zone from WKT', () => {
      // CURRENTLY FAILS - regex only handles N zones
      const wkt = 'PROJCS["WGS_1984_UTM_Zone_32S",PROJECTION["Transverse_Mercator"]]'
      expect(matchWktToEpsg(wkt)).toBe(32732)
    })
  })

  describe('National Grids', () => {
    it('should detect British National Grid', () => {
      const wkt = 'PROJCS["OSGB_1936_British_National_Grid"]'
      expect(matchWktToEpsg(wkt)).toBe(27700)
    })

    it('should detect Lambert 93 (France)', () => {
      const wkt = 'PROJCS["RGF93_Lambert_93"]'
      expect(matchWktToEpsg(wkt)).toBe(2154)
    })

    it('should detect RD New (Netherlands)', () => {
      const wkt = 'PROJCS["Amersfoort_RD_New"]'
      expect(matchWktToEpsg(wkt)).toBe(28992)
    })

    it('should detect Swiss LV95', () => {
      const wkt = 'PROJCS["CH1903+_LV95"]'
      expect(matchWktToEpsg(wkt)).toBe(2056)
    })
  })
})

describe('parsePrjContent Integration', () => {
  it('should extract EPSG from WKT with AUTHORITY tag', () => {
    const wkt = 'GEOGCS["WGS 84",DATUM["WGS_1984"],AUTHORITY["EPSG","4326"]]'
    const result = parsePrjContent(wkt)
    expect(result.epsg).toBe(4326)
    expect(result.wkt).toBe(wkt)
  })

  it('should fall back to pattern matching for ESRI WKT', () => {
    const wkt = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984"]]'
    const result = parsePrjContent(wkt)
    expect(result.epsg).toBe(4326)
  })
})
