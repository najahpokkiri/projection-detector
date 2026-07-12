import { describe, it, expect } from 'vitest'
import { generateCandidates } from './candidateGenerator'
import type { CoordinateAnalysisResult } from './coordinateAnalyzer'
import { analyzeCoordinates } from './coordinateAnalyzer'

function analysisFromCoords(coords: [number, number][]): CoordinateAnalysisResult {
  return analyzeCoordinates(coords)
}

describe('candidateGenerator', () => {
  describe('generateCandidates — geographic coordinates', () => {
    it('ranks WGS84 (EPSG:4326) for degree-range coordinates', () => {
      const analysis = analysisFromCoords([
        [-0.1246, 51.5007],
        [-0.0754, 51.5055],
      ])
      const candidates = generateCandidates(analysis)

      expect(candidates.length).toBeGreaterThan(0)
      const wgs84 = candidates.find((c) => c.epsg === 4326)
      expect(wgs84).toBeDefined()
      expect(wgs84!.score).toBeGreaterThan(0)
    })

    it('returns the top candidate sorted by score descending', () => {
      const analysis = analysisFromCoords([
        [-0.1246, 51.5007],
        [-0.0754, 51.5055],
      ])
      const candidates = generateCandidates(analysis)

      for (let i = 1; i < candidates.length; i++) {
        expect(candidates[i - 1].score).toBeGreaterThanOrEqual(candidates[i].score)
      }
    })

    it('adds a UTM auto-zone candidate for geographic coordinates', () => {
      // London (lon -0.12, lat 51.5) -> UTM zone 30N (EPSG:32630)
      const analysis = analysisFromCoords([
        [-0.12, 51.5],
        [-0.08, 51.52],
      ])
      const candidates = generateCandidates(analysis)

      const utm30 = candidates.find((c) => c.epsg === 32630)
      expect(utm30).toBeDefined()
      expect(utm30!.evidence).toContainEqual(expect.stringContaining('UTM auto-zone'))
    })

    it('adds ETRS89 UTM (EPSG:258XX) for European geographic coordinates', () => {
      // London -> zone 30 -> ETRS89 UTM 30N (EPSG:25830)
      const analysis = analysisFromCoords([
        [-0.12, 51.5],
        [-0.08, 51.52],
      ])
      const candidates = generateCandidates(analysis)

      const etrs89 = candidates.find((c) => c.epsg === 25830)
      expect(etrs89).toBeDefined()
    })

    it('adds southern UTM (EPSG:327XX) for southern-hemisphere coordinates', () => {
      // Sydney (lon 151.2, lat -33.8) -> zone 56S -> EPSG:32756
      const analysis = analysisFromCoords([
        [151.2, -33.8],
        [151.21, -33.81],
      ])
      const candidates = generateCandidates(analysis)

      const utm = candidates.find((c) => c.epsg === 32756)
      expect(utm).toBeDefined()
    })

    it('scores UTM candidates for geographic data lower than the geographic CRS', () => {
      const analysis = analysisFromCoords([
        [-0.12, 51.5],
        [-0.08, 51.52],
      ])
      const candidates = generateCandidates(analysis)

      const wgs84 = candidates.find((c) => c.epsg === 4326)!
      const utm = candidates.find((c) => c.epsg === 32630)!
      expect(wgs84.score).toBeGreaterThan(utm.score)
    })
  })

  describe('generateCandidates — projected coordinates', () => {
    it('ranks British National Grid (EPSG:27700) for OSGB-range coordinates', () => {
      const analysis = analysisFromCoords([
        [530273, 179757],
        [533600, 180200],
      ])
      const candidates = generateCandidates(analysis)

      const osgb = candidates.find((c) => c.epsg === 27700)
      expect(osgb).toBeDefined()
      expect(osgb!.score).toBeGreaterThan(0)
    })

    it('adds UTM auto-zone candidates for UTM-like projected coordinates', () => {
      // Australian UTM 54S data — the auto-zone should produce southern UTM
      // (EPSG:327XX) candidates. The exact zone cannot always be singled out
      // from the centroid alone; the transform plausibility pass narrows it.
      const analysis = analysisFromCoords([
        [300000, 6250000],
        [310000, 6260000],
      ])
      const candidates = generateCandidates(analysis)

      const southUtm = candidates.find((c) => c.epsg >= 32701 && c.epsg <= 32760)
      expect(southUtm).toBeDefined()
      expect(southUtm!.evidence).toContainEqual(expect.stringContaining('UTM auto-zone'))
    })

    it('adds ETRS89 UTM for projected data that transforms back to Europe', () => {
      // UTM 32N data in Germany — reverse transform lands in Europe so an
      // ETRS89 UTM (EPSG:258XX) candidate is added.
      const analysis = analysisFromCoords([
        [650000, 5500000],
        [655000, 5510000],
      ])
      const candidates = generateCandidates(analysis)

      const etrs89 = candidates.find((c) => c.epsg >= 25828 && c.epsg <= 25838)
      expect(etrs89).toBeDefined()
    })
  })

  describe('generateCandidates — axis-order variants', () => {
    it('adds a swapped (lat,lon) variant when coordinates look swapped', () => {
      // London stored as [lat, lon] — X in [-90,90], Y in [-180,180]
      const analysis = analysisFromCoords([
        [51.5, -0.12],
        [51.52, -0.08],
      ])
      const candidates = generateCandidates(analysis)

      const swapped = candidates.find((c) => c.name.includes('(lat,lon axis order)'))
      expect(swapped).toBeDefined()
      expect(swapped!.evidence).toContainEqual(expect.stringContaining('swapped axis order'))
    })

    it('scores the swapped variant lower than the standard variant', () => {
      const analysis = analysisFromCoords([
        [51.5, -0.12],
        [51.52, -0.08],
      ])
      const candidates = generateCandidates(analysis)

      const standard = candidates.find(
        (c) => c.epsg === 4326 && !c.name.includes('(lat,lon axis order)')
      )!
      const swapped = candidates.find((c) => c.name.includes('(lat,lon axis order)'))!
      expect(standard.score).toBeGreaterThan(swapped.score)
    })

    it('does not add a swapped variant when X is clearly longitude', () => {
      // San Francisco: lon -122 is outside latitude range
      const analysis = analysisFromCoords([
        [-122.4194, 37.7749],
        [-122.4, 37.78],
      ])
      const candidates = generateCandidates(analysis)

      const swapped = candidates.find((c) => c.name.includes('(lat,lon axis order)'))
      expect(swapped).toBeUndefined()
    })
  })

  describe('generateCandidates — edge cases', () => {
    it('returns an empty array for an empty analysis', () => {
      const analysis = analysisFromCoords([])
      const candidates = generateCandidates(analysis)
      expect(candidates).toEqual([])
    })

    it('respects the maxCandidates option', () => {
      const analysis = analysisFromCoords([
        [-0.12, 51.5],
        [-0.08, 51.52],
      ])
      const candidates = generateCandidates(analysis, { maxCandidates: 3 })
      expect(candidates.length).toBeLessThanOrEqual(3)
    })

    it('can disable UTM auto-zone', () => {
      const analysis = analysisFromCoords([
        [-0.12, 51.5],
        [-0.08, 51.52],
      ])
      const candidates = generateCandidates(analysis, { enableUtmAutoZone: false })
      const utm = candidates.find((c) => c.epsg === 32630)
      expect(utm).toBeUndefined()
    })

    it('can disable axis-order variants', () => {
      const analysis = analysisFromCoords([
        [51.5, -0.12],
        [51.52, -0.08],
      ])
      const candidates = generateCandidates(analysis, { enableAxisOrder: false })
      const swapped = candidates.find((c) => c.name.includes('(lat,lon axis order)'))
      expect(swapped).toBeUndefined()
    })
  })
})
