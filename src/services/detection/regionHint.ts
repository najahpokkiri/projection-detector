/**
 * Region Hint
 *
 * Post-processing step that re-ranks CRS candidates based on a user-provided
 * geographic hint. When the user knows approximately where their data is
 * (e.g. "Europe" or "USA"), candidates whose area of use matches the hint
 * are boosted and candidates in a clearly different region are penalised.
 *
 * This is especially useful for UTM data: without a hint, multiple UTM zones
 * may score similarly; with a hint, only zones in the right region survive.
 */

import type { CRSCandidate } from '@/types'
import { getCRSDefinition } from '@/crs/registry'

export type RegionHint =
  | ''
  | 'Europe'
  | 'UK'
  | 'USA'
  | 'Canada'
  | 'Australia'
  | 'South America'
  | 'Africa'
  | 'Asia'

export const REGION_OPTIONS: { value: RegionHint; label: string }[] = [
  { value: '', label: 'Worldwide (no hint)' },
  { value: 'Europe', label: 'Europe' },
  { value: 'UK', label: 'United Kingdom' },
  { value: 'USA', label: 'United States' },
  { value: 'Canada', label: 'Canada' },
  { value: 'Australia', label: 'Australia' },
  { value: 'South America', label: 'South America' },
  { value: 'Africa', label: 'Africa' },
  { value: 'Asia', label: 'Asia' },
]

/**
 * Map a registry region to a RegionHint. The registry uses slightly
 * different labels ("North America" vs "Canada") so we normalise.
 */
function registryRegionToHint(registryRegion: string | undefined): RegionHint {
  if (!registryRegion) return ''
  if (registryRegion === 'USA') return 'USA'
  if (registryRegion === 'Europe') return 'Europe'
  if (registryRegion === 'UK') return 'UK'
  if (registryRegion === 'Australia') return 'Australia'
  if (registryRegion === 'Oceania') return 'Australia'
  if (registryRegion === 'Asia') return 'Asia'
  if (registryRegion === 'South America') return 'South America'
  if (registryRegion === 'Africa') return 'Africa'
  if (registryRegion === 'North America') return 'USA'
  if (registryRegion === 'Global') return ''
  return ''
}

/**
 * Infer the region from a UTM EPSG code.
 *
 * WGS84 UTM: 32601-32660 (North), 32701-32760 (South)
 * ETRS89 UTM: 25801-25840 (North, Europe only)
 * NAD83 UTM: 26901-26923 (USA)
 */
function inferUtmRegion(epsg: number): RegionHint {
  if (epsg >= 25801 && epsg <= 25840) return 'Europe'
  if (epsg >= 26901 && epsg <= 26923) return 'USA'
  if (epsg >= 32601 && epsg <= 32660) {
    const zone = epsg - 32600
    return inferRegionFromUtmZone(zone, true)
  }
  if (epsg >= 32701 && epsg <= 32760) {
    const zone = epsg - 32700
    return inferRegionFromUtmZone(zone, false)
  }
  return ''
}

function inferRegionFromUtmZone(zone: number, isNorth: boolean): RegionHint {
  if (zone >= 28 && zone <= 38) return 'Europe'
  if (zone >= 10 && zone <= 19) return 'USA'
  if (zone >= 7 && zone <= 9) return 'Canada'
  if (zone >= 49 && zone <= 56) return 'Australia'
  if (zone >= 18 && zone <= 22) return 'South America'
  if (zone >= 28 && zone <= 37 && !isNorth) return 'Africa'
  if (zone >= 39 && zone <= 54) return 'Asia'
  if (zone >= 1 && zone <= 3 && !isNorth) return 'Africa'
  if (zone >= 36 && zone <= 38 && !isNorth) return 'Africa'
  return ''
}

/**
 * Re-rank CRS candidates using a geographic region hint.
 *
 * Candidates matching the hint get a +20 score boost; candidates in a
 * clearly different region get a -15 penalty. Global CRS (EPSG:4326,
 * EPSG:3857) are not penalised — they are valid everywhere.
 */
export function applyRegionHint(candidates: CRSCandidate[], hint: RegionHint): CRSCandidate[] {
  if (!hint) return candidates

  return candidates
    .map((candidate) => {
      const crs = getCRSDefinition(candidate.epsg)
      const registryRegion = crs?.region
      const candidateRegion = registryRegionToHint(registryRegion) || inferUtmRegion(candidate.epsg)

      const isGlobal = candidate.epsg === 4326 || candidate.epsg === 3857

      if (candidateRegion === hint) {
        return {
          ...candidate,
          score: Math.min(100, candidate.score + 20),
          evidence: [...candidate.evidence, `Region hint: matches ${hint}`],
        }
      }

      if (isGlobal || candidateRegion === '') {
        return candidate
      }

      return {
        ...candidate,
        score: Math.max(0, candidate.score - 15),
        evidence: [
          ...candidate.evidence,
          `Region hint: expected ${hint}, CRS is ${candidateRegion}`,
        ],
      }
    })
    .sort((a, b) => b.score - a.score)
}
