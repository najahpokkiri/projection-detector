/**
 * Shapefile Parser
 *
 * Parses Shapefile ZIP archives and extracts:
 * - Geometry from .shp file (via shpjs)
 * - CRS from .prj file if present
 * - Attribute data from .dbf file
 *
 * Status is FOUND if .prj exists, GUESSED otherwise.
 *
 * Lightweight mode: Only extracts .prj and .shp header (bbox) without loading features.
 * This allows CRS detection for very large files (100MB+) that would crash the browser.
 */

import shp from 'shpjs'
import type { ParseResult, CRSResult, CRSCandidate } from '@/types'
import {
  getCRSDefinition,
  CRSRegistry,
  scoreCRSByCentroid,
  inferRegionFromCoordinates,
} from '@/crs/registry'
import { analyzeCoordinates, extractCoordinates } from '@/services/detection/coordinateAnalyzer'

/**
 * Options for shapefile parsing
 */
export interface ShapefileParseOptions {
  /** If true, only extract CRS info without loading features (for large files) */
  lightweight?: boolean
}

/**
 * Parse a Shapefile from a ZIP ArrayBuffer
 */
export async function parseShapefile(
  buffer: ArrayBuffer,
  options?: ShapefileParseOptions
): Promise<ParseResult> {
  const lightweight = options?.lightweight ?? false

  // Try to extract .prj content from the ZIP first (this is always lightweight)
  // Note: many ZIPs use "data descriptors" (sizes not present in local headers),
  // so we must rely on the central directory to locate/read entries reliably.
  const prjExtraction = await extractPrjFromZip(buffer)
  const prjContent = prjExtraction.content

  // In lightweight mode, skip loading full features
  if (lightweight) {
    return parseLightweight(buffer, prjContent, prjExtraction.evidence)
  }

  // Full parsing mode: load all features
  const geojson = await parseShpBuffer(buffer)
  const featureCollection = normalizeToFeatureCollection(geojson)

  // Determine CRS
  let crs: CRSResult

  if (prjContent) {
    // Parse the .prj WKT content
    const prjResult = parsePrjContent(prjContent)
    const crsDef = prjResult.epsg ? getCRSDefinition(prjResult.epsg) : undefined

    crs = {
      status: 'FOUND',
      epsg: prjResult.epsg ?? undefined,
      wkt: prjResult.wkt,
      proj4: crsDef?.proj4,
      evidence: ['CRS extracted from .prj file', ...prjExtraction.evidence],
    }
  } else {
    // No .prj file - analyze coordinates to guess
    const coords = extractCoordinates(featureCollection, { sampleSize: 100 })
    const analysis = analyzeCoordinates(coords)

    if (coords.length === 0) {
      crs = {
        status: 'UNKNOWN',
        evidence: ['No features to analyze', ...prjExtraction.evidence],
      }
    } else if (analysis.looksLikeDegrees) {
      // Could be WGS84 but we can't be sure without .prj
      const candidates = generateGeographicCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          ...prjExtraction.evidence,
          'Coordinates appear to be geographic (degrees)',
          `Bounding box: [${analysis.bbox.join(', ')}]`,
        ],
      }
    } else {
      // Projected coordinates
      const candidates = generateProjectedCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          ...prjExtraction.evidence,
          'Coordinates appear to be projected',
          `Bounding box: [${analysis.bbox.join(', ')}]`,
        ],
      }
    }
  }

  // Calculate bbox
  const coords = extractCoordinates(featureCollection)
  let bbox: [number, number, number, number] | undefined
  if (coords.length > 0) {
    const analysis = analyzeCoordinates(coords)
    bbox = analysis.bbox
  }

  return {
    format: 'shapefile',
    crs,
    features: featureCollection,
    bbox,
    metadata: {
      featureCount: featureCollection.features.length,
    },
  }
}

/**
 * Parse shp buffer using shpjs
 */
async function parseShpBuffer(
  buffer: ArrayBuffer
): Promise<GeoJSON.FeatureCollection | GeoJSON.GeoJsonObject> {
  const result = await shp(buffer)

  // shpjs can return a single FeatureCollection or an array of them
  if (Array.isArray(result)) {
    // Multiple layers - combine into one
    const allFeatures: GeoJSON.Feature[] = []
    for (const fc of result) {
      if (fc.type === 'FeatureCollection') {
        allFeatures.push(...fc.features)
      }
    }
    return {
      type: 'FeatureCollection',
      features: allFeatures,
    } as GeoJSON.FeatureCollection
  }

  return result
}

/**
 * Normalize any GeoJSON to FeatureCollection
 */
function normalizeToFeatureCollection(geojson: GeoJSON.GeoJsonObject): GeoJSON.FeatureCollection {
  if (geojson.type === 'FeatureCollection') {
    return geojson as GeoJSON.FeatureCollection
  }

  if (geojson.type === 'Feature') {
    return {
      type: 'FeatureCollection',
      features: [geojson as GeoJSON.Feature],
    }
  }

  // It's a raw geometry
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: geojson as GeoJSON.Geometry,
      },
    ],
  }
}

/**
 * Lightweight parsing mode - only extract CRS and bbox from headers
 * Does not load features into memory (safe for large files)
 */
async function parseLightweight(
  buffer: ArrayBuffer,
  prjContent: string | null,
  prjEvidence: string[]
): Promise<ParseResult> {
  // Extract .shp header for bounding box
  const shpHeader = await extractShpHeaderFromZip(buffer)
  const bbox = shpHeader?.bbox

  let crs: CRSResult

  if (prjContent) {
    // Parse the .prj WKT content - we have a definitive CRS
    const prjResult = parsePrjContent(prjContent)
    const crsDef = prjResult.epsg ? getCRSDefinition(prjResult.epsg) : undefined

    crs = {
      status: 'FOUND',
      epsg: prjResult.epsg ?? undefined,
      wkt: prjResult.wkt,
      proj4: crsDef?.proj4,
      evidence: ['CRS extracted from .prj file', ...prjEvidence],
    }
  } else if (bbox) {
    // No .prj but we have bbox - use it to guess CRS
    const centroid: [number, number] = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2]
    const looksLikeDegrees =
      Math.abs(bbox[0]) <= 180 &&
      Math.abs(bbox[2]) <= 180 &&
      Math.abs(bbox[1]) <= 90 &&
      Math.abs(bbox[3]) <= 90
    const analysis = {
      bbox,
      centroid,
      looksLikeDegrees,
      looksLikeMeters: !looksLikeDegrees,
      looksLikeFeet: false,
      sampleCount: 0, // No samples in lightweight mode
      possibleAxisSwap: false,
      withinWGS84Bounds: looksLikeDegrees,
    }

    if (analysis.looksLikeDegrees) {
      const candidates = generateGeographicCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          ...prjEvidence,
          'Coordinates appear to be geographic (degrees)',
          `Bounding box: [${bbox.join(', ')}]`,
          '(Lightweight mode - features not loaded)',
        ],
      }
    } else {
      const candidates = generateProjectedCandidates(analysis)
      crs = {
        status: 'GUESSED',
        candidates,
        evidence: [
          ...prjEvidence,
          'Coordinates appear to be projected',
          `Bounding box: [${bbox.join(', ')}]`,
          '(Lightweight mode - features not loaded)',
        ],
      }
    }
  } else {
    // No .prj and no bbox - can't determine anything
    crs = {
      status: 'UNKNOWN',
      evidence: [...prjEvidence, 'Could not extract bounding box from .shp header'],
    }
  }

  return {
    format: 'shapefile',
    crs,
    features: { type: 'FeatureCollection', features: [] }, // Empty - lightweight mode
    bbox,
    metadata: {
      featureCount: shpHeader?.featureCount ?? 0,
      lightweightMode: true,
    },
  }
}

/**
 * Extract .shp header from ZIP to get bounding box without loading features
 * .shp header format (first 100 bytes):
 * - Bytes 0-3: File code (9994 big-endian)
 * - Bytes 24-27: File length
 * - Bytes 28-31: Version (1000)
 * - Bytes 32-35: Shape type
 * - Bytes 36-67: Bounding box (Xmin, Ymin, Xmax, Ymax as 8-byte doubles, little-endian)
 */
async function extractShpHeaderFromZip(
  buffer: ArrayBuffer
): Promise<{ bbox: [number, number, number, number]; featureCount: number } | null> {
  try {
    const uint8 = new Uint8Array(buffer)
    const shpData = await findFileInZipAsync(uint8, '.shp')

    if (!shpData || shpData.length < 100) {
      return null
    }

    // Read bounding box from header (bytes 36-67, little-endian doubles)
    const view = new DataView(shpData.buffer, shpData.byteOffset, shpData.byteLength)
    const xMin = view.getFloat64(36, true)
    const yMin = view.getFloat64(44, true)
    const xMax = view.getFloat64(52, true)
    const yMax = view.getFloat64(60, true)

    // Validate bbox values (should be reasonable numbers)
    if (!isFinite(xMin) || !isFinite(yMin) || !isFinite(xMax) || !isFinite(yMax)) {
      return null
    }

    // Estimate feature count from file length (very rough)
    // File length is in 16-bit words (bytes 24-27, big-endian)
    const fileLength = view.getInt32(24, false) * 2 // Convert to bytes
    const estimatedFeatures = Math.max(1, Math.floor(fileLength / 500)) // Rough estimate

    return {
      bbox: [xMin, yMin, xMax, yMax],
      featureCount: estimatedFeatures,
    }
  } catch {
    return null
  }
}

/**
 * Cross-platform metadata file patterns to skip
 * These files are created by various operating systems and applications
 * and should not be treated as actual GIS data files.
 *
 * Edge cases handled:
 * - macOS: __MACOSX/, .DS_Store, ._* (AppleDouble), .Spotlight-V100/, .fseventsd/, .Trashes/
 * - Windows: Thumbs.db, Desktop.ini, $RECYCLE.BIN/, System Volume Information/, ~$* (Office temp)
 * - Linux/General: .git/, hidden files, backup files (.bak, ~), temp files (.tmp), lock files
 * - Archives: Nested problematic paths
 */
function shouldSkipFile(fileName: string): boolean {
  const normalized = normalizeZipPath(fileName)
  const lowerName = normalized.toLowerCase()
  const baseName = normalized.split('/').pop() || normalized

  // === macOS metadata ===
  // __MACOSX/ - Resource fork storage (contains ._* files with binary metadata)
  if (lowerName.includes('__macosx/') || lowerName.includes('__macosx\\')) return true

  // .DS_Store - Finder folder metadata
  if (baseName.toLowerCase() === '.ds_store') return true

  // ._filename - AppleDouble resource fork files (can appear outside __MACOSX too)
  if (baseName.startsWith('._')) return true

  // .Spotlight-V100/, .fseventsd/, .Trashes/ - macOS system directories
  if (lowerName.includes('.spotlight-v100/')) return true
  if (lowerName.includes('.fseventsd/')) return true
  if (lowerName.includes('.trashes/')) return true

  // === Windows metadata ===
  // Thumbs.db - Thumbnail cache
  if (baseName.toLowerCase() === 'thumbs.db') return true

  // Desktop.ini - Folder customization
  if (baseName.toLowerCase() === 'desktop.ini') return true

  // $RECYCLE.BIN/ - Recycle bin
  if (lowerName.includes('$recycle.bin/') || lowerName.includes('$recycle.bin\\')) return true

  // System Volume Information/ - System restore data
  if (lowerName.includes('system volume information/')) return true

  // ~$filename - Microsoft Office temporary files
  if (baseName.startsWith('~$')) return true

  // Zone.Identifier - Windows Alternate Data Streams (shouldn't be in ZIP but just in case)
  if (lowerName.endsWith(':zone.identifier')) return true

  // === General/Linux ===
  // .git/ directory
  if (lowerName.includes('.git/') || lowerName.includes('.git\\')) return true

  // Backup files
  if (lowerName.endsWith('.bak') || lowerName.endsWith('.backup') || lowerName.endsWith('.orig')) {
    return true
  }
  if (baseName.endsWith('~')) return true

  // Temporary files
  if (lowerName.endsWith('.tmp') || lowerName.endsWith('.temp')) return true

  // Lock files
  if (baseName.startsWith('.~lock.') || lowerName.endsWith('.lock')) return true

  // node_modules (unlikely but possible)
  if (lowerName.includes('node_modules/')) return true

  return false
}

function normalizeZipPath(fileName: string): string {
  // ZIP specs use forward slashes, but some tools emit backslashes.
  // Normalize early so filtering + depth scoring is consistent.
  return fileName.replace(/\\/g, '/')
}

/**
 * Validate that text content looks like valid WKT projection data
 * Returns null if content is invalid, cleaned content otherwise
 */
function validateAndCleanPrjContent(content: string): string | null {
  if (!content || content.length === 0) {
    return null // Empty file
  }

  // Remove BOM (Byte Order Mark) if present
  // UTF-8 BOM: EF BB BF, UTF-16 LE: FF FE, UTF-16 BE: FE FF
  let cleaned = content
  if (cleaned.charCodeAt(0) === 0xfeff) {
    cleaned = cleaned.slice(1) // Remove UTF-16/UTF-8 BOM
  }
  if (
    cleaned.charCodeAt(0) === 0xef &&
    cleaned.charCodeAt(1) === 0xbb &&
    cleaned.charCodeAt(2) === 0xbf
  ) {
    cleaned = cleaned.slice(3) // Remove UTF-8 BOM (as bytes)
  }

  // Trim whitespace and normalize line endings
  cleaned = cleaned.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n')

  if (cleaned.length === 0) {
    return null // Empty after trimming
  }

  // Check for binary garbage - WKT should start with GEOGCS, PROJCS, GEOCCS, or similar
  // Valid WKT must start with a keyword followed by [
  const validWktStarts = [
    'GEOGCS[',
    'PROJCS[',
    'GEOCCS[',
    'COMPD_CS[',
    'LOCAL_CS[',
    'VERT_CS[',
    'ENGCRS[',
    'GEOGCRS[',
    'PROJCRS[',
    'GEODCRS[',
    'VERTCRS[',
    'TIMECRS[',
    'PARAMETRICCRS[',
    'ENGINEERINGCRS[',
    'BOUNDCRS[',
    'DERIVEDPROJCRS[',
  ]

  const upperCleaned = cleaned.toUpperCase()
  const hasValidStart = validWktStarts.some((start) => upperCleaned.startsWith(start))

  if (!hasValidStart) {
    // Check for obvious binary content - high ratio of non-printable characters
    let nonPrintable = 0
    for (let i = 0; i < Math.min(cleaned.length, 100); i++) {
      const code = cleaned.charCodeAt(i)
      // Non-printable: control chars (except newline/tab) or > 127 without being valid UTF-8
      if ((code < 32 && code !== 10 && code !== 13 && code !== 9) || code === 127) {
        nonPrintable++
      }
    }

    // If more than 10% non-printable in first 100 chars, it's likely binary
    if (nonPrintable > 10) {
      return null
    }

    // Might be valid but unusual format - log warning but allow
    console.warn('PRJ content does not start with standard WKT keyword:', cleaned.substring(0, 50))
  }

  return cleaned
}

/**
 * Find and extract a file from ZIP by extension.
 *
 * Uses the central directory (not local-header scanning) so it works with:
 * - ZIP data descriptors (sizes not present in local headers)
 * - nested paths
 * - typical GIS ZIPs produced by GDAL/ArcGIS
 */
async function findFileInZipAsync(data: Uint8Array, extension: string): Promise<Uint8Array | null> {
  const entries = readCentralDirectoryEntries(data)

  let bestMatch: Uint8Array | null = null
  let bestDepth = Infinity

  for (const entry of entries) {
    const normalizedName = normalizeZipPath(entry.fileName)
    if (!normalizedName.toLowerCase().endsWith(extension)) continue
    if (shouldSkipFile(normalizedName)) continue
    if (entry.uncompressedSize === 0) continue

    const fileData = await extractZipEntryData(data, entry)
    if (!fileData) continue

    const depth = normalizedName.split('/').length
    if (!bestMatch || depth < bestDepth) {
      bestMatch = fileData
      bestDepth = depth
    }
  }

  return bestMatch
}

/**
 * Extract .prj file content from a ZIP buffer
 */
async function extractPrjFromZip(
  buffer: ArrayBuffer
): Promise<{ content: string | null; evidence: string[] }> {
  const uint8 = new Uint8Array(buffer)
  try {
    return await findPrjInZipAsync(uint8)
  } catch (err) {
    return {
      content: null,
      evidence: [
        'Could not read ZIP contents to locate .prj',
        err instanceof Error ? `ZIP read error: ${err.message}` : 'ZIP read error: unknown',
      ],
    }
  }
}

/**
 * Async ZIP parser to find .prj file with DEFLATE support
 * ZIP format: https://en.wikipedia.org/wiki/ZIP_(file_format)
 *
 * Handles edge cases:
 * - Skips OS metadata files (__MACOSX, .DS_Store, Thumbs.db, etc.)
 * - Validates WKT content (rejects binary garbage)
 * - Handles BOM and different line endings
 * - Prefers less-nested files when multiple .prj files exist
 */
async function findPrjInZipAsync(
  data: Uint8Array
): Promise<{ content: string | null; evidence: string[] }> {
  const entries = readCentralDirectoryEntries(data)

  const prjEntries = entries.filter((e) =>
    normalizeZipPath(e.fileName).toLowerCase().endsWith('.prj')
  )

  if (prjEntries.length === 0) {
    return { content: null, evidence: ['No .prj file found'] }
  }

  // Score candidates by nesting depth; prefer less nested (usually the real dataset).
  const candidates = prjEntries
    .map((e) => ({ entry: e, name: normalizeZipPath(e.fileName) }))
    .filter(({ name }) => !name.endsWith('/'))

  const usable: Array<{ entry: CentralDirectoryEntry; name: string; depth: number }> = []
  const skipped: string[] = []
  const unreadable: string[] = []
  const invalid: string[] = []

  for (const { entry, name } of candidates) {
    if (shouldSkipFile(name)) {
      skipped.push(name)
      continue
    }
    if (entry.uncompressedSize === 0) {
      unreadable.push(`${name} (empty)`)
      continue
    }

    const bytes = await extractZipEntryData(data, entry)
    if (!bytes) {
      unreadable.push(`${name} (unsupported or failed to decompress)`)
      continue
    }

    const rawContent = new TextDecoder().decode(bytes)
    const validatedContent = validateAndCleanPrjContent(rawContent)
    if (!validatedContent) {
      invalid.push(name)
      continue
    }

    const depth = name.split('/').length
    usable.push({ entry, name, depth })
  }

  if (usable.length === 0) {
    const evidence: string[] = ['Found .prj file(s) in ZIP, but none were usable']
    if (skipped.length > 0)
      evidence.push(
        `Skipped metadata: ${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? ', …' : ''}`
      )
    if (invalid.length > 0)
      evidence.push(
        `Rejected invalid content: ${invalid.slice(0, 3).join(', ')}${invalid.length > 3 ? ', …' : ''}`
      )
    if (unreadable.length > 0)
      evidence.push(
        `Unreadable: ${unreadable.slice(0, 3).join(', ')}${unreadable.length > 3 ? ', …' : ''}`
      )
    return { content: null, evidence }
  }

  usable.sort((a, b) => a.depth - b.depth)
  const chosen = usable[0]
  const chosenBytes = await extractZipEntryData(data, chosen.entry)
  if (!chosenBytes) {
    return {
      content: null,
      evidence: ['Found a .prj file in ZIP, but could not read it'],
    }
  }

  const chosenContent = validateAndCleanPrjContent(new TextDecoder().decode(chosenBytes))
  if (!chosenContent) {
    return {
      content: null,
      evidence: ['Found a .prj file in ZIP, but it did not look like valid projection text'],
    }
  }

  return {
    content: chosenContent,
    evidence: [`Found .prj in ZIP: ${chosen.name}`],
  }
}

type CentralDirectoryEntry = {
  fileName: string
  compressionMethod: number
  compressedSize: number
  uncompressedSize: number
  localHeaderOffset: number
}

function readCentralDirectoryEntries(data: Uint8Array): CentralDirectoryEntry[] {
  const eocdOffset = findEndOfCentralDirectory(data)
  if (eocdOffset == null) return []

  const totalEntries = readUint16LE(data, eocdOffset + 10)
  const centralDirectoryOffset = readUint32LE(data, eocdOffset + 16)

  // Basic sanity checks
  if (!isFinite(totalEntries) || totalEntries < 0) return []
  if (
    !isFinite(centralDirectoryOffset) ||
    centralDirectoryOffset < 0 ||
    centralDirectoryOffset >= data.length
  ) {
    return []
  }

  const entries: CentralDirectoryEntry[] = []
  let offset = centralDirectoryOffset

  for (let i = 0; i < totalEntries && offset + 46 < data.length; i++) {
    // Central directory file header signature: 0x02014b50
    if (
      data[offset] !== 0x50 ||
      data[offset + 1] !== 0x4b ||
      data[offset + 2] !== 0x01 ||
      data[offset + 3] !== 0x02
    ) {
      break
    }

    const compressionMethod = readUint16LE(data, offset + 10)
    const compressedSize = readUint32LE(data, offset + 20)
    const uncompressedSize = readUint32LE(data, offset + 24)
    const fileNameLength = readUint16LE(data, offset + 28)
    const extraFieldLength = readUint16LE(data, offset + 30)
    const commentLength = readUint16LE(data, offset + 32)
    const localHeaderOffset = readUint32LE(data, offset + 42)

    const nameStart = offset + 46
    const nameEnd = nameStart + fileNameLength
    if (nameEnd > data.length) break

    const fileNameBytes = data.slice(nameStart, nameEnd)
    const fileName = new TextDecoder().decode(fileNameBytes)

    entries.push({
      fileName,
      compressionMethod,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    })

    offset = nameEnd + extraFieldLength + commentLength
  }

  return entries
}

function findEndOfCentralDirectory(data: Uint8Array): number | null {
  // EOCD min size is 22 bytes; comment max is 65535 bytes.
  const minEOCD = 22
  const maxComment = 0xffff
  const start = Math.max(0, data.length - (minEOCD + maxComment))
  for (let i = data.length - minEOCD; i >= start; i--) {
    // EOCD signature: 0x06054b50
    if (data[i] === 0x50 && data[i + 1] === 0x4b && data[i + 2] === 0x05 && data[i + 3] === 0x06) {
      return i
    }
  }
  return null
}

async function extractZipEntryData(
  data: Uint8Array,
  entry: CentralDirectoryEntry
): Promise<Uint8Array | null> {
  const localOffset = entry.localHeaderOffset
  if (localOffset < 0 || localOffset + 30 >= data.length) return null

  // Local file header signature: 0x04034b50
  if (
    data[localOffset] !== 0x50 ||
    data[localOffset + 1] !== 0x4b ||
    data[localOffset + 2] !== 0x03 ||
    data[localOffset + 3] !== 0x04
  ) {
    return null
  }

  const fileNameLength = readUint16LE(data, localOffset + 26)
  const extraFieldLength = readUint16LE(data, localOffset + 28)
  const dataOffset = localOffset + 30 + fileNameLength + extraFieldLength

  if (dataOffset < 0 || dataOffset > data.length) return null
  if (entry.compressedSize === 0 && entry.uncompressedSize === 0) return null

  const compressedEnd = dataOffset + entry.compressedSize
  if (compressedEnd > data.length) return null

  const compressedData = data.slice(dataOffset, compressedEnd)

  if (entry.compressionMethod === 0) {
    // Stored (no compression)
    return compressedData
  }

  if (entry.compressionMethod === 8) {
    // Deflate (raw DEFLATE stream)
    try {
      return await inflateRawAsync(compressedData)
    } catch {
      return null
    }
  }

  // Unsupported compression method (e.g. bzip2, lzma, zstd)
  return null
}

function readUint16LE(data: Uint8Array, offset: number): number {
  return (data[offset] | (data[offset + 1] << 8)) >>> 0
}

/**
 * Read uint32 little-endian
 */
function readUint32LE(data: Uint8Array, offset: number): number {
  return (
    (data[offset] |
      (data[offset + 1] << 8) |
      (data[offset + 2] << 16) |
      (data[offset + 3] << 24)) >>>
    0
  )
}

/**
 * Async inflate using browser's DecompressionStream API
 * Handles raw DEFLATE data (no zlib/gzip headers)
 */
async function inflateRawAsync(compressedData: Uint8Array): Promise<Uint8Array> {
  // Use DecompressionStream with 'deflate-raw' format
  // This is the format used in ZIP files (no zlib header)
  const ds = new DecompressionStream('deflate-raw')
  const writer = ds.writable.getWriter()
  const reader = ds.readable.getReader()

  // Write compressed data - create a new ArrayBuffer to satisfy TypeScript
  const buffer = new Uint8Array(compressedData.length)
  buffer.set(compressedData)
  writer.write(buffer)
  writer.close()

  // Read decompressed chunks
  const chunks: Uint8Array[] = []
  let totalLength = 0
  let done = false

  while (!done) {
    const result = await reader.read()
    done = result.done
    if (result.value) {
      chunks.push(result.value)
      totalLength += result.value.length
    }
  }

  // Concatenate chunks
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }

  return result
}

/**
 * Parse .prj WKT content and extract EPSG code if possible
 */
// Export for testing
export { shouldSkipFile, validateAndCleanPrjContent }

export function parsePrjContent(wkt: string): { epsg: number | null; wkt: string } {
  // First try to find AUTHORITY tag
  const authorityMatch = wkt.match(/AUTHORITY\s*\[\s*"EPSG"\s*,\s*"?(\d+)"?\s*\]/i)
  if (authorityMatch) {
    return {
      epsg: parseInt(authorityMatch[1], 10),
      wkt,
    }
  }

  // Try to match known WKT patterns
  const epsg = matchWktToEpsg(wkt)
  return { epsg, wkt }
}

/**
 * Match WKT string to known EPSG codes
 */
export function matchWktToEpsg(wkt: string): number | null {
  const upper = wkt.toUpperCase()

  // WGS 84
  if (
    (upper.includes('WGS') && upper.includes('84')) ||
    upper.includes('WGS_1984') ||
    upper.includes('WGS84')
  ) {
    // Check if it's Web Mercator
    if (upper.includes('PSEUDO-MERCATOR') || upper.includes('PSEUDO_MERCATOR')) {
      return 3857
    }
    // Check for UTM zones - handles both "UTM Zone 32N" and "UTM_Zone_32N" formats
    const utmMatch = wkt.match(/UTM[_\s]*Zone[_\s]*(\d+)[_\s]*([NS])?/i)
    if (utmMatch) {
      const zone = parseInt(utmMatch[1], 10)
      const isNorth = !utmMatch[2] || utmMatch[2].toUpperCase() === 'N'
      return isNorth ? 32600 + zone : 32700 + zone
    }
    // Plain WGS 84
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4326
    }
  }

  // NAD83 - handles NAD83, NAD_1983, North_American_1983 formats
  if (
    upper.includes('NAD83') ||
    upper.includes('NAD_1983') ||
    upper.includes('NORTH_AMERICAN_1983') ||
    upper.includes('NORTH_AMERICAN_DATUM_1983')
  ) {
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4269
    }
  }

  // British National Grid
  if (
    upper.includes('BRITISH_NATIONAL_GRID') ||
    upper.includes('OSGB') ||
    upper.includes('OSGB_1936')
  ) {
    return 27700
  }

  // ETRS89
  if (upper.includes('ETRS89') || upper.includes('ETRS_1989')) {
    // Check for UTM zones
    const utmMatch = wkt.match(/UTM\s*[_\s]*ZONE\s*(\d+)/i)
    if (utmMatch) {
      const zone = parseInt(utmMatch[1], 10)
      return 25800 + zone
    }
    if (upper.includes('GEOGCS') && !upper.includes('PROJCS')) {
      return 4258
    }
  }

  // Lambert 93 (France)
  if (upper.includes('LAMBERT_93') || upper.includes('RGF93')) {
    return 2154
  }

  // Swiss LV95
  if (upper.includes('CH1903+') || upper.includes('LV95')) {
    return 2056
  }

  // Dutch RD
  if (upper.includes('AMERSFOORT') || upper.includes('RD_NEW')) {
    return 28992
  }

  return null
}

/**
 * Generate CRS candidates for geographic-looking coordinates
 */
function generateGeographicCandidates(
  analysis: ReturnType<typeof analyzeCoordinates>
): CRSCandidate[] {
  const candidates: CRSCandidate[] = []
  const registry = new CRSRegistry()
  const geographicCRS = registry.getByType('geographic')

  for (const crs of geographicCRS) {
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

  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a geographic CRS based on coordinate analysis
 */
function scoreGeographicCRS(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): number {
  if (!crs) return 0

  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  // Check if coordinates fall within CRS bounds
  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    score += 30
  }

  // Infer region from centroid (for geographic coordinates, centroid is lon/lat)
  const inferredRegion = inferRegionFromCoordinates(analysis.centroid[0], analysis.centroid[1])

  // Region matching bonus
  if (crs.region && crs.region === inferredRegion) {
    score += 25
  } else if (crs.region === 'Global') {
    // Global CRS get a smaller bonus - they're always valid but less specific
    score += 10
  }

  // WGS84 is most common for geographic data
  if (crs.epsg === 4326) {
    score += 20
  }

  // NAD83 bonus for North America
  if (crs.epsg === 4269 && (inferredRegion === 'USA' || inferredRegion === 'North America')) {
    score += 15
  }

  // ETRS89 bonus for Europe
  if (crs.epsg === 4258 && inferredRegion === 'Europe') {
    score += 15
  }

  // GDA94/GDA2020 bonus for Australia
  if ((crs.epsg === 4283 || crs.epsg === 7844) && inferredRegion === 'Australia') {
    score += 15
  }

  return Math.min(score, 100)
}

/**
 * Generate evidence for geographic CRS candidate
 */
function generateGeographicEvidence(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): string[] {
  if (!crs) return []

  const evidence: string[] = []

  if (crs.epsg === 4326) {
    evidence.push('Most common geographic CRS (WGS84)')
  }

  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  // Check bounds
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  return evidence
}

/**
 * Generate CRS candidates for projected coordinates
 */
function generateProjectedCandidates(
  analysis: ReturnType<typeof analyzeCoordinates>
): CRSCandidate[] {
  const candidates: CRSCandidate[] = []
  const registry = new CRSRegistry()
  const projectedCRS = registry.getByType('projected')

  for (const crs of projectedCRS) {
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

  candidates.sort((a, b) => b.score - a.score)
  return candidates.slice(0, 5)
}

/**
 * Score a projected CRS based on coordinate analysis
 */
function scoreProjectedCRS(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): number {
  if (!crs) return 0

  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  let score = 0

  // Check if coordinates fall within CRS bounds
  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    score += 40

    // Centroid-based scoring: how close is the data centroid to the CRS center?
    // This helps distinguish between CRS with overlapping bounds
    const centroidScore = scoreCRSByCentroid(crs.epsg, analysis.centroid)
    score += Math.round(centroidScore * 0.25) // Up to 25 points for centroid proximity

    // Bonus for being well within bounds
    const xRange = crsMaxX - crsMinX
    const yRange = crsMaxY - crsMinY
    const dataXRange = maxX - minX
    const dataYRange = maxY - minY

    if (dataXRange < xRange * 0.5 && dataYRange < yRange * 0.5) {
      score += 10
    }
  }

  // Unit compatibility
  if (analysis.looksLikeMeters && crs.unit === 'metre') {
    score += 10
  }
  if (analysis.looksLikeFeet && crs.unit === 'foot') {
    score += 10
  }

  // Common CRS bonus
  const commonCRS = [27700, 32632, 32633, 25832, 25833, 2154, 3857]
  if (commonCRS.includes(crs.epsg)) {
    score += 5
  }

  return Math.min(score, 100)
}

/**
 * Generate evidence for projected CRS candidate
 */
function generateProjectedEvidence(
  crs: ReturnType<typeof getCRSDefinition>,
  analysis: ReturnType<typeof analyzeCoordinates>
): string[] {
  if (!crs) return []

  const evidence: string[] = []

  // Check bounds
  const [minX, minY, maxX, maxY] = analysis.bbox
  const [crsMinX, crsMinY, crsMaxX, crsMaxY] = crs.bounds

  const withinBounds = minX >= crsMinX && maxX <= crsMaxX && minY >= crsMinY && maxY <= crsMaxY

  if (withinBounds) {
    evidence.push(`Coordinates within ${crs.name} bounds`)
  }

  // Unit info
  if (crs.unit === 'metre') {
    evidence.push('Unit: metres')
  } else if (crs.unit === 'foot') {
    evidence.push('Unit: US survey feet')
  }

  // Region info
  if (crs.region) {
    evidence.push(`Region: ${crs.region}`)
  }

  return evidence
}
