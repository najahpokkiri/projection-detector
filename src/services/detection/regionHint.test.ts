/**
 * Region Hint Tests
 *
 * Tests for the applyRegionHint function that re-ranks CRS candidates
 * based on a user-provided geographic hint.
 */

import { describe, it, expect } from 'vitest'
import { applyRegionHint } from './regionHint'
import type { CRSCandidate } from '@/types'

function makeCandidate(epsg: number, score: number, evidence: string[] = []): CRSCandidate {
  const names: Record<number, string> = {
    4326: 'WGS 84',
    4269: 'NAD83',
    4258: 'ETRS89',
    27700: 'British National Grid',
    32633: 'WGS 84 / UTM zone 33N',
    32632: 'WGS 84 / UTM zone 32N',
    32610: 'WGS 84 / UTM zone 10N',
    25833: 'ETRS89 / UTM zone 33N',
    26910: 'NAD83 / UTM zone 10N',
  }
  return { epsg, name: names[epsg] ?? `EPSG:${epsg}`, score, evidence }
}

describe('applyRegionHint', () => {
  it('returns candidates unchanged when hint is empty', () => {
    const candidates = [makeCandidate(4326, 80), makeCandidate(4269, 60)]
    const result = applyRegionHint(candidates, '')
    expect(result).toBe(candidates)
  })

  it('boosts USA candidates when hint is USA', () => {
    const candidates = [makeCandidate(4326, 50), makeCandidate(4269, 50)]
    const result = applyRegionHint(candidates, 'USA')
    const nad83 = result.find((c) => c.epsg === 4269)
    expect(nad83?.score).toBe(70) // 50 + 20
    expect(nad83?.evidence).toContain('Region hint: matches USA')
  })

  it('penalises non-matching regional CRS', () => {
    const candidates = [makeCandidate(4269, 50), makeCandidate(27700, 50)] // NAD83 vs British National Grid
    const result = applyRegionHint(candidates, 'USA')
    const bng = result.find((c) => c.epsg === 27700)
    expect(bng?.score).toBe(35) // 50 - 15
    expect(bng?.evidence).toContain('Region hint: expected USA, CRS is UK')
  })

  it('does not penalise global CRS (EPSG:4326)', () => {
    const candidates = [makeCandidate(4326, 50), makeCandidate(4269, 50)]
    const result = applyRegionHint(candidates, 'USA')
    const wgs84 = result.find((c) => c.epsg === 4326)
    expect(wgs84?.score).toBe(50) // unchanged — global CRS
  })

  it('boosts European UTM zones when hint is Europe', () => {
    const candidates = [
      makeCandidate(32633, 40), // WGS84 UTM 33N — covers central Europe
      makeCandidate(32610, 40), // WGS84 UTM 10N — US west coast
    ]
    const result = applyRegionHint(candidates, 'Europe')
    const zone33 = result.find((c) => c.epsg === 32633)
    const zone10 = result.find((c) => c.epsg === 32610)
    expect(zone33?.score).toBeGreaterThan(zone10?.score ?? 0)
  })

  it('boosts ETRS89 UTM when hint is Europe', () => {
    const candidates = [makeCandidate(25833, 30)] // ETRS89 UTM 33N
    const result = applyRegionHint(candidates, 'Europe')
    expect(result[0].score).toBe(50) // 30 + 20
  })

  it('boosts NAD83 UTM when hint is USA', () => {
    const candidates = [makeCandidate(26910, 30)] // NAD83 UTM 10N
    const result = applyRegionHint(candidates, 'USA')
    expect(result[0].score).toBe(50) // 30 + 20
  })

  it('re-sorts candidates by score after applying hint', () => {
    const candidates = [
      makeCandidate(27700, 70), // UK
      makeCandidate(4269, 50), // USA
    ]
    const result = applyRegionHint(candidates, 'USA')
    expect(result[0].epsg).toBe(4269) // boosted to 70, ties but sorted first
    expect(result[1].epsg).toBe(27700) // penalised to 55
  })

  it('clamps score to 100 max', () => {
    const candidates = [makeCandidate(4269, 90)]
    const result = applyRegionHint(candidates, 'USA')
    expect(result[0].score).toBe(100) // min(90+20, 100)
  })

  it('clamps score to 0 min', () => {
    const candidates = [makeCandidate(27700, 10)]
    const result = applyRegionHint(candidates, 'USA')
    expect(result[0].score).toBe(0) // max(10-15, 0)
  })

  it('preserves existing evidence', () => {
    const candidates = [makeCandidate(4269, 50, ['Coordinates within NAD83 bounds'])]
    const result = applyRegionHint(candidates, 'USA')
    expect(result[0].evidence).toContain('Coordinates within NAD83 bounds')
    expect(result[0].evidence).toContain('Region hint: matches USA')
  })
})
