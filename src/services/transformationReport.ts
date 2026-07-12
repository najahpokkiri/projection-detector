/**
 * Transformation Report Service
 *
 * Builds a self-contained, downloadable HTML report describing:
 *   - The detected CRS (EPSG, name, WKT, PROJ4)
 *   - The WGS84 equivalent
 *   - The transformation parameters parsed from the WKT
 *     (TOWGS84, projection method, scale, rotation, translation,
 *     central meridian, false easting/northing, etc.)
 *   - A before/after coordinate sample showing a representative point
 *     in the detected CRS vs its WGS84 equivalent
 *
 * No payment wall, no signup, no network dependency.
 */

import proj4 from 'proj4'
import type { CRSResult, CRSCandidate, ParseResult } from '@/types'
import { getCRSDefinition, CRSRegistry } from '@/crs/registry'

const WGS84_EPSG = 4326
const WGS84_NAME = 'WGS 84'

// Ensure proj4 knows about all bundled tier 1 CRS definitions so that
// coordinate samples can be transformed without depending on
// transformService.ts being loaded first. Calling defs() repeatedly
// with the same key is safe (it overwrites the prior entry).
function ensureProj4Initialised(): void {
  const registry = new CRSRegistry()
  for (const crs of registry.getAllTier1()) {
    proj4.defs(`EPSG:${crs.epsg}`, crs.proj4)
  }
}

ensureProj4Initialised()

/**
 * Transformation parameters extracted from a WKT definition.
 * Any field may be absent when the WKT does not include it.
 */
export interface TransformationParameters {
  towgs84: number[] | null
  projectionMethod: string | null
  centralMeridian: number | null
  latitudeOfOrigin: number | null
  scaleFactor: number | null
  falseEasting: number | null
  falseNorthing: number | null
  standardParallels: number[]
  spheroid: { name: string; semiMajorAxis: number; inverseFlattening: number } | null
  datum: string | null
  primeMeridian: string | null
  unit: string | null
}

/**
 * A before/after coordinate sample.
 */
export interface CoordinateSample {
  source: { x: number; y: number; epsg: number; label: string }
  target: { lon: number; lat: number; epsg: number; label: string }
  note: string
}

/**
 * Full transformation report data.
 */
export interface TransformationReportData {
  generatedAt: string
  detectedCRS: {
    epsg: number | null
    name: string
    wkt: string | null
    proj4: string | null
  }
  wgs84Equivalent: {
    epsg: number
    name: string
    wkt: string
    proj4: string
  }
  isSameAsWgs84: boolean
  transformationParameters: TransformationParameters
  coordinateSample: CoordinateSample | null
  evidence: string[]
  sourceFormat: string | null
  fileName: string | null
}

/**
 * Generate the transformation report data from a CRS detection result.
 *
 * The report works from a CRSResult alone. Pass an optional ParseResult
 * to derive a representative coordinate sample from the file's bounding
 * box or first feature instead of the CRS bounds centroid.
 */
export function generateTransformationReport(
  crsResult: CRSResult,
  options?: {
    parseResult?: ParseResult
    selectedCandidate?: CRSCandidate
    fileName?: string
  }
): TransformationReportData {
  const epsg = crsResult.epsg ?? options?.selectedCandidate?.epsg ?? null
  const crsDef = epsg !== null ? getCRSDefinition(epsg) : undefined
  const wkt = crsResult.wkt ?? crsDef?.wkt ?? null
  const proj4Str = crsResult.proj4 ?? crsDef?.proj4 ?? null
  const name = crsDef?.name ?? options?.selectedCandidate?.name ?? 'Unknown CRS'

  const wgs84 = getCRSDefinition(WGS84_EPSG)
  const wgs84Name = wgs84?.name ?? WGS84_NAME

  const isSameAsWgs84 = epsg === WGS84_EPSG

  const transformationParameters = extractTransformationParameters(wkt)

  const coordinateSample = buildCoordinateSample(epsg, options?.parseResult)

  return {
    generatedAt: new Date().toISOString(),
    detectedCRS: {
      epsg,
      name,
      wkt,
      proj4: proj4Str,
    },
    wgs84Equivalent: {
      epsg: WGS84_EPSG,
      name: wgs84Name,
      wkt: wgs84?.wkt ?? '',
      proj4: wgs84?.proj4 ?? '',
    },
    isSameAsWgs84,
    transformationParameters,
    coordinateSample,
    evidence: crsResult.evidence ?? [],
    sourceFormat: options?.parseResult?.format ?? null,
    fileName: options?.fileName ?? null,
  }
}

/**
 * Extract transformation parameters from a WKT string using regex.
 * Handles both WKT1 (GEOGCS/PROJCS) and WKT2 (GEOGCRS/PROJCRS) keywords.
 */
export function extractTransformationParameters(wkt: string | null): TransformationParameters {
  if (!wkt) {
    return {
      towgs84: null,
      projectionMethod: null,
      centralMeridian: null,
      latitudeOfOrigin: null,
      scaleFactor: null,
      falseEasting: null,
      falseNorthing: null,
      standardParallels: [],
      spheroid: null,
      datum: null,
      primeMeridian: null,
      unit: null,
    }
  }

  return {
    towgs84: extractTowgs84(wkt),
    projectionMethod: extractQuoted(wkt, 'PROJECTION', 'METHOD'),
    centralMeridian: extractParameter(
      wkt,
      'central_meridian',
      'longitude_of_centre',
      'longitude_of_natural_origin',
      'Longitude of natural origin'
    ),
    latitudeOfOrigin: extractParameter(
      wkt,
      'latitude_of_origin',
      'latitude_of_centre',
      'latitude_of_natural_origin',
      'Latitude of natural origin'
    ),
    scaleFactor: extractParameter(
      wkt,
      'scale_factor',
      'scale_factor_at_natural_origin',
      'Scale factor at natural origin'
    ),
    falseEasting: extractParameter(wkt, 'false_easting', 'False easting'),
    falseNorthing: extractParameter(wkt, 'false_northing', 'False northing'),
    standardParallels: extractStandardParallels(wkt),
    spheroid: extractSpheroid(wkt),
    datum: extractQuoted(wkt, 'DATUM', 'EDATUM', 'TDATUM'),
    primeMeridian: extractQuoted(wkt, 'PRIMEM'),
    unit: extractLastQuoted(wkt, 'UNIT', 'LENGTHUNIT', 'ANGLEUNIT'),
  }
}

/**
 * Extract TOWGS84 parameters (3 or 7 parameter transformation).
 */
function extractTowgs84(wkt: string): number[] | null {
  const match = wkt.match(/TOWGS84\s*\[([^\]]+)\]/i)
  if (!match) return null
  const parts = match[1]
    .split(',')
    .map((p) => parseFloat(p.trim()))
    .filter((n) => !Number.isNaN(n))
  if (parts.length < 3) return null
  return parts
}

/**
 * Extract a quoted value (e.g. PROJECTION["Transverse_Mercator"]).
 */
function extractQuoted(wkt: string, ...keywords: string[]): string | null {
  for (const kw of keywords) {
    const re = new RegExp(`${kw}\\s*\\[\\s*"([^"]+)"`, 'i')
    const match = wkt.match(re)
    if (match) return match[1]
  }
  return null
}

/**
 * Extract the last quoted value for the given keywords.
 *
 * Used for UNIT keywords in WKT, where the first occurrence (inside the
 * nested GEOGCS) is the angular unit (degree) and the last occurrence
 * (the outermost CRS) is the linear unit (metre). For a geographic CRS
 * there is only one UNIT, so the last match is still correct.
 *
 * Finds the match with the highest index across all keywords so the
 * outermost element always wins regardless of keyword ordering.
 */
function extractLastQuoted(wkt: string, ...keywords: string[]): string | null {
  let bestValue: string | null = null
  let bestIndex = -1
  for (const kw of keywords) {
    const re = new RegExp(`${kw}\\s*\\[\\s*"([^"]+)"`, 'gi')
    let match: RegExpExecArray | null
    while ((match = re.exec(wkt)) !== null) {
      if (match.index > bestIndex) {
        bestIndex = match.index
        bestValue = match[1]
      }
    }
  }
  return bestValue
}

/**
 * Extract a numeric PARAMETER value.
 * Handles WKT1 (PARAMETER["central_meridian", 9]) and
 * WKT2 (PARAMETER["Longitude of natural origin", 9], ANGLEUNIT degrees).
 */
function extractParameter(wkt: string, ...names: string[]): number | null {
  for (const name of names) {
    const re = new RegExp(`PARAMETER\\s*\\[\\s*"${escapeRegex(name)}"\\s*,\\s*(-?[\\d.]+)`, 'i')
    const match = wkt.match(re)
    if (match) return parseFloat(match[1])
  }
  return null
}

/**
 * Extract standard parallels (1 and 2) for conic projections.
 */
function extractStandardParallels(wkt: string): number[] {
  const sp1 = extractParameter(
    wkt,
    'standard_parallel_1',
    'standard_parallel',
    'Standard parallel 1'
  )
  const sp2 = extractParameter(wkt, 'standard_parallel_2', 'Standard parallel 2')
  const out: number[] = []
  if (sp1 !== null) out.push(sp1)
  if (sp2 !== null) out.push(sp2)
  return out
}

/**
 * Extract the spheroid definition (name, semi-major axis, inverse flattening).
 */
function extractSpheroid(
  wkt: string
): { name: string; semiMajorAxis: number; inverseFlattening: number } | null {
  const match = wkt.match(
    /(?:SPHEROID|ELLIPSOID)\s*\[\s*"([^"]+)"\s*,\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)/i
  )
  if (!match) return null
  return {
    name: match[1],
    semiMajorAxis: parseFloat(match[2]),
    inverseFlattening: parseFloat(match[3]),
  }
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Build a before/after coordinate sample.
 *
 * Preference order for the source point:
 *   1. Centroid of the file's bounding box (when a ParseResult is provided)
 *   2. First feature coordinate (when features are available)
 *   3. Centroid of the CRS bounds from the registry
 *   4. The origin (0,0) of the projected CRS
 *
 * The target is the WGS84 equivalent computed via proj4.
 */
function buildCoordinateSample(
  epsg: number | null,
  parseResult?: ParseResult
): CoordinateSample | null {
  if (epsg === null) return null

  const sourcePoint = pickSourcePoint(epsg, parseResult)
  if (!sourcePoint) return null

  // When the detected CRS is WGS84, the "after" equals the "before"
  if (epsg === WGS84_EPSG) {
    return {
      source: { x: sourcePoint[0], y: sourcePoint[1], epsg, label: 'Detected CRS' },
      target: { lon: sourcePoint[0], lat: sourcePoint[1], epsg: WGS84_EPSG, label: 'WGS 84' },
      note: 'Detected CRS is WGS 84 — no transformation required.',
    }
  }

  // proj4 is initialised with the Tier 1 registry in transformService.ts.
  // Ensure the definition exists before transforming.
  const crsDef = getCRSDefinition(epsg)
  if (!crsDef) {
    return {
      source: { x: sourcePoint[0], y: sourcePoint[1], epsg, label: 'Detected CRS' },
      target: { lon: sourcePoint[0], lat: sourcePoint[1], epsg: WGS84_EPSG, label: 'WGS 84' },
      note: `EPSG:${epsg} is not in the bundled registry — transformation unavailable, coordinates shown as-is.`,
    }
  }

  try {
    const [lon, lat] = proj4(`EPSG:${epsg}`, `EPSG:${WGS84_EPSG}`, sourcePoint) as [number, number]
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      throw new Error('non-finite result')
    }
    return {
      source: {
        x: sourcePoint[0],
        y: sourcePoint[1],
        epsg,
        label: `EPSG:${epsg} (${crsDef.name})`,
      },
      target: { lon, lat, epsg: WGS84_EPSG, label: 'WGS 84' },
      note: `Point transformed from EPSG:${epsg} to EPSG:${WGS84_EPSG} using proj4.`,
    }
  } catch {
    return {
      source: { x: sourcePoint[0], y: sourcePoint[1], epsg, label: `EPSG:${epsg}` },
      target: { lon: sourcePoint[0], lat: sourcePoint[1], epsg: WGS84_EPSG, label: 'WGS 84' },
      note: 'Transformation via proj4 failed for this point — coordinates shown as-is.',
    }
  }
}

/**
 * Pick a representative source point for the coordinate sample.
 */
function pickSourcePoint(epsg: number, parseResult?: ParseResult): [number, number] | null {
  // 1. Centroid of the file bbox
  if (parseResult?.bbox) {
    const [minX, minY, maxX, maxY] = parseResult.bbox
    if (
      Number.isFinite(minX) &&
      Number.isFinite(maxX) &&
      Number.isFinite(minY) &&
      Number.isFinite(maxY)
    ) {
      return [(minX + maxX) / 2, (minY + maxY) / 2]
    }
  }

  // 2. First feature coordinate
  if (parseResult?.features && parseResult.features.features.length > 0) {
    const first = parseResult.features.features[0].geometry
    const coord = firstCoordinate(first)
    if (coord) return coord
  }

  // 3. Centroid of the CRS bounds
  const crsDef = getCRSDefinition(epsg)
  if (crsDef) {
    const [minX, minY, maxX, maxY] = crsDef.bounds
    return [(minX + maxX) / 2, (minY + maxY) / 2]
  }

  // 4. Origin
  return [0, 0]
}

function firstCoordinate(geometry: GeoJSON.Geometry | null): [number, number] | null {
  if (!geometry) return null
  switch (geometry.type) {
    case 'Point':
      return [geometry.coordinates[0], geometry.coordinates[1]]
    case 'MultiPoint':
    case 'LineString':
      return geometry.coordinates.length > 0
        ? [geometry.coordinates[0][0], geometry.coordinates[0][1]]
        : null
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates.length > 0 && geometry.coordinates[0].length > 0
        ? [geometry.coordinates[0][0][0], geometry.coordinates[0][0][1]]
        : null
    case 'MultiPolygon':
      return geometry.coordinates.length > 0 &&
        geometry.coordinates[0].length > 0 &&
        geometry.coordinates[0][0].length > 0
        ? [geometry.coordinates[0][0][0][0], geometry.coordinates[0][0][0][1]]
        : null
    case 'GeometryCollection':
      return geometry.geometries.length > 0 ? firstCoordinate(geometry.geometries[0]) : null
    default:
      return null
  }
}

/**
 * Generate a self-contained HTML document from the report data.
 */
export function generateTransformationReportHtml(report: TransformationReportData): string {
  const params = report.transformationParameters
  const sample = report.coordinateSample

  const paramsRows: Array<[string, string]> = []
  if (params.towgs84) paramsRows.push(['TOWGS84', params.towgs84.join(', ')])
  if (params.projectionMethod) paramsRows.push(['Projection method', params.projectionMethod])
  if (params.centralMeridian !== null)
    paramsRows.push(['Central meridian', String(params.centralMeridian)])
  if (params.latitudeOfOrigin !== null)
    paramsRows.push(['Latitude of origin', String(params.latitudeOfOrigin)])
  if (params.scaleFactor !== null) paramsRows.push(['Scale factor', String(params.scaleFactor)])
  if (params.falseEasting !== null) paramsRows.push(['False easting', String(params.falseEasting)])
  if (params.falseNorthing !== null)
    paramsRows.push(['False northing', String(params.falseNorthing)])
  if (params.standardParallels.length > 0)
    paramsRows.push(['Standard parallels', params.standardParallels.join(', ')])
  if (params.spheroid)
    paramsRows.push([
      'Spheroid',
      `${params.spheroid.name} (a=${params.spheroid.semiMajorAxis}, 1/f=${params.spheroid.inverseFlattening})`,
    ])
  if (params.datum) paramsRows.push(['Datum', params.datum])
  if (params.primeMeridian) paramsRows.push(['Prime meridian', params.primeMeridian])
  if (params.unit) paramsRows.push(['Unit', params.unit])

  const escapeHtml = (s: string): string =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

  const formatCoord = (n: number): string => n.toFixed(6)

  const detectedWkt = report.detectedCRS.wkt
    ? `<pre class="wkt">${escapeHtml(report.detectedCRS.wkt)}</pre>`
    : '<p class="muted">No WKT available</p>'

  const detectedProj4 = report.detectedCRS.proj4
    ? `<pre class="proj4">${escapeHtml(report.detectedCRS.proj4)}</pre>`
    : '<p class="muted">No PROJ4 string available</p>'

  const paramsTable =
    paramsRows.length > 0
      ? `<table class="params"><tbody>${paramsRows
          .map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`)
          .join('')}</tbody></table>`
      : '<p class="muted">No transformation parameters present in the WKT.</p>'

  const sampleBlock = sample
    ? `<div class="sample">
         <div class="coord-card">
           <h3>Before — ${escapeHtml(sample.source.label)} (EPSG:${sample.source.epsg})</h3>
           <code>X: ${formatCoord(sample.source.x)}<br>Y: ${formatCoord(sample.source.y)}</code>
         </div>
         <div class="arrow">→</div>
         <div class="coord-card">
           <h3>After — ${escapeHtml(sample.target.label)} (EPSG:${sample.target.epsg})</h3>
           <code>Lon: ${formatCoord(sample.target.lon)}<br>Lat: ${formatCoord(sample.target.lat)}</code>
         </div>
       </div>
       <p class="note">${escapeHtml(sample.note)}</p>`
    : '<p class="muted">No coordinate sample available.</p>'

  const evidenceBlock =
    report.evidence.length > 0
      ? `<section>
           <h2>Detection Evidence</h2>
           <ul class="evidence">
             ${report.evidence.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
           </ul>
         </section>`
      : ''

  const headerMeta: Array<[string, string]> = []
  if (report.fileName) headerMeta.push(['File', report.fileName])
  if (report.sourceFormat) headerMeta.push(['Format', report.sourceFormat])
  headerMeta.push(['Generated', report.generatedAt])
  const metaRow = headerMeta
    .map(
      ([k, v]) => `<span class="meta"><strong>${escapeHtml(k)}:</strong> ${escapeHtml(v)}</span>`
    )
    .join('')

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Transformation Report — ${
    report.detectedCRS.epsg !== null ? `EPSG:${report.detectedCRS.epsg}` : 'Unknown CRS'
  }</title>
  <style>
    :root { color-scheme: light; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      max-width: 900px;
      margin: 0 auto;
      padding: 32px 20px;
      color: #1e293b;
      background: #f8fafc;
      line-height: 1.6;
    }
    h1 { font-size: 1.75rem; margin: 0 0 8px; color: #0f172a; }
    h2 { font-size: 1.25rem; margin: 32px 0 12px; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    h3 { font-size: 1rem; margin: 0 0 8px; color: #334155; }
    .meta { display: inline-block; margin-right: 16px; font-size: 0.875rem; color: #64748b; }
    .meta strong { color: #475569; }
    section { margin-bottom: 24px; }
    .crs-card {
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 16px;
      margin-bottom: 12px;
    }
    .crs-card .epsg {
      display: inline-block;
      font-family: monospace;
      font-size: 0.75rem;
      font-weight: 700;
      background: #e0f2fe;
      color: #0369a1;
      padding: 2px 8px;
      border-radius: 4px;
      margin-bottom: 8px;
    }
    .crs-card .name { font-size: 1.1rem; font-weight: 600; color: #0f172a; }
    pre {
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 12px;
      font-family: 'SF Mono', Monaco, Consolas, monospace;
      font-size: 0.75rem;
      white-space: pre-wrap;
      word-break: break-word;
      overflow-x: auto;
      margin: 8px 0 0;
    }
    .proj4 { color: #7c3aed; }
    .params { width: 100%; border-collapse: collapse; margin-top: 8px; }
    .params th, .params td {
      text-align: left;
      padding: 8px 12px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 0.875rem;
    }
    .params th { width: 200px; color: #475569; font-weight: 600; }
    .sample { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .coord-card {
      flex: 1;
      min-width: 220px;
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 16px;
    }
    .coord-card code {
      font-family: monospace;
      font-size: 0.9rem;
      color: #0f172a;
      display: block;
      line-height: 1.8;
    }
    .arrow { font-size: 1.5rem; color: #3b82f6; font-weight: 700; }
    .note { font-size: 0.8125rem; color: #64748b; margin-top: 8px; font-style: italic; }
    .muted { color: #94a3b8; font-style: italic; }
    .evidence { padding-left: 20px; }
    .evidence li { margin-bottom: 4px; font-size: 0.875rem; color: #475569; }
    .badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 999px;
      margin-left: 8px;
      background: #dcfce7;
      color: #166534;
    }
    footer {
      margin-top: 40px;
      padding-top: 16px;
      border-top: 1px solid #e2e8f0;
      font-size: 0.75rem;
      color: #94a3b8;
      text-align: center;
    }
  </style>
</head>
<body>
  <header>
    <h1>Transformation Report</h1>
    <div>${metaRow}</div>
  </header>

  <section>
    <h2>Detected CRS</h2>
    <div class="crs-card">
      <span class="epsg">EPSG:${report.detectedCRS.epsg ?? 'unknown'}</span>
      <div class="name">
        ${escapeHtml(report.detectedCRS.name)}
        ${report.isSameAsWgs84 ? '<span class="badge">Same as WGS 84</span>' : ''}
      </div>
      ${detectedWkt}
      <h3>PROJ4</h3>
      ${detectedProj4}
    </div>
  </section>

  <section>
    <h2>WGS 84 Equivalent</h2>
    <div class="crs-card">
      <span class="epsg">EPSG:${report.wgs84Equivalent.epsg}</span>
      <div class="name">${escapeHtml(report.wgs84Equivalent.name)}</div>
      <pre class="wkt">${escapeHtml(report.wgs84Equivalent.wkt)}</pre>
      <h3>PROJ4</h3>
      <pre class="proj4">${escapeHtml(report.wgs84Equivalent.proj4)}</pre>
    </div>
  </section>

  <section>
    <h2>Transformation Parameters <span style="font-weight:400;font-size:.875rem;color:#64748b;">(parsed from WKT)</span></h2>
    ${paramsTable}
  </section>

  <section>
    <h2>Coordinate Sample</h2>
    ${sampleBlock}
  </section>

  ${evidenceBlock}

  <footer>
    Generated by Projection Finder — a free, browser-only CRS detector.<br>
    Files never leave your device. ${escapeHtml(report.generatedAt)}
  </footer>
</body>
</html>`
}

/**
 * Download the transformation report as a self-contained HTML file.
 */
export function downloadTransformationReport(
  crsResult: CRSResult,
  options?: {
    parseResult?: ParseResult
    selectedCandidate?: CRSCandidate
    fileName?: string
  }
): void {
  const report = generateTransformationReport(crsResult, options)
  const html = generateTransformationReportHtml(report)

  const baseName = options?.fileName?.replace(/\.[^.]+$/, '') ?? 'transformation'
  const epsgSuffix = crsResult.epsg ?? 'unknown'
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = `${baseName}_EPSG${epsgSuffix}_report.html`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
