/**
 * File Processor Service
 *
 * Orchestrates file parsing based on file type.
 * Routes files to appropriate parsers and handles errors.
 */

import type { ParseResult } from '@/types'
import { parseShapefile } from '@/services/parsers/shapefileParser'
import { parseGeoJSON } from '@/services/parsers/geojsonParser'
import { parseGeoTiff } from '@/services/parsers/geotiffParser'
import { parseGeoPackage } from '@/services/parsers/geopackageParser'
import { parseCSV } from '@/services/parsers/csvParser'
import { parseXLSX } from '@/services/parsers/xlsxParser'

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
  return parseShapefile(buffer, { lightweight })
}

/**
 * Process a GeoJSON file
 */
async function processGeoJSON(file: File): Promise<ParseResult> {
  const text = await file.text()
  return parseGeoJSON(text)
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
  const text = await file.text()
  return parseCSV(text)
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
const LIGHTWEIGHT_THRESHOLD = 100 * 1024 * 1024 // 100MB - use lightweight mode above this
const MAX_SIZE = 2 * 1024 * 1024 * 1024 // 2GB - absolute maximum

/**
 * Validate file size and determine processing mode
 */
export function validateFileSize(file: File): {
  valid: boolean
  error?: string
  lightweight?: boolean
  warning?: string
} {
  if (file.size > MAX_SIZE) {
    return {
      valid: false,
      error: `File too large (${formatFileSize(file.size)}). Maximum supported size is 2GB.`,
    }
  }

  if (file.size > LIGHTWEIGHT_THRESHOLD) {
    return {
      valid: true,
      lightweight: true,
      warning: `Large file (${formatFileSize(file.size)}). Using lightweight mode - CRS will be detected but features won't be loaded for map preview.`,
    }
  }

  return { valid: true }
}

/**
 * Check if file should use lightweight mode
 */
export function shouldUseLightweightMode(file: File): boolean {
  return file.size > LIGHTWEIGHT_THRESHOLD
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
