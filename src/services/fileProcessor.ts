/**
 * File Processor Service
 *
 * Orchestrates file parsing based on file type.
 * Routes files to appropriate parsers and handles errors.
 */

import type { ParseResult } from '@/types'
import { parseGeoTiff } from '@/services/parsers/geotiffParser'
import { parseGeoPackage } from '@/services/parsers/geopackageParser'
import { parseXLSX } from '@/services/parsers/xlsxParser'
import { parseInWorker } from '@/workers/conversionClient'

/**
 * Supported file types
 */
export type FileType =
  | 'shapefile'
  | 'geojson'
  | 'geotiff'
  | 'geopackage'
  | 'csv'
  | 'xlsx'
  | 'unknown'

/**
 * Detect file type from file extension and MIME type
 */
export function detectFileType(file: File): FileType {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()

  // Shapefile (ZIP)
  if (
    name.endsWith('.zip') ||
    type === 'application/zip' ||
    type === 'application/x-zip-compressed'
  ) {
    return 'shapefile'
  }

  // GeoJSON
  if (name.endsWith('.geojson') || name.endsWith('.json')) {
    return 'geojson'
  }

  // GeoTIFF
  if (name.endsWith('.tif') || name.endsWith('.tiff') || type === 'image/tiff') {
    return 'geotiff'
  }

  // GeoPackage
  if (name.endsWith('.gpkg')) {
    return 'geopackage'
  }

  // CSV
  if (name.endsWith('.csv') || type === 'text/csv') {
    return 'csv'
  }

  // XLSX/XLS (Excel)
  if (
    name.endsWith('.xlsx') ||
    name.endsWith('.xls') ||
    type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
    type === 'application/vnd.ms-excel'
  ) {
    return 'xlsx'
  }

  return 'unknown'
}

/**
 * Options for file processing
 */
export interface ProcessOptions {
  lightweight?: boolean
}

/**
 * Process a GIS file and return CRS detection results
 */
export async function processFile(file: File, options?: ProcessOptions): Promise<ParseResult> {
  const fileType = detectFileType(file)
  const lightweight = options?.lightweight ?? shouldUseLightweightMode(file)

  switch (fileType) {
    case 'shapefile':
      return processShapefile(file, lightweight)

    case 'geojson':
      return processGeoJSON(file)

    case 'geotiff':
      return processGeoTiff(file)

    case 'geopackage':
      return processGeoPackage(file)

    case 'csv':
      return processCSVFile(file)

    case 'xlsx':
      return processXLSXFile(file)

    default:
      throw new Error(
        `Unsupported file type: ${file.name}. Supported formats: Shapefile (.zip), GeoJSON, GeoTIFF, GeoPackage (.gpkg), CSV, Excel (.xlsx/.xls)`
      )
  }
}

/**
 * Process a Shapefile ZIP
 */
async function processShapefile(file: File, lightweight: boolean): Promise<ParseResult> {
  const buffer = await file.arrayBuffer()
  if (lightweight) throw new Error('Shapefile exceeds the accepted local Worker threshold')
  return parseInWorker('shapefile', buffer, { fileName: file.name }).promise
}

/**
 * Process a GeoJSON file
 */
async function processGeoJSON(file: File): Promise<ParseResult> {
  return parseInWorker('geojson', await file.arrayBuffer(), { fileName: file.name }).promise
}

/**
 * Process a GeoTIFF file
 */
async function processGeoTiff(file: File): Promise<ParseResult> {
  const buffer = await file.arrayBuffer()
  return parseGeoTiff(buffer)
}

/**
 * Process a GeoPackage file
 */
async function processGeoPackage(file: File): Promise<ParseResult> {
  const buffer = await file.arrayBuffer()
  return parseGeoPackage(buffer)
}

/**
 * Process a CSV file
 */
async function processCSVFile(file: File): Promise<ParseResult> {
  return parseInWorker('csv', await file.arrayBuffer(), { fileName: file.name }).promise
}

/**
 * Process an XLSX/XLS file
 */
async function processXLSXFile(file: File): Promise<ParseResult> {
  const buffer = await file.arrayBuffer()
  return parseXLSX(buffer)
}

/**
 * Size thresholds for file processing
 */
// PG-00 safety cap. PG-01 replaces this with measured per-format/browser thresholds.
// Do not advertise a larger universal browser limit before that evidence exists.
const MAX_UNBENCHMARKED_LOCAL_BYTES = 100 * 1024 * 1024

/**
 * Validate file size and determine processing mode
 */
export function validateFileSize(file: File): {
  valid: boolean
  error?: string
  lightweight?: boolean
  warning?: string
} {
  if (file.size > MAX_UNBENCHMARKED_LOCAL_BYTES) {
    return {
      valid: false,
      error: `File too large for the currently accepted local path (${formatFileSize(file.size)}). The temporary safety limit is 100 MB until browser benchmarks establish format-specific limits.`,
    }
  }

  return { valid: true }
}

/**
 * Check if file should use lightweight mode
 */
export function shouldUseLightweightMode(file: File): boolean {
  return file.size > MAX_UNBENCHMARKED_LOCAL_BYTES
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
