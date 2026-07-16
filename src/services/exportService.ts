/**
 * Export Service
 *
 * Handles exporting CRS data in various formats:
 * - Copy WKT to clipboard
 * - Copy PROJ4 string to clipboard
 * - Download .prj file
 * - Export JSON case report
 */

import type { ParseResult, CRSCandidate } from '@/types'
import { getCRSDefinition } from '@/crs/registry'
import { canTransform, transformFeaturesToWGS84 } from './transformService'

/**
 * Copy text to clipboard
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Fallback for older browsers
    try {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
      return true
    } catch {
      return false
    }
  }
}

/**
 * Copy WKT string to clipboard
 */
export async function copyWKT(wkt: string): Promise<boolean> {
  return copyToClipboard(wkt)
}

/**
 * Copy PROJ4 string to clipboard
 */
export async function copyProj4(proj4: string): Promise<boolean> {
  return copyToClipboard(proj4)
}

/**
 * Download a file with the given content
 */
export function downloadFile(
  content: string,
  filename: string,
  mimeType: string = 'text/plain'
): void {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  URL.revokeObjectURL(url)
}

/**
 * Download a .prj file
 */
export function downloadPrjFile(wkt: string, epsg?: number): void {
  const filename = epsg ? `EPSG_${epsg}.prj` : 'projection.prj'
  downloadFile(wkt, filename, 'text/plain')
}

/**
 * Generate a case report for the detection result
 */
export interface CaseReport {
  timestamp: string
  fileName: string
  format: ParseResult['format']
  crsStatus: 'FOUND' | 'GUESSED' | 'UNKNOWN'
  detectedCRS?: {
    epsg: number
    name: string
    wkt?: string
    proj4?: string
  }
  candidates?: Array<{
    epsg: number
    name: string
    score: number
    evidence: string[]
  }>
  selectedCandidate?: {
    epsg: number
    name: string
    score: number
  }
  evidence: string[]
  bbox?: [number, number, number, number]
  metadata?: Record<string, unknown>
}

/**
 * Generate a case report JSON
 */
export function generateCaseReport(
  result: ParseResult,
  fileName: string,
  selectedCandidate?: CRSCandidate
): CaseReport {
  const report: CaseReport = {
    timestamp: new Date().toISOString(),
    fileName,
    format: result.format,
    crsStatus: result.crs.status,
    evidence: result.crs.evidence ?? [],
  }

  // Add detected CRS info if FOUND
  if (result.crs.status === 'FOUND' && result.crs.epsg) {
    const crsDef = getCRSDefinition(result.crs.epsg)
    report.detectedCRS = {
      epsg: result.crs.epsg,
      name: crsDef?.name ?? 'Unknown',
      wkt: result.crs.wkt,
      proj4: result.crs.proj4,
    }
  }

  // Add candidates if GUESSED
  if (result.crs.status === 'GUESSED' && result.crs.candidates) {
    report.candidates = result.crs.candidates.map((c) => ({
      epsg: c.epsg,
      name: c.name,
      score: c.score,
      evidence: c.evidence,
    }))
  }

  // Add selected candidate
  if (selectedCandidate) {
    report.selectedCandidate = {
      epsg: selectedCandidate.epsg,
      name: selectedCandidate.name,
      score: selectedCandidate.score,
    }
  }

  // Add bbox if available
  if (result.bbox) {
    report.bbox = result.bbox
  }

  // Add metadata if available
  if (result.metadata) {
    report.metadata = result.metadata
  }

  return report
}

/**
 * Download case report as JSON
 */
export function downloadCaseReport(
  result: ParseResult,
  fileName: string,
  selectedCandidate?: CRSCandidate
): void {
  const report = generateCaseReport(result, fileName, selectedCandidate)
  const json = JSON.stringify(report, null, 2)

  const baseName = fileName.replace(/\.[^.]+$/, '')
  downloadFile(json, `${baseName}_crs_report.json`, 'application/json')
}

/**
 * Get export options based on CRS result
 */
export interface ExportOptions {
  canCopyWKT: boolean
  canCopyProj4: boolean
  canDownloadPrj: boolean
  canDownloadReport: boolean
  canDownloadGeoJSON: boolean
}

export function getExportOptions(
  result: ParseResult,
  selectedCandidate?: CRSCandidate
): ExportOptions {
  const hasWKT =
    Boolean(result.crs.wkt) ||
    Boolean(selectedCandidate && getCRSDefinition(selectedCandidate.epsg)?.wkt)
  const hasProj4 =
    Boolean(result.crs.proj4) ||
    Boolean(selectedCandidate && getCRSDefinition(selectedCandidate.epsg)?.proj4)

  // Can export GeoJSON if we have features and a known CRS
  const hasFeatures = Boolean(result.features && result.features.features.length > 0)
  const sourceEPSG = result.crs.epsg ?? selectedCandidate?.epsg
  const hasTransformableEpsg = sourceEPSG !== undefined && canTransform(sourceEPSG)

  return {
    canCopyWKT: hasWKT,
    canCopyProj4: hasProj4,
    canDownloadPrj: hasWKT,
    canDownloadReport: true,
    canDownloadGeoJSON: hasFeatures && hasTransformableEpsg,
  }
}

/**
 * Get WKT for result or selected candidate
 */
export function getWKT(result: ParseResult, selectedCandidate?: CRSCandidate): string | undefined {
  if (result.crs.wkt) {
    return result.crs.wkt
  }
  if (selectedCandidate) {
    return getCRSDefinition(selectedCandidate.epsg)?.wkt
  }
  return undefined
}

/**
 * Get PROJ4 string for result or selected candidate
 */
export function getProj4(
  result: ParseResult,
  selectedCandidate?: CRSCandidate
): string | undefined {
  if (result.crs.proj4) {
    return result.crs.proj4
  }
  if (selectedCandidate) {
    return getCRSDefinition(selectedCandidate.epsg)?.proj4
  }
  return undefined
}

/**
 * Generate GeoJSON with coordinates transformed to WGS84
 */
export function generateGeoJSONExport(
  result: ParseResult,
  sourceEPSG?: number
): GeoJSON.FeatureCollection | null {
  // Need features and a bundled source CRS definition to reproject.
  if (!result.features || sourceEPSG === undefined || !canTransform(sourceEPSG)) {
    return null
  }

  try {
    return transformFeaturesToWGS84(result.features, sourceEPSG)
  } catch {
    // A failed transform must never be serialized as a WGS84 artifact.
    return null
  }
}

/**
 * Download GeoJSON file with coordinates transformed to WGS84
 */
export function downloadGeoJSON(
  result: ParseResult,
  fileName: string,
  sourceEPSG?: number
): boolean {
  const geojson = generateGeoJSONExport(result, sourceEPSG)

  if (!geojson) {
    return false
  }

  const json = JSON.stringify(geojson, null, 2)
  const baseName = fileName.replace(/\.[^.]+$/, '')
  downloadFile(json, `${baseName}_wgs84.geojson`, 'application/geo+json')

  return true
}
