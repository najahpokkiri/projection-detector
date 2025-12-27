import { describe, it, expect, beforeEach } from 'vitest'
import { CRSRegistry } from './registry'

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
})
