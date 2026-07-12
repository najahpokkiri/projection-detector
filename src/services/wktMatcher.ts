/**
 * WKT-to-EPSG Matcher
 *
 * Parses WKT (WKT1, WKT2, ESRI WKT), PROJ strings, and PROJJSON to identify
 * the EPSG code. Returns ranked candidates with confidence scores.
 *
 * Matching strategy (in order):
 *   1. AUTHORITY["EPSG","XXXX"] tag → exact match (100%)
 *   2. proj4js PROJ4 string equality → near-exact match (95%)
 *   3. Key parameter comparison (projection, datum, spheroid, params) → ranked
 *   4. Projection + datum name matching → lower confidence
 */

import proj4 from 'proj4'
import { CRSRegistry, getCRSDefinition, type CRSDefinition } from '@/crs/registry'

export interface WktCandidate {
  epsg: number
  name: string
  confidence: number // 0-100
  reason: string
}

export interface WktMatchResult {
  exact: boolean
  epsg: number | null
  name: string
  confidence: number
  candidates: WktCandidate[]
  proj4: string
  wkt: string
  source: 'wkt1' | 'wkt2' | 'esri-wkt' | 'proj' | 'projjson' | 'unknown'
  error?: string
}

export function matchWktToEpsg(input: string): WktMatchResult {
  const trimmed = input.trim()
  if (!trimmed) {
    return emptyResult('Empty input')
  }

  const source = detectFormat(trimmed)
  const wkt = cleanInput(trimmed, source)

  // Step 1: AUTHORITY tag → exact match
  const authorityEpsg = extractAuthority(wkt)
  if (authorityEpsg) {
    const def = getCRSDefinition(authorityEpsg)
    return {
      exact: true,
      epsg: authorityEpsg,
      name: def?.name ?? `EPSG:${authorityEpsg}`,
      confidence: 100,
      candidates: [],
      proj4: def?.proj4 ?? '',
      wkt,
      source,
    }
  }

  // Step 2: Parse to PROJ4 via proj4js (best-effort — not all WKT variants parse)
  let userProj4 = ''
  try {
    const parsed = proj4.Proj(wkt)
    if (parsed) {
      // Access the PROJ4 string via the internal representation
      userProj4 = (parsed as unknown as { srsString?: string }).srsString ?? ''
    }
  } catch {
    // proj4js couldn't parse — continue with WKT comparison
  }

  // Step 3: Compare against registry
  const registry = new CRSRegistry()
  const allCRS = registry.getAllTier1()
  const candidates: WktCandidate[] = []

  for (const crs of allCRS) {
    const score = scoreMatch(wkt, userProj4, crs)
    if (score > 0) {
      candidates.push({
        epsg: crs.epsg,
        name: crs.name,
        confidence: score,
        reason: getMatchReason(wkt, crs, score),
      })
    }
  }

  candidates.sort((a, b) => b.confidence - a.confidence)
  const top = candidates[0]

  if (!top) {
    return { ...emptyResult('No matching CRS found in the registry'), wkt, source }
  }

  return {
    exact: top.confidence >= 95,
    epsg: top.epsg,
    name: top.name,
    confidence: top.confidence,
    candidates: candidates.slice(0, 5),
    proj4: getCRSDefinition(top.epsg)?.proj4 ?? userProj4,
    wkt,
    source,
  }
}

// ---------------------------------------------------------------------------
// Format detection & cleaning
// ---------------------------------------------------------------------------

function detectFormat(input: string): WktMatchResult['source'] {
  const upper = input.toUpperCase()
  if (input.startsWith('{')) return 'projjson'
  if (input.startsWith('+') || input.startsWith('PROJ')) return 'proj'
  if (upper.startsWith('GEOGCRS') || upper.startsWith('PROJCRS') || upper.startsWith('COMPD_CR'))
    return 'wkt2'
  if (upper.startsWith('GEOGCS') || upper.startsWith('PROJCS') || upper.startsWith('LOCAL_CS')) {
    // ESRI WKT often has "WGS_1984" with underscores vs "WGS 84" with spaces
    if (upper.includes('ESRI::') || /"_WGS_1984"|"_NAD_1983"|"_ETRS_1989"/.test(input))
      return 'esri-wkt'
    return 'wkt1'
  }
  return 'unknown'
}

function cleanInput(input: string, source: WktMatchResult['source']): string {
  if (source === 'projjson') {
    try {
      const parsed = JSON.parse(input)
      // Extract WKT from PROJJSON if available
      if (parsed?.id?.code) {
        return `AUTHORITY["EPSG","${parsed.id.code}"]`
      }
      return input
    } catch {
      return input
    }
  }
  // Remove BOM, normalize whitespace
  return input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .trim()
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

function extractAuthority(wkt: string): number | null {
  // Find ALL AUTHORITY["EPSG",...] tags and return the last one
  // (the last one belongs to the outermost CRS definition in the WKT)
  const matches = [...wkt.matchAll(/AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/gi)]
  if (matches.length > 0) {
    return parseInt(matches[matches.length - 1][1], 10)
  }

  // Also check for PROJJSON-style code
  if (wkt.startsWith('{')) {
    try {
      const parsed = JSON.parse(wkt)
      if (parsed?.id?.code) return parsed.id.code
    } catch {
      // ignore
    }
  }
  return null
}

function scoreMatch(wkt: string, userProj4: string, crs: CRSDefinition): number {
  const upper = wkt.toUpperCase()
  const crsWkt = crs.wkt.toUpperCase()
  let score = 0

  // PROJ4 exact match
  if (userProj4 && crs.proj4 && normalizeProj4(userProj4) === normalizeProj4(crs.proj4)) {
    return 95
  }

  // Datum + projection type matching
  const crsType =
    crs.wkt.includes('GEOGCS') && !crs.wkt.includes('PROJCS') ? 'geographic' : 'projected'
  const inputType =
    upper.includes('GEOGCS') && !upper.includes('PROJCS')
      ? 'geographic'
      : upper.includes('PROJCS') || upper.includes('PROJCRS')
        ? 'projected'
        : 'unknown'

  if (inputType === crsType) {
    score += 10
  }

  // Datum matching
  const crsDatum = extractDatumName(crsWkt)
  const inputDatum = extractDatumName(upper)
  if (crsDatum && inputDatum && crsDatum === inputDatum) {
    score += 30
  }

  // Spheroid matching
  const crsSpheroid = extractSpheroid(crsWkt)
  const inputSpheroid = extractSpheroid(upper)
  if (crsSpheroid && inputSpheroid && crsSpheroid === inputSpheroid) {
    score += 20
  }

  // Projection method matching (for projected CRS)
  if (crsType === 'projected' && inputType === 'projected') {
    const crsProj = extractProjectionMethod(crsWkt)
    const inputProj = extractProjectionMethod(upper)
    if (crsProj && inputProj && crsProj === inputProj) {
      score += 15
    }

    // Key parameters matching
    const crsParams = extractKeyParams(crs.wkt)
    const inputParams = extractKeyParams(wkt)
    const paramMatches = countMatchingParams(crsParams, inputParams)
    if (paramMatches > 0) {
      score += paramMatches * 10
    }
  }

  // UTM zone matching
  const utmMatch = wkt.match(/UTM[_\s]*ZONE[_\s]*(\d+)[_\s]*([NS])?/i)
  if (utmMatch) {
    const zone = parseInt(utmMatch[1], 10)
    const isNorth = !utmMatch[2] || utmMatch[2].toUpperCase() === 'N'
    const expectedEpsg = isNorth ? 32600 + zone : 32700 + zone
    if (crs.epsg === expectedEpsg) {
      score += 40
    }
    // ETRS89 UTM
    if (isNorth && crs.epsg === 25800 + zone) {
      score += 35
    }
  }

  return Math.min(score, 95)
}

function getMatchReason(wkt: string, crs: CRSDefinition, score: number): string {
  const reasons: string[] = []
  const upper = wkt.toUpperCase()

  if (score >= 90) return 'PROJ4 definition matches exactly'

  const crsDatum = extractDatumName(crs.wkt.toUpperCase())
  const inputDatum = extractDatumName(upper)
  if (crsDatum && inputDatum && crsDatum === inputDatum) {
    reasons.push('same datum')
  }

  const crsSpheroid = extractSpheroid(crs.wkt.toUpperCase())
  const inputSpheroid = extractSpheroid(upper)
  if (crsSpheroid && inputSpheroid && crsSpheroid === inputSpheroid) {
    reasons.push('same spheroid')
  }

  const crsProj = extractProjectionMethod(crs.wkt.toUpperCase())
  const inputProj = extractProjectionMethod(upper)
  if (crsProj && inputProj && crsProj === inputProj) {
    reasons.push('same projection method')
  }

  const utmMatch = wkt.match(/UTM[_\s]*ZONE[_\s]*(\d+)[_\s]*([NS])?/i)
  if (utmMatch) {
    reasons.push(`UTM zone ${utmMatch[1]}${utmMatch[2] ?? 'N'}`)
  }

  return reasons.length > 0 ? reasons.join(', ') : 'partial match'
}

// ---------------------------------------------------------------------------
// Parameter extraction helpers
// ---------------------------------------------------------------------------

function extractDatumName(wkt: string): string | null {
  const match = wkt.match(/DATUM\s*\[\s*"([^"]+)"/i)
  if (match) return match[1].toUpperCase().replace(/[\s_-]/g, '')
  return null
}

function extractSpheroid(wkt: string): string | null {
  const match = wkt.match(/SPHEROID\s*\[\s*"([^"]+)"/i)
  if (match) return match[1].toUpperCase().replace(/[\s_-]/g, '')
  return null
}

function extractProjectionMethod(wkt: string): string | null {
  const match = wkt.match(/PROJECTION\s*\[\s*"([^"]+)"/i)
  if (match) return match[1].toUpperCase().replace(/[\s_-]/g, '')
  return null
}

function extractKeyParams(wkt: string): Record<string, number> {
  const params: Record<string, number> = {}
  const patterns: [string, RegExp][] = [
    ['central_meridian', /CENTRAL_MERIDIAN\s*,\s*(-?[\d.]+)/gi],
    ['lat_of_origin', /LATITUDE_OF_ORIGIN\s*,\s*(-?[\d.]+)/gi],
    ['scale_factor', /SCALE_FACTOR\s*,\s*([\d.]+)/gi],
    ['false_easting', /FALSE_EASTING\s*,\s*([\d.]+)/gi],
    ['false_northing', /FALSE_NORTHING\s*,\s*([\d.]+)/gi],
    ['standard_parallel_1', /STANDARD_PARALLEL_1\s*,\s*(-?[\d.]+)/gi],
    ['standard_parallel_2', /STANDARD_PARALLEL_2\s*,\s*(-?[\d.]+)/gi],
    ['latitude_of_center', /LATITUDE_OF_CENTER\s*,\s*(-?[\d.]+)/gi],
    ['longitude_of_center', /LONGITUDE_OF_CENTER\s*,\s*(-?[\d.]+)/gi],
  ]
  for (const [name, pattern] of patterns) {
    const m = pattern.exec(wkt)
    if (m) params[name] = parseFloat(m[1])
  }
  return params
}

function countMatchingParams(a: Record<string, number>, b: Record<string, number>): number {
  let count = 0
  for (const key of Object.keys(a)) {
    if (key in b && Math.abs(a[key] - b[key]) < 0.001) {
      count++
    }
  }
  return count
}

function normalizeProj4(proj4Str: string): string {
  return proj4Str
    .replace(/\s+/g, ' ')
    .replace(/\+type=crs/i, '')
    .trim()
    .toLowerCase()
}

// ---------------------------------------------------------------------------

function emptyResult(error?: string): WktMatchResult {
  return {
    exact: false,
    epsg: null,
    name: 'Unknown',
    confidence: 0,
    candidates: [],
    proj4: '',
    wkt: '',
    source: 'unknown',
    error,
  }
}
