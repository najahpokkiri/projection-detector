/**
 * CRS detection result status
 */
export type CRSStatus = 'FOUND' | 'GUESSED' | 'UNKNOWN'

/**
 * A CRS candidate with scoring information
 */
export interface CRSCandidate {
  epsg: number
  name: string
  score: number // 0-100
  evidence: string[]
}

/**
 * Axis order for geographic CRS
 */
export type AxisOrder = 'lon,lat' | 'lat,lon'

/**
 * Result of CRS detection
 */
export interface CRSResult {
  status: CRSStatus
  epsg?: number
  wkt?: string
  proj4?: string
  candidates?: CRSCandidate[]
  evidence?: string[]
  axisOrder?: AxisOrder
  axisOrderWarning?: boolean
}

/**
 * Coordinate analysis result
 */
export interface CoordinateAnalysis {
  looksLikeDegrees: boolean
  looksLikeMeters: boolean
  looksLikeFeet: boolean
  bbox: [number, number, number, number] // [minX, minY, maxX, maxY]
  centroid: [number, number]
  sampleCount: number
}

/**
 * Parsed GIS file result
 */
export interface ParseResult {
  format: 'shapefile' | 'geojson' | 'geotiff' | 'geopackage' | 'csv' | 'xlsx' | 'coordinates'
  crs: CRSResult
  features?: GeoJSON.FeatureCollection
  bbox?: [number, number, number, number]
  metadata?: Record<string, unknown>
}

/**
 * File parser options
 */
export interface ParseOptions {
  sampleSize?: number // Number of features to sample for analysis
  detectAxisSwap?: boolean // Test both X/Y and Y/X interpretations
}
