/**
 * Candidate Generator
 *
 * Shared CRS candidate generation used by all parsers when no explicit CRS
 * metadata is available. Combines:
 *  - Geographic candidate scoring (from the registry)
 *  - Projected candidate scoring (from the registry)
 *  - UTM auto-zone detection (dynamic EPSG:326XX / 327XX / 258XX candidates)
 *  - Axis-order variants for geographic CRS (lon/lat vs lat/lon)
 */

import proj4 from 'proj4'
import type { CRSCandidate } from '@/types'
import {
  CRSRegistry,
  getCRSDefinition,
  scoreCRSByCentroid,
  inferRegionFromCoordinates,
} from '@/crs/registry'
import type { CRSDefinition } from '@/crs/registry'
import type { CoordinateAnalysisResult } from './coordinateAnalyzer'

const WGS84_PROJ4 = '+proj=longlat +datum=WGS84 +no_defs +type=crs'

const COMMON_PROJECTED_CRS = [27700, 32632, 32633, 25832, 25833, 2154, 3857]

export interface GenerateCandidatesOptions {
  maxCandidates?: number
  enableAxisOrder?: boolean
  enableUtmAutoZone?: boolean
}

/**
 * Generate ranked CRS candidates from a coordinate analysis.
 *
 * Works for any parser — pass the result of `analyzeCoordinates` and (optionally)
 * the raw sample coordinates so transform-based scoring can be applied later.
 */
export function generateCandidates(
  analysis: CoordinateAnalysisResult,
  options?: GenerateCandidatesOptions
): CRSCandidate[] {
  const maxCandidates = options?.maxCandidates ?? 5
  const enableAxisOrder = options?.enableAxisOrder ?? true
  const enableUtmAutoZone = options?.enableUtmAutoZone ?? true

  const candidates: CRSCandidate[] = []

  if (analysis.looksLikeDegrees) {
    candidates.push(...generateGeographicCandidates(analysis))
    if (enableAxisOrder) {
      candidates.push(...generateAxisOrderVariants(analysis))
    }
    if (enableUtmAutoZone) {
      candidates.push(...generateUtmFromGeographic(analysis))
    }
  } else if (analysis.looksLikeMeters || analysis.looksLikeFeet) {
    candidates.push(...generateProjectedCandidates(analysis))
    if (enableUtmAutoZone) {
      candidates.push(...generateUtmFromProjected(analysis))
    }
  }

  return dedupeAndRank(candidates, maxCandidates)
}

/**
 * Generate candidates for geographic (degree) coordinates from the registry.
 */
function generateGeographicCandidates(analysis: CoordinateAnalysisResult): CRSCandidate[] {
  const registry = new CRSRegistry()
  const candidates: CRSCandidate[] = []

  for (const crs of registry.getByType('geographic')) {
    const score = scoreGeographicCRS(crs, analysis)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateGeographicEvidence(crs, analysis),
      })
    }
  }

  return candidates
}

function scoreGeographicCRS(crs: CRSDefinition, analysis: CoordinateAnalysisResult): number {
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY
  if (withinBounds) {
    score += 30
  }

  const inferredRegion = inferRegionFromCoordinates(analysis.centroid[0], analysis.centroid[1])

  if (crs.region && crs.region === inferredRegion) {
    score += 25
  } else if (crs.region === 'Global') {
    score += 10
  }

  if (crs.epsg === 4326) {
    score += 20
  }
  if (crs.epsg === 4269 && (inferredRegion === 'USA' || inferredRegion === 'North America')) {
    score += 15
  }
  if (crs.epsg === 4258 && inferredRegion === 'Europe') {
    score += 15
  }
  if ((crs.epsg === 4283 || crs.epsg === 7844) && inferredRegion === 'Australia') {
    score += 15
  }

  return Math.min(score, 100)
}

function generateGeographicEvidence(
  crs: CRSDefinition,
  analysis: CoordinateAnalysisResult
): string[] {
  const evidence: string[] = []

  if (crs.epsg === 4326) {
    evidence.push('Most common geographic CRS (WGS84)')
  }
  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds
  if (minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  return evidence
}

/**
 * Generate axis-order variant candidates for geographic CRS.
 *
 * If the X values fall in the latitude range (-90..90) and Y values fall in the
 * longitude range (-180..180), the coordinates may have been stored as (lat, lon)
 * instead of the standard (lon, lat). We add a swapped-axis variant scored lower
 * than the standard interpretation so the user is warned about the ambiguity.
 */
function generateAxisOrderVariants(analysis: CoordinateAnalysisResult): CRSCandidate[] {
  const [minX, minY, maxX, maxY] = analysis.bbox

  const xInLatRange = minX >= -90 && maxX <= 90
  const yInLonRange = minY >= -180 && maxY <= 180
  if (!xInLatRange || !yInLonRange) {
    return []
  }

  // Only add the swapped variant when the standard interpretation is also
  // plausible — otherwise the normal candidate already reflects the truth.
  const variants: CRSCandidate[] = []

  const registry = new CRSRegistry()
  for (const crs of registry.getByType('geographic')) {
    if (crs.epsg !== 4326) continue

    const swappedBbox: [number, number, number, number] = [minY, minX, maxY, maxX]
    const swappedAnalysis: CoordinateAnalysisResult = {
      ...analysis,
      bbox: swappedBbox,
      centroid: [analysis.centroid[1], analysis.centroid[0]],
    }

    const baseScore = scoreGeographicCRS(crs, swappedAnalysis)
    if (baseScore <= 0) continue

    // Penalise the swapped variant — axis swap is a common mistake but not
    // the default interpretation.
    const swappedScore = Math.max(1, Math.round(baseScore * 0.7) - 5)

    const evidence = [
      'Possible swapped axis order (lat,lon instead of lon,lat)',
      'X values within latitude range, Y values within longitude range',
      `Swapped bounding box: [${swappedBbox.join(', ')}]`,
    ]

    variants.push({
      epsg: crs.epsg,
      name: `${crs.name} (lat,lon axis order)`,
      score: swappedScore,
      evidence,
    })
  }

  return variants
}

/**
 * Generate projected CRS candidates from the registry.
 */
function generateProjectedCandidates(analysis: CoordinateAnalysisResult): CRSCandidate[] {
  const registry = new CRSRegistry()
  const candidates: CRSCandidate[] = []

  for (const crs of registry.getByType('projected')) {
    const score = scoreProjectedCRS(crs, analysis)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        score,
        evidence: generateProjectedEvidence(crs, analysis),
      })
    }
  }

  return candidates
}

function scoreProjectedCRS(crs: CRSDefinition, analysis: CoordinateAnalysisResult): number {
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY
  if (withinBounds) {
    score += 40

    const centroidScore = scoreCRSByCentroid(crs.epsg, analysis.centroid)
    score += Math.round(centroidScore * 0.25)

    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY
    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 10
    }
  }

  if (analysis.looksLikeMeters && crs.unit === 'metre') {
    score += 10
  }
  if (analysis.looksLikeFeet && crs.unit === 'foot') {
    score += 10
  }

  if (COMMON_PROJECTED_CRS.includes(crs.epsg)) {
    score += 5
  }

  // Penalise projected CRS whose bounds are global/continental in scale. Such
  // CRS (e.g. Web Mercator, NAD83 Canada Atlas Lambert) contain almost every
  // coordinate range and otherwise dominate the ranking for regional data.
  const crsWidth = crsMaxX - crsMinX
  const crsHeight = crsMaxY - crsMinY
  if (crsWidth > 12_000_000 || crsHeight > 12_000_000) {
    score -= 25
  }

  return Math.max(0, Math.min(score, 100))
}

function generateProjectedEvidence(
  crs: CRSDefinition,
  analysis: CoordinateAnalysisResult
): string[] {
  const evidence: string[] = []

  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds
  if (minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  if (crs.unit === 'metre') {
    evidence.push('Unit: metres')
  } else if (crs.unit === 'foot') {
    evidence.push('Unit: US survey feet')
  }

  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  return evidence
}

/**
 * UTM auto-zone for geographic coordinates.
 *
 * Computes the UTM zone from the centroid longitude and adds the matching
 * WGS84 UTM (EPSG:326XX / 327XX) and, for European data, ETRS89 UTM
 * (EPSG:258XX) as low-priority candidates. These are suggested projected CRS
 * for the area — the data itself is geographic, so they are ranked low.
 */
function generateUtmFromGeographic(analysis: CoordinateAnalysisResult): CRSCandidate[] {
  const [lon, lat] = analysis.centroid
  if (!isFinite(lon) || !isFinite(lat)) return []
  if (lon < -180 || lon > 180 || lat < -90 || lat > 90) return []

  const zone = Math.floor((lon + 180) / 6) + 1
  if (zone < 1 || zone > 60) return []

  const isNorth = lat >= 0
  const hemisphere = isNorth ? 'N' : 'S'
  const candidates: CRSCandidate[] = []

  const wgs84Epsg = isNorth ? 32600 + zone : 32700 + zone
  candidates.push({
    epsg: wgs84Epsg,
    name: `WGS 84 / UTM zone ${zone}${hemisphere}`,
    score: 20,
    evidence: [
      `UTM auto-zone: zone ${zone}${hemisphere} for this area (lon ${lon.toFixed(2)})`,
      'Suggested projected CRS — data is geographic',
    ],
  })

  const inferredRegion = inferRegionFromCoordinates(lon, lat)
  if (inferredRegion === 'Europe' || inferredRegion === 'UK') {
    candidates.push({
      epsg: 25800 + zone,
      name: `ETRS89 / UTM zone ${zone}N`,
      score: 18,
      evidence: [
        `UTM auto-zone: zone ${zone}N (ETRS89) for European data`,
        'Suggested projected CRS — data is geographic',
      ],
    })
  }

  return candidates
}

/**
 * UTM auto-zone for projected coordinates.
 *
 * Projects the data centroid back to WGS84 using each UTM zone and keeps the
 * zones where the transformed longitude falls inside the zone's 6-degree band
 * and the hemisphere matches the transformed latitude. This is the only way
 * to recover the UTM zone from projected easting/northing values alone.
 */
function generateUtmFromProjected(analysis: CoordinateAnalysisResult): CRSCandidate[] {
  const [cx, cy] = analysis.centroid
  if (!isFinite(cx) || !isFinite(cy)) return []

  // Only attempt UTM auto-zone for values that look like UTM easting/northing.
  if (!looksLikeUtmValues(analysis.bbox)) return []

  const matches: Array<{
    zone: number
    isNorth: boolean
    fit: number
    lon: number
    lat: number
  }> = []

  for (let zone = 1; zone <= 60; zone++) {
    const centralMeridian = -183 + zone * 6
    for (const isNorth of [true, false]) {
      const proj = isNorth
        ? `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs +type=crs`
        : `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs +type=crs`

      let lon: number
      let lat: number
      try {
        const result = proj4(proj, WGS84_PROJ4, [cx, cy]) as [number, number]
        lon = result[0]
        lat = result[1]
      } catch {
        continue
      }

      if (!isFinite(lon) || !isFinite(lat)) continue
      if (lon < -180 || lon > 180 || lat < -90 || lat > 90) continue

      // Longitude must fall inside this zone's 6-degree band.
      if (lon < centralMeridian - 3 || lon > centralMeridian + 3) continue

      // Hemisphere must agree with the transformed latitude.
      if (isNorth && lat < -5) continue
      if (!isNorth && lat > 5) continue

      // Fit: smaller distance from the central meridian is better, and a
      // latitude near the middle of the hemisphere range is better. A small
      // bias towards the Northern hemisphere breaks near-ties because most UTM
      // data is Northern; without it the South interpretation wins ties because
      // its latitude range is shifted.
      const lonFit = 1 - Math.abs(lon - centralMeridian) / 3
      const latMid = isNorth ? 42 : -40
      const latFit = 1 - Math.min(1, Math.abs(lat - latMid) / (isNorth ? 42 : 40))
      const fit = lonFit * 0.6 + latFit * 0.4 + (isNorth ? 0.05 : 0)

      matches.push({ zone, isNorth, fit, lon, lat })
    }
  }

  if (matches.length === 0) return []

  matches.sort((a, b) => b.fit - a.fit)

  // Keep the best two zones so the transform plausibility pass can discriminate
  // further (the centroid alone cannot always single out the correct zone).
  const selected = matches.slice(0, 2)

  const candidates: CRSCandidate[] = []
  for (let i = 0; i < selected.length; i++) {
    const { zone, isNorth, lon, lat } = selected[i]
    const wgs84Utm = buildUtmCandidate(zone, isNorth, 'WGS84', analysis, 15)
    if (wgs84Utm) candidates.push(wgs84Utm)

    // Add ETRS89 UTM for the best Northern match when the reverse transform
    // lands in Europe (ETRS89 is Northern-hemisphere only).
    if (i === 0 && isNorth) {
      const region = inferRegionFromCoordinates(lon, lat)
      if (region === 'Europe' || region === 'UK') {
        const etrs89Utm = buildUtmCandidate(zone, true, 'ETRS89', analysis, 10)
        if (etrs89Utm) candidates.push(etrs89Utm)
      }
    }
  }

  return candidates
}

function looksLikeUtmValues(bbox: [number, number, number, number]): boolean {
  const [minX, minY, maxX, maxY] = bbox
  // UTM easting is typically 166k-834k; northing 0-10M.
  const eastingLike = minX >= 100000 && maxX <= 1000000 && Math.abs(maxX - minX) < 700000
  const northingLike = minY >= 0 && maxY <= 10000000
  return eastingLike && northingLike
}

/**
 * Build a UTM candidate with a dynamic proj4/EPSG code, scoring it against the
 * analysis and applying an auto-zone bonus.
 */
function buildUtmCandidate(
  zone: number,
  isNorth: boolean,
  datum: 'WGS84' | 'ETRS89',
  analysis: CoordinateAnalysisResult,
  autoZoneBonus: number
): CRSCandidate | null {
  const epsg = isNorth ? (datum === 'WGS84' ? 32600 + zone : 25800 + zone) : 32700 + zone

  const proj4Str =
    datum === 'WGS84'
      ? `+proj=utm +zone=${zone}${isNorth ? '' : ' +south'} +datum=WGS84 +units=m +no_defs +type=crs`
      : `+proj=utm +zone=${zone} +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs`

  const name = `${datum === 'WGS84' ? 'WGS 84' : 'ETRS89'} / UTM zone ${zone}${isNorth ? 'N' : 'S'}`

  // Use the registry definition if available (it has accurate bounds), otherwise
  // synthesise a generic UTM bounds.
  const existing = getCRSDefinition(epsg)
  const bounds: [number, number, number, number] = existing?.bounds ?? [
    166021.44,
    isNorth ? 0 : 1116915.04,
    833978.56,
    isNorth ? 9329005.18 : 10000000,
  ]

  const crs: CRSDefinition = {
    epsg,
    name,
    proj4: proj4Str,
    wkt: existing?.wkt ?? '',
    bounds,
    unit: 'metre',
    region: existing?.region ?? 'Global',
  }

  let score = scoreProjectedCRS(crs, analysis)
  if (score <= 0) return null
  score = Math.min(100, score + autoZoneBonus)

  const evidence = generateProjectedEvidence(crs, analysis)
  evidence.push(`UTM auto-zone: zone ${zone}${isNorth ? 'N' : 'S'} (datum ${datum})`)

  return { epsg, name, score, evidence }
}

/**
 * Deduplicate by EPSG (keeping the higher score) while preserving axis-order
 * variants, then sort by score descending and cap to maxCandidates.
 */
function dedupeAndRank(candidates: CRSCandidate[], maxCandidates: number): CRSCandidate[] {
  const map = new Map<string, CRSCandidate>()

  for (const c of candidates) {
    const isAxisVariant = c.name.includes('(lat,lon axis order)')
    const key = isAxisVariant ? `${c.epsg}:swapped` : `${c.epsg}`
    const existing = map.get(key)
    if (!existing || c.score > existing.score) {
      map.set(key, c)
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, maxCandidates)
}
