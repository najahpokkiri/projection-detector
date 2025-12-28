/**
 * Coordinate Analyzer
 *
 * Analyzes coordinate arrays to determine likely coordinate system type:
 * - Geographic (degrees): values roughly -180 to 180 / -90 to 90
 * - Projected (meters): large values typical of projected systems
 * - Projected (feet): similar to meters but different scale
 */

export interface CoordinateAnalysisResult {
  looksLikeDegrees: boolean
  looksLikeMeters: boolean
  looksLikeFeet: boolean
  bbox: [number, number, number, number] // [minX, minY, maxX, maxY]
  centroid: [number, number]
  sampleCount: number
  possibleAxisSwap: boolean
  withinWGS84Bounds: boolean
}

export interface ExtractOptions {
  sampleSize?: number
}

/**
 * Analyze coordinates to determine likely CRS type
 */
export function analyzeCoordinates(coords: [number, number][]): CoordinateAnalysisResult {
  if (coords.length === 0) {
    return {
      looksLikeDegrees: false,
      looksLikeMeters: false,
      looksLikeFeet: false,
      bbox: [0, 0, 0, 0],
      centroid: [0, 0],
      sampleCount: 0,
      possibleAxisSwap: false,
      withinWGS84Bounds: false,
    }
  }

  // Calculate bounds
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let sumX = 0
  let sumY = 0

  for (const [x, y] of coords) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
    sumX += x
    sumY += y
  }

  const bbox: [number, number, number, number] = [minX, minY, maxX, maxY]
  const centroid: [number, number] = [sumX / coords.length, sumY / coords.length]

  // Detect coordinate type based on value ranges
  const { looksLikeDegrees, withinWGS84Bounds } = detectDegrees(bbox)
  const looksLikeMeters = detectMeters(bbox)
  const looksLikeFeet = detectFeet(bbox)
  const possibleAxisSwap = detectPossibleAxisSwap(bbox)

  return {
    looksLikeDegrees,
    looksLikeMeters,
    looksLikeFeet,
    bbox,
    centroid,
    sampleCount: coords.length,
    possibleAxisSwap,
    withinWGS84Bounds,
  }
}

/**
 * Detect if coordinates look like geographic degrees
 */
function detectDegrees(bbox: [number, number, number, number]): {
  looksLikeDegrees: boolean
  withinWGS84Bounds: boolean
} {
  const [minX, minY, maxX, maxY] = bbox

  // WGS84 bounds: lon -180 to 180, lat -90 to 90
  const xInRange = minX >= -180 && maxX <= 180
  const yInRange = minY >= -90 && maxY <= 90

  // Additional check: the range shouldn't be too large for typical data
  // and values shouldn't be suspiciously round large numbers
  const xRange = maxX - minX
  const yRange = maxY - minY

  // If all values are within degree range and none are large round numbers
  const withinWGS84Bounds = xInRange && yInRange

  // To distinguish from meters, check that values are small
  // Meters typically have values > 1000
  const valuesSmall =
    Math.abs(minX) < 360 && Math.abs(maxX) < 360 && Math.abs(minY) < 360 && Math.abs(maxY) < 360

  // More restrictive: typical geographic data
  const looksLikeDegrees = withinWGS84Bounds && valuesSmall && xRange < 360 && yRange < 180

  return { looksLikeDegrees, withinWGS84Bounds }
}

/**
 * Detect if coordinates look like projected meters
 */
function detectMeters(bbox: [number, number, number, number]): boolean {
  const [minX, minY, maxX, maxY] = bbox

  // Projected coordinates in meters typically have values > 100,000
  // UTM: 166,000 to 834,000 for easting, 0 to 10,000,000 for northing
  // British National Grid: 0 to 700,000, 0 to 1,300,000
  // Web Mercator: -20,000,000 to 20,000,000

  const hasLargeValues =
    Math.abs(minX) > 1000 || Math.abs(maxX) > 1000 || Math.abs(minY) > 1000 || Math.abs(maxY) > 1000

  // Exclude values that look like feet (typically US State Plane in feet)
  // Feet values are usually in the range of millions for larger areas
  const notLikelyFeet = Math.abs(maxX) < 50000000 && Math.abs(maxY) < 50000000

  return hasLargeValues && notLikelyFeet
}

/**
 * Detect if coordinates might be in US Survey feet
 */
function detectFeet(bbox: [number, number, number, number]): boolean {
  // US State Plane in feet typically has values in the range of
  // hundreds of thousands to millions
  // California: 0 to 8,000,000 ft
  // New York: 0 to 3,000,000 ft
  const maxX = bbox[2]
  const maxY = bbox[3]

  const hasVeryLargeValues = Math.abs(maxX) > 1000000 || Math.abs(maxY) > 1000000

  // Feet values tend to be larger than meter values for same area
  // This is a heuristic - actual detection needs more context
  return hasVeryLargeValues && Math.abs(maxX) > 2000000
}

/**
 * Detect if coordinates might have swapped axes (lat/lon instead of lon/lat)
 */
function detectPossibleAxisSwap(bbox: [number, number, number, number]): boolean {
  const [minX, minY, maxX, maxY] = bbox

  // If X values look like latitude (0-90) and Y values look like longitude (abs > 90)
  // then axes might be swapped
  const xLooksLikeLatitude = minX >= -90 && maxX <= 90
  const yLooksLikeLongitude = minY < -90 || maxY > 90

  // But only if the values are in degree-like range overall
  const inDegreeRange =
    Math.abs(minX) <= 180 && Math.abs(maxX) <= 180 && Math.abs(minY) <= 180 && Math.abs(maxY) <= 180

  return inDegreeRange && xLooksLikeLatitude && !yLooksLikeLongitude

  // Actually, check if X is within lat range and Y is NOT
  // This indicates standard (lon, lat) that should work fine
  // Swap detection is when X looks like lat (-90,90) and Y is wider
}

/**
 * Extract coordinates from a GeoJSON FeatureCollection
 */
export function extractCoordinates(
  geojson: GeoJSON.FeatureCollection,
  options: ExtractOptions = {}
): [number, number][] {
  const { sampleSize = Infinity } = options
  const coords: [number, number][] = []

  for (const feature of geojson.features) {
    if (coords.length >= sampleSize) break
    // Skip features with null geometry
    if (feature.geometry === null || feature.geometry === undefined) {
      continue
    }
    extractFromGeometry(feature.geometry, coords, sampleSize)
  }

  return coords.slice(0, sampleSize)
}

/**
 * Extract coordinates from a GeoJSON geometry
 */
function extractFromGeometry(
  geometry: GeoJSON.Geometry,
  coords: [number, number][],
  limit: number
): void {
  if (coords.length >= limit) return

  switch (geometry.type) {
    case 'Point':
      coords.push([geometry.coordinates[0], geometry.coordinates[1]])
      break

    case 'MultiPoint':
    case 'LineString':
      for (const coord of geometry.coordinates) {
        if (coords.length >= limit) break
        coords.push([coord[0], coord[1]])
      }
      break

    case 'MultiLineString':
    case 'Polygon':
      for (const ring of geometry.coordinates) {
        for (const coord of ring) {
          if (coords.length >= limit) break
          coords.push([coord[0], coord[1]])
        }
      }
      break

    case 'MultiPolygon':
      for (const polygon of geometry.coordinates) {
        for (const ring of polygon) {
          for (const coord of ring) {
            if (coords.length >= limit) break
            coords.push([coord[0], coord[1]])
          }
        }
      }
      break

    case 'GeometryCollection':
      for (const geom of geometry.geometries) {
        extractFromGeometry(geom, coords, limit)
      }
      break
  }
}
