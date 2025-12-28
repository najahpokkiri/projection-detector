import { describe, it, expect, beforeEach } from 'vitest'
import {
  CRSRegistry,
  scoreCRSByCentroid,
  inferRegionFromCoordinates,
  getRegistry,
} from './registry'

describe('CRSRegistry', () => {
  let registry: CRSRegistry

  beforeEach(() => {
    registry = new CRSRegistry()
  })

  describe('Tier 1 CRS (always bundled)', () => {
    it('has WGS84 (EPSG:4326) available immediately', () => {
      const crs = registry.get(4326)
      expect(crs).toBeDefined()
      expect(crs?.name).toBe('WGS 84')
      expect(crs?.proj4).toContain('+proj=longlat')
    })

    it('has NAD83 (EPSG:4269) available', () => {
      const crs = registry.get(4269)
      expect(crs).toBeDefined()
      expect(crs?.name).toBe('NAD83')
    })

    it('has British National Grid (EPSG:27700) available', () => {
      const crs = registry.get(27700)
      expect(crs).toBeDefined()
      expect(crs?.name).toBe('OSGB 1936 / British National Grid')
    })

    it('has Web Mercator (EPSG:3857) available', () => {
      const crs = registry.get(3857)
      expect(crs).toBeDefined()
      expect(crs?.name).toBe('WGS 84 / Pseudo-Mercator')
    })

    it('has UTM zones available', () => {
      // UTM 32N (common in Europe)
      expect(registry.get(32632)).toBeDefined()
      // UTM 10N (US West Coast)
      expect(registry.get(32610)).toBeDefined()
    })
  })

  describe('CRS lookup', () => {
    it('returns undefined for unknown codes', () => {
      expect(registry.get(99999)).toBeUndefined()
    })

    it('can lookup by name pattern', () => {
      const results = registry.search('British')
      expect(results.length).toBeGreaterThan(0)
      expect(results.some((crs) => crs.epsg === 27700)).toBe(true)
    })

    it('can lookup by partial name (case insensitive)', () => {
      const results = registry.search('wgs')
      expect(results.some((crs) => crs.epsg === 4326)).toBe(true)
    })
  })

  describe('CRS Definition structure', () => {
    it('includes all required fields', () => {
      const crs = registry.get(4326)
      expect(crs).toMatchObject({
        epsg: 4326,
        name: expect.any(String),
        proj4: expect.any(String),
        wkt: expect.any(String),
        bounds: expect.any(Array),
        unit: expect.any(String),
      })
    })

    it('has valid bounds array [minX, minY, maxX, maxY]', () => {
      const crs = registry.get(4326)
      expect(crs?.bounds).toHaveLength(4)
      // WGS84 bounds should be global
      expect(crs?.bounds[0]).toBe(-180)
      expect(crs?.bounds[1]).toBe(-90)
      expect(crs?.bounds[2]).toBe(180)
      expect(crs?.bounds[3]).toBe(90)
    })
  })

  describe('getAllTier1', () => {
    it('returns all Tier 1 CRS codes', () => {
      const tier1 = registry.getAllTier1()
      expect(tier1.length).toBeGreaterThanOrEqual(20)
      // Check some essential codes are in Tier 1
      const codes = tier1.map((crs) => crs.epsg)
      expect(codes).toContain(4326) // WGS84
      expect(codes).toContain(3857) // Web Mercator
      expect(codes).toContain(4269) // NAD83
    })
  })

  describe('getByRegion', () => {
    it('returns CRS codes for a specific region', () => {
      const ukCodes = registry.getByRegion('UK')
      expect(ukCodes.some((crs) => crs.epsg === 27700)).toBe(true)
    })

    it('returns CRS codes for Europe', () => {
      const euCodes = registry.getByRegion('Europe')
      expect(euCodes.some((crs) => crs.epsg === 4258)).toBe(true) // ETRS89
    })

    it('returns CRS codes for USA', () => {
      const usCodes = registry.getByRegion('USA')
      expect(usCodes.some((crs) => crs.epsg === 4269)).toBe(true) // NAD83
    })
  })

  describe('coordinate type detection', () => {
    it('identifies geographic CRS (degree-based)', () => {
      const crs = registry.get(4326)
      expect(crs?.unit).toBe('degree')
    })

    it('identifies projected CRS (meter-based)', () => {
      const crs = registry.get(32632) // UTM 32N
      expect(crs?.unit).toBe('metre')
    })

    it('identifies British National Grid as meters', () => {
      const crs = registry.get(27700)
      expect(crs?.unit).toBe('metre')
    })
  })

  describe('scoreCRSByCentroid', () => {
    it('gives higher score when centroid is within CRS bounds', () => {
      // Scottish Highlands centroid (in BNG coordinates) - near the center of BNG bounds
      const scotlandCentroid: [number, number] = [280000, 800000]

      // Score British National Grid - should be high (near center)
      const bngScore = scoreCRSByCentroid(27700, scotlandCentroid)

      // These coordinates should be outside UTM 32N bounds (which has min ~166k, max ~834k for X)
      // But 280000 is technically within that range.
      // Let's check that when within BNG, the score is positive
      expect(bngScore).toBeGreaterThan(0)

      // Use coordinates outside BNG bounds for comparison
      const germanyCentroid: [number, number] = [500000, 5500000] // UTM 32N coordinates
      const germanBngScore = scoreCRSByCentroid(27700, germanyCentroid)

      // Germany coordinates are outside BNG bounds, should score 0
      expect(germanBngScore).toBe(0)
    })

    it('gives higher score when centroid is closer to CRS center', () => {
      // UTM Zone 32N is centered at 9°E
      // A centroid near the center should score higher
      const nearCenter: [number, number] = [500000, 5500000] // Central Germany
      const nearEdge: [number, number] = [200000, 5500000] // Western edge

      const centerScore = scoreCRSByCentroid(32632, nearCenter)
      const edgeScore = scoreCRSByCentroid(32632, nearEdge)

      expect(centerScore).toBeGreaterThan(edgeScore)
    })

    it('returns 0 for unknown EPSG code', () => {
      const score = scoreCRSByCentroid(99999, [0, 0])
      expect(score).toBe(0)
    })

    it('returns 0 when centroid is outside CRS bounds', () => {
      // Use coordinates far outside UK (in meters that would be in Pacific)
      const pacificCentroid: [number, number] = [50000000, 50000000]
      const score = scoreCRSByCentroid(27700, pacificCentroid)
      expect(score).toBe(0)
    })
  })

  describe('inferRegionFromCoordinates', () => {
    it('identifies UK region from London coordinates', () => {
      // London: lon -0.12, lat 51.5
      const region = inferRegionFromCoordinates(-0.12, 51.5)
      expect(region).toBe('UK')
    })

    it('identifies Europe region from Paris coordinates', () => {
      // Paris: lon 2.35, lat 48.85
      const region = inferRegionFromCoordinates(2.35, 48.85)
      expect(region).toBe('Europe')
    })

    it('identifies USA region from New York coordinates', () => {
      // New York: lon -74, lat 40.7
      const region = inferRegionFromCoordinates(-74, 40.7)
      expect(region).toBe('USA')
    })

    it('identifies Australia region from Sydney coordinates', () => {
      // Sydney: lon 151.2, lat -33.9
      const region = inferRegionFromCoordinates(151.2, -33.9)
      expect(region).toBe('Australia')
    })

    it('returns Global for coordinates in international waters', () => {
      // Middle of Pacific Ocean
      const region = inferRegionFromCoordinates(-150, 0)
      expect(region).toBe('Global')
    })

    it('identifies North America for Canadian coordinates', () => {
      // Toronto: lon -79.4, lat 43.7
      const region = inferRegionFromCoordinates(-79.4, 43.7)
      expect(['USA', 'North America']).toContain(region)
    })
  })

  describe('lazy loading', () => {
    it('provides loadRegion method for future regional packs', async () => {
      const registry = getRegistry()
      // Method should exist and resolve
      expect(typeof registry.loadRegion).toBe('function')
    })

    it('getAllCodes returns all available EPSG codes', () => {
      const registry = getRegistry()
      const codes = registry.getAllCodes()
      // Should have at least the base CRS + UTM zones
      expect(codes.length).toBeGreaterThan(100)
      // Should include WGS84
      expect(codes).toContain(4326)
      // Should include UTM zones
      expect(codes).toContain(32632)
    })

    it('getByRegion returns CRS for specific regions', () => {
      const registry = getRegistry()
      const usCRS = registry.getByRegion('USA')
      expect(usCRS.length).toBeGreaterThan(5) // NAD83, State Plane, UTM zones
    })
  })
})
