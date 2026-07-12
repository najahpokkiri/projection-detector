import { describe, it, expect } from 'vitest'
import { scorePlausibility } from './transformPlausibility'
import type { CRSCandidate } from '@/types'

describe('transformPlausibility', () => {
  describe('scorePlausibility', () => {
    it('returns candidates unchanged when no sample coordinates are provided', () => {
      const candidates: CRSCandidate[] = [
        { epsg: 27700, name: 'OSGB 1936 / British National Grid', score: 73, evidence: ['base'] },
      ]

      const result = scorePlausibility(candidates, [])

      expect(result).toEqual(candidates)
    })

    it('boosts the score when the transform lands within the CRS area of use', () => {
      const candidates: CRSCandidate[] = [
        { epsg: 27700, name: 'OSGB 1936 / British National Grid', score: 70, evidence: [] },
      ]
      const samples: [number, number][] = [
        [530273, 179757],
        [533600, 180200],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('Transformed coordinates within CRS area of use')
      expect(result[0].score).toBeGreaterThanOrEqual(70)
    })

    it('penalises a wrong CRS whose transform lands at the area-of-use edge', () => {
      // OSGB data treated as UTM zone 33N transforms back to near the equator
      // (latitude ~1.6), which sits at the edge of the UTM zone's area of use.
      const candidates: CRSCandidate[] = [
        { epsg: 32633, name: 'WGS 84 / UTM zone 33N', score: 88, evidence: [] },
      ]
      const samples: [number, number][] = [
        [530273, 179757],
        [533000, 180000],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('Transformed centroid near edge of CRS area of use')
      expect(result[0].score).toBeLessThan(88)
    })

    it('heavily penalises candidates that produce out-of-range transforms', () => {
      // EPSG:4326 is an identity transform, so out-of-range inputs stay out of range
      const candidates: CRSCandidate[] = [{ epsg: 4326, name: 'WGS 84', score: 60, evidence: [] }]
      const samples: [number, number][] = [
        [200, 100],
        [-200, -100],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('Transform produced 2/2 invalid coordinates')
      expect(result[0].score).toBeLessThan(30)
    })

    it('does not penalise WGS84 identity transforms for valid geographic data', () => {
      const candidates: CRSCandidate[] = [{ epsg: 4326, name: 'WGS 84', score: 60, evidence: [] }]
      const samples: [number, number][] = [
        [-0.12, 51.5],
        [2.35, 48.85],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('Transformed coordinates within CRS area of use')
      // 4326 has a global area of use, so the edge-proximity check is skipped.
      expect(result[0].evidence).not.toContain('Transformed centroid near edge of CRS area of use')
      expect(result[0].score).toBeGreaterThanOrEqual(60)
    })

    it('penalises candidates whose transform spans the globe', () => {
      // Web Mercator (EPSG:3857) with near-extreme web mercator coordinates that
      // map to a huge longitude span.
      const candidates: CRSCandidate[] = [
        { epsg: 3857, name: 'WGS 84 / Pseudo-Mercator', score: 80, evidence: [] },
      ]
      const samples: [number, number][] = [
        [-20037508, 0],
        [20037508, 0],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('Transformed bbox is global-spanning')
      expect(result[0].score).toBeLessThan(80)
    })

    it('passes through candidates for unknown EPSG codes', () => {
      const candidates: CRSCandidate[] = [{ epsg: 99999, name: 'Unknown', score: 50, evidence: [] }]

      const result = scorePlausibility(candidates, [[0, 0]])

      expect(result[0].score).toBe(50)
    })

    it('penalises invalid points proportionally when some transforms fail', () => {
      // Mix of valid and out-of-range points for EPSG:4326 (identity)
      const candidates: CRSCandidate[] = [{ epsg: 4326, name: 'WGS 84', score: 60, evidence: [] }]
      const samples: [number, number][] = [
        [-0.12, 51.5],
        [200, 51.5],
        [2.35, 48.85],
        [2.4, 48.9],
      ]

      const result = scorePlausibility(candidates, samples)

      expect(result[0].evidence).toContain('1/4 points failed to transform')
    })
  })
})
