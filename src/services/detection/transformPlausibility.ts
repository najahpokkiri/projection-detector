/**
 * Transform Plausibility Scoring
 *
 * For each CRS candidate, transform a sample of coordinates to WGS84 using
 * proj4js and check whether the result is geographically plausible:
 *  - Every transformed point is a finite lon/lat within [-180, 180] / [-90, 90]
 *  - The transformed bounding box is not global-spanning
 *  - The transformed bounding box is within the CRS's area of use
 *  - The transformed centroid is not at the edge of the area of use
 *
 * The returned candidates have their scores adjusted (boosted or penalised)
 * and evidence explaining the adjustment. This catches false positives where
 * coordinate values coincidentally fit a CRS's expected native range but the
 * transformation produces invalid or geographically nonsensical results.
 */

import proj4 from 'proj4'
import type { CRSCandidate } from '@/types'
import { getCRSDefinition } from '@/crs/registry'
import type { CRSDefinition } from '@/crs/registry'

const WGS84_PROJ4 = '+proj=longlat +datum=WGS84 +no_defs +type=crs'
const MAX_SAMPLE_POINTS = 20

/**
 * Adjust candidate scores using transform-based plausibility checks.
 *
 * @param candidates - CRS candidates produced by `generateCandidates`
 * @param sampleCoords - raw coordinates ([x, y] pairs) from the data
 * @returns new candidate array with adjusted scores and evidence
 */
export function scorePlausibility(
  candidates: CRSCandidate[],
  sampleCoords: [number, number][]
): CRSCandidate[] {
  if (sampleCoords.length === 0) return candidates

  const samples = sampleCoords.slice(0, MAX_SAMPLE_POINTS)

  return candidates.map((candidate) => {
    const crs = getCRSDefinition(candidate.epsg)
    if (!crs) return candidate

    return evaluatePlausibility(candidate, crs, samples)
  })
}

interface PlausibilityChecks {
  transformed: [number, number][]
  invalidCount: number
}

function transformSamples(crs: CRSDefinition, samples: [number, number][]): PlausibilityChecks {
  const transformed: [number, number][] = []
  let invalidCount = 0

  for (const [x, y] of samples) {
    let lon: number
    let lat: number
    try {
      const result = proj4(crs.proj4, WGS84_PROJ4, [x, y]) as [number, number]
      lon = result[0]
      lat = result[1]
    } catch {
      invalidCount++
      continue
    }

    if (!isFinite(lon) || !isFinite(lat)) {
      invalidCount++
      continue
    }

    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      invalidCount++
      continue
    }

    transformed.push([lon, lat])
  }

  return { transformed, invalidCount }
}

function evaluatePlausibility(
  candidate: CRSCandidate,
  crs: CRSDefinition,
  samples: [number, number][]
): CRSCandidate {
  const { transformed, invalidCount } = transformSamples(crs, samples)

  // Heavy penalty when more than half the points fail to transform cleanly.
  if (invalidCount > samples.length / 2) {
    return {
      ...candidate,
      score: Math.round(candidate.score * 0.3),
      evidence: [
        ...candidate.evidence,
        `Transform produced ${invalidCount}/${samples.length} invalid coordinates`,
      ],
    }
  }

  if (transformed.length === 0) {
    return {
      ...candidate,
      score: Math.round(candidate.score * 0.3),
      evidence: [...candidate.evidence, 'No valid transformed coordinates'],
    }
  }

  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity
  for (const [lon, lat] of transformed) {
    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }

  const centroidLon = transformed.reduce((s, [lon]) => s + lon, 0) / transformed.length
  const centroidLat = transformed.reduce((s, [, lat]) => s + lat, 0) / transformed.length

  const evidence = [...candidate.evidence]
  let score = candidate.score

  // 1. Penalise invalid points proportionally.
  if (invalidCount > 0) {
    const ratio = invalidCount / samples.length
    score = Math.round(score * (1 - ratio * 0.5))
    evidence.push(`${invalidCount}/${samples.length} points failed to transform`)
  }

  // 2. Global-spanning bbox is a strong false-positive signal.
  const lonSpan = maxLon - minLon
  const latSpan = maxLat - minLat
  if (lonSpan > 350 || latSpan > 170) {
    score = Math.round(score * 0.5)
    evidence.push('Transformed bbox is global-spanning')
  }

  // 3. Area-of-use check (in WGS84 coordinates).
  const areaOfUse = getWgs84AreaOfUse(crs)
  if (areaOfUse) {
    const [aMinLon, aMinLat, aMaxLon, aMaxLat] = areaOfUse
    const withinAreaOfUse =
      minLon >= aMinLon && maxLon <= aMaxLon && minLat >= aMinLat && maxLat <= aMaxLat

    if (withinAreaOfUse) {
      score = Math.min(100, score + 10)
      evidence.push('Transformed coordinates within CRS area of use')

      // 4. Edge-proximity: a centroid near the boundary of the area of use
      // signals a likely wrong CRS (e.g. non-UTM data projected back to the
      // equator edge of a UTM zone). Skipped for effectively global CRS where
      // every point is naturally near the antimeridian edge.
      const lonRange = aMaxLon - aMinLon
      const latRange = aMaxLat - aMinLat
      if (lonRange > 0 && latRange > 0 && lonRange < 300 && latRange < 150) {
        const lonEdge = Math.min(centroidLon - aMinLon, aMaxLon - centroidLon) / lonRange
        const latEdge = Math.min(centroidLat - aMinLat, aMaxLat - centroidLat) / latRange
        const edgeDist = Math.min(lonEdge, latEdge)

        if (edgeDist < 0.15) {
          score = Math.round(score * 0.7)
          evidence.push('Transformed centroid near edge of CRS area of use')
        } else if (edgeDist > 0.35) {
          score = Math.min(100, score + 5)
          evidence.push('Transformed centroid well within CRS area of use')
        }
      }
    } else {
      score = Math.round(score * 0.6)
      evidence.push('Transformed coordinates outside CRS area of use')
    }
  }

  score = Math.max(0, Math.min(100, score))

  return { ...candidate, score, evidence }
}

/**
 * Get the WGS84 area of use for a CRS.
 *
 * For geographic CRS (unit: degree) the registry bounds are already in
 * degrees. For projected CRS the native bounds are in the CRS's linear unit,
 * so we transform the bounds corners to WGS84 to approximate the geographic
 * area of use.
 */
function getWgs84AreaOfUse(crs: CRSDefinition): [number, number, number, number] | null {
  if (crs.unit === 'degree') {
    return crs.bounds
  }

  const [minX, minY, maxX, maxY] = crs.bounds
  const corners: [number, number][] = [
    [minX, minY],
    [minX, maxY],
    [maxX, minY],
    [maxX, maxY],
    [(minX + maxX) / 2, (minY + maxY) / 2],
  ]

  let minLon = Infinity
  let maxLon = -Infinity
  let minLat = Infinity
  let maxLat = -Infinity

  for (const corner of corners) {
    let lon: number
    let lat: number
    try {
      const result = proj4(crs.proj4, WGS84_PROJ4, corner) as [number, number]
      lon = result[0]
      lat = result[1]
    } catch {
      return null
    }

    if (!isFinite(lon) || !isFinite(lat)) return null
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return null

    if (lon < minLon) minLon = lon
    if (lon > maxLon) maxLon = lon
    if (lat < minLat) minLat = lat
    if (lat > maxLat) maxLat = lat
  }

  // Add a small tolerance so data near the boundary is not flagged as outside.
  const tol = 5
  return [minLon - tol, minLat - tol, maxLon + tol, maxLat + tol]
}
