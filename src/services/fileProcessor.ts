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
import { parseCSV } from '@/services/parsers/csvParser'

/**
 * Supported file types
 */
export type FileType = 'shapefile' | 'geojson' | 'geotiff' | 'geopackage' | 'csv' | 'unknown'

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

  return 'unknown'
}

/**
 * Process a GIS file and return CRS detection results
 */
export async function processFile(file: File): Promise<ParseResult> {
  const fileType = detectFileType(file)

  switch (fileType) {
    case 'shapefile':
      return processShapefile(file)

    case 'geojson':
      return processGeoJSON(file)

    case 'geotiff':
      return processGeoTiff(file)

    case 'geopackage':
      throw new Error('GeoPackage support coming soon')

    case 'csv':
      return processCSVFile(file)

    default:
      throw new Error(
        `Unsupported file type: ${file.name}. Supported formats: Shapefile (.zip), GeoJSON, GeoTIFF, CSV`
      )
  }
}

/**
 * Process a Shapefile ZIP
 */
async function processShapefile(file: File): Promise<ParseResult> {
  const buffer = await file.arrayBuffer()
  return parseShapefile(buffer)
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
 * Process a CSV file
 */
async function processCSVFile(file: File): Promise<ParseResult> {
  const text = await file.text()
  return parseCSV(text)
}

/**
 * Validate file size (max 100MB)
 */
export function validateFileSize(file: File): { valid: boolean; error?: string } {
  const MAX_SIZE = 100 * 1024 * 1024 // 100MB

  if (file.size > MAX_SIZE) {
    return {
      valid: false,
      error: `File too large (${formatFileSize(file.size)}). Maximum allowed size is 100MB.`,
    }
  }

  return { valid: true }
}

/**
 * Format file size for display
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
