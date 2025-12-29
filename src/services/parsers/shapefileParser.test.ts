import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  parseShapefile,
  parsePrjContent,
  matchWktToEpsg,
  shouldSkipFile,
  validateAndCleanPrjContent,
} from './shapefileParser'

// Mock shpjs
vi.mock('shpjs', () => ({
  default: vi.fn(),
}))

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const cs = new CompressionStream('deflate-raw')
  const writer = cs.writable.getWriter()
  // Ensure we pass an ArrayBuffer-backed view (not SharedArrayBuffer-typed)
  await writer.write(new Uint8Array(bytes))
  await writer.close()

  const reader = cs.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  let done = false
  while (!done) {
    const result = await reader.read()
    done = result.done
    if (result.value) {
      chunks.push(result.value)
      total += result.value.length
    }
  }

  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

function u16le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff])
}

function u32le(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff])
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((s, p) => s + p.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

/**
 * Build a minimal ZIP containing a single .prj entry that uses:
 * - DEFLATE compression
 * - data descriptor flag (sizes in local header are zero)
 *
 * This matches a common ZIP variant that our shapefile parser must support.
 */
async function buildZipWithPrjDataDescriptor(
  fileName: string,
  prjText: string
): Promise<ArrayBuffer> {
  const enc = new TextEncoder()
  const nameBytes = enc.encode(fileName)
  const contentBytes = enc.encode(prjText)
  const compressed = await deflateRaw(contentBytes)

  const localHeaderOffset = 0

  // Local file header (sizes set to 0, data descriptor flag set)
  const localHeader = concat([
    new Uint8Array([0x50, 0x4b, 0x03, 0x04]), // signature
    u16le(20), // version needed
    u16le(0x0008), // general purpose bit flag: data descriptor present
    u16le(8), // compression method: deflate
    u16le(0), // mod time
    u16le(0), // mod date
    u32le(0), // crc32 (ignored by our parser)
    u32le(0), // compressed size (0 because data descriptor)
    u32le(0), // uncompressed size (0 because data descriptor)
    u16le(nameBytes.length),
    u16le(0), // extra length
    nameBytes,
  ])

  // Data descriptor (we include the optional signature)
  const dataDescriptor = concat([
    new Uint8Array([0x50, 0x4b, 0x07, 0x08]), // signature
    u32le(0), // crc32
    u32le(compressed.length),
    u32le(contentBytes.length),
  ])

  const localRecord = concat([localHeader, compressed, dataDescriptor])

  const centralDirOffset = localRecord.length

  // Central directory file header
  const centralDir = concat([
    new Uint8Array([0x50, 0x4b, 0x01, 0x02]), // signature
    u16le(20), // version made by
    u16le(20), // version needed
    u16le(0x0008), // flags (data descriptor)
    u16le(8), // deflate
    u16le(0),
    u16le(0),
    u32le(0), // crc32
    u32le(compressed.length),
    u32le(contentBytes.length),
    u16le(nameBytes.length),
    u16le(0), // extra
    u16le(0), // comment
    u16le(0), // disk start
    u16le(0), // internal attrs
    u32le(0), // external attrs
    u32le(localHeaderOffset),
    nameBytes,
  ])

  const eocd = concat([
    new Uint8Array([0x50, 0x4b, 0x05, 0x06]), // signature
    u16le(0), // disk number
    u16le(0), // central dir start disk
    u16le(1), // entries on disk
    u16le(1), // total entries
    u32le(centralDir.length), // central dir size
    u32le(centralDirOffset), // central dir offset
    u16le(0), // comment length
  ])

  // Return a real ArrayBuffer (avoid ArrayBufferLike typing issues)
  const zipBytes = concat([localRecord, centralDir, eocd])
  const ab = new ArrayBuffer(zipBytes.byteLength)
  new Uint8Array(ab).set(zipBytes)
  return ab
}

describe('Shapefile Parser', () => {
  describe('parsePrjContent', () => {
    it('extracts EPSG from WKT with AUTHORITY tag', () => {
      const wkt = `GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295],AUTHORITY["EPSG","4326"]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(4326)
      expect(result.wkt).toBe(wkt)
    })

    it('matches WGS 84 WKT without AUTHORITY', () => {
      const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(4326)
    })

    it('matches British National Grid WKT', () => {
      const wkt = `PROJCS["British_National_Grid",GEOGCS["GCS_OSGB_1936",DATUM["D_OSGB_1936",SPHEROID["Airy_1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["Meter",1]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBe(27700)
    })

    it('returns null EPSG for unknown WKT', () => {
      const wkt = `PROJCS["Custom_Projection",GEOGCS["Unknown",DATUM["Unknown",SPHEROID["Unknown",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]]`
      const result = parsePrjContent(wkt)

      expect(result.epsg).toBeNull()
      expect(result.wkt).toBe(wkt)
    })
  })

  describe('matchWktToEpsg', () => {
    it('matches NAD83 datum', () => {
      const wkt = `GEOGCS["NAD83",DATUM["North_American_Datum_1983",SPHEROID["GRS 1980",6378137,298.257222101]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]]`
      expect(matchWktToEpsg(wkt)).toBe(4269)
    })

    it('matches Web Mercator', () => {
      const wkt = `PROJCS["WGS 84 / Pseudo-Mercator",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Mercator_1SP"],PARAMETER["central_meridian",0],PARAMETER["scale_factor",1],PARAMETER["false_easting",0],PARAMETER["false_northing",0],UNIT["metre",1]]`
      expect(matchWktToEpsg(wkt)).toBe(3857)
    })

    it('matches UTM zone 32N', () => {
      const wkt = `PROJCS["WGS 84 / UTM zone 32N",GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",0],PARAMETER["central_meridian",9],PARAMETER["scale_factor",0.9996],PARAMETER["false_easting",500000],PARAMETER["false_northing",0],UNIT["metre",1]]`
      expect(matchWktToEpsg(wkt)).toBe(32632)
    })

    it('returns null for unrecognized WKT', () => {
      const wkt = `PROJCS["Unknown System"]`
      expect(matchWktToEpsg(wkt)).toBeNull()
    })
  })

  describe('shouldSkipFile - Cross-platform metadata filtering', () => {
    // macOS metadata
    it('skips __MACOSX resource fork directories', () => {
      expect(shouldSkipFile('__MACOSX/folder/._file.prj')).toBe(true)
      expect(shouldSkipFile('data/__MACOSX/file.shp')).toBe(true)
      expect(shouldSkipFile('__MACOSX\\folder\\file.prj')).toBe(true) // Windows path separator
    })

    it('skips .DS_Store files', () => {
      expect(shouldSkipFile('.DS_Store')).toBe(true)
      expect(shouldSkipFile('folder/.DS_Store')).toBe(true)
      expect(shouldSkipFile('.ds_store')).toBe(true) // lowercase
    })

    it('skips AppleDouble ._* files', () => {
      expect(shouldSkipFile('._file.prj')).toBe(true)
      expect(shouldSkipFile('folder/._data.shp')).toBe(true)
    })

    it('skips macOS system directories', () => {
      expect(shouldSkipFile('.Spotlight-V100/store.db')).toBe(true)
      expect(shouldSkipFile('.fseventsd/00000001')).toBe(true)
      expect(shouldSkipFile('.Trashes/501/file')).toBe(true)
    })

    // Windows metadata
    it('skips Thumbs.db', () => {
      expect(shouldSkipFile('Thumbs.db')).toBe(true)
      expect(shouldSkipFile('folder/Thumbs.db')).toBe(true)
      expect(shouldSkipFile('THUMBS.DB')).toBe(true) // uppercase
    })

    it('skips Desktop.ini', () => {
      expect(shouldSkipFile('Desktop.ini')).toBe(true)
      expect(shouldSkipFile('folder/desktop.ini')).toBe(true)
    })

    it('skips $RECYCLE.BIN', () => {
      expect(shouldSkipFile('$RECYCLE.BIN/S-1-5-21/file')).toBe(true)
      expect(shouldSkipFile('$recycle.bin\\file')).toBe(true)
    })

    it('skips System Volume Information', () => {
      expect(shouldSkipFile('System Volume Information/tracking.log')).toBe(true)
    })

    it('skips Office temp files (~$)', () => {
      expect(shouldSkipFile('~$document.xlsx')).toBe(true)
      expect(shouldSkipFile('folder/~$temp.docx')).toBe(true)
    })

    it('skips Zone.Identifier ADS', () => {
      expect(shouldSkipFile('file.zip:Zone.Identifier')).toBe(true)
    })

    // General/Linux
    it('skips .git directories', () => {
      expect(shouldSkipFile('.git/config')).toBe(true)
      expect(shouldSkipFile('repo/.git/objects/pack')).toBe(true)
    })

    it('skips backup files', () => {
      expect(shouldSkipFile('file.prj.bak')).toBe(true)
      expect(shouldSkipFile('data.shp.backup')).toBe(true)
      expect(shouldSkipFile('file.orig')).toBe(true)
      expect(shouldSkipFile('file~')).toBe(true)
    })

    it('skips temp files', () => {
      expect(shouldSkipFile('file.tmp')).toBe(true)
      expect(shouldSkipFile('data.temp')).toBe(true)
    })

    it('skips lock files', () => {
      expect(shouldSkipFile('.~lock.file.xlsx#')).toBe(true)
      expect(shouldSkipFile('file.lock')).toBe(true)
    })

    it('skips node_modules', () => {
      expect(shouldSkipFile('node_modules/package/file.json')).toBe(true)
    })

    // Valid files should NOT be skipped
    it('allows valid shapefile components', () => {
      expect(shouldSkipFile('data.shp')).toBe(false)
      expect(shouldSkipFile('folder/data.prj')).toBe(false)
      expect(shouldSkipFile('nested/folder/shapefile.dbf')).toBe(false)
      expect(shouldSkipFile('GazaStrip_MunicipalBoundaries.prj')).toBe(false)
    })
  })

  describe('validateAndCleanPrjContent - WKT validation', () => {
    it('returns null for empty content', () => {
      expect(validateAndCleanPrjContent('')).toBeNull()
      expect(validateAndCleanPrjContent('   ')).toBeNull()
      expect(validateAndCleanPrjContent('\n\t\r')).toBeNull()
    })

    it('removes UTF-8 BOM', () => {
      const bomWkt = '\uFEFFGEOGCS["WGS 84"]'
      const result = validateAndCleanPrjContent(bomWkt)
      expect(result).toBe('GEOGCS["WGS 84"]')
    })

    it('normalizes line endings', () => {
      const crlfWkt = 'GEOGCS["WGS 84",\r\nDATUM["WGS_1984"]]'
      const result = validateAndCleanPrjContent(crlfWkt)
      expect(result).toBe('GEOGCS["WGS 84",\nDATUM["WGS_1984"]]')
    })

    it('trims whitespace', () => {
      const paddedWkt = '  \n  GEOGCS["WGS 84"]  \n  '
      const result = validateAndCleanPrjContent(paddedWkt)
      expect(result).toBe('GEOGCS["WGS 84"]')
    })

    it('accepts valid GEOGCS WKT', () => {
      const wkt =
        'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]]]'
      expect(validateAndCleanPrjContent(wkt)).toBe(wkt)
    })

    it('accepts valid PROJCS WKT', () => {
      const wkt = 'PROJCS["British_National_Grid",GEOGCS["GCS_OSGB_1936"]]'
      expect(validateAndCleanPrjContent(wkt)).toBe(wkt)
    })

    it('accepts WKT2 format (GEOGCRS, PROJCRS)', () => {
      expect(validateAndCleanPrjContent('GEOGCRS["WGS 84"]')).toBe('GEOGCRS["WGS 84"]')
      expect(validateAndCleanPrjContent('PROJCRS["UTM Zone 32N"]')).toBe('PROJCRS["UTM Zone 32N"]')
    })

    it('rejects binary garbage', () => {
      // Simulated binary content with many non-printable characters
      const binary = '\x00\x05\x16\x07\x00\x02\x00\x00Mac OS X\x00\x02\x00\x00'
      expect(validateAndCleanPrjContent(binary)).toBeNull()
    })

    it('warns but allows non-standard WKT that looks like text', () => {
      // Some tools generate non-standard WKT
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const nonStandard = 'CUSTOM_CRS["My Projection"]'
      const result = validateAndCleanPrjContent(nonStandard)
      expect(result).toBe(nonStandard) // Still allowed
      expect(consoleSpy).toHaveBeenCalled()
      consoleSpy.mockRestore()
    })
  })

  describe('parseShapefile', () => {
    beforeEach(() => {
      vi.resetAllMocks()
    })

    it('extracts .prj from ZIP even when local header sizes are zero (data descriptor)', async () => {
      const wkt =
        'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["Degree",0.017453292519943295],AUTHORITY["EPSG","4326"]]'
      const buffer = await buildZipWithPrjDataDescriptor('GazaStrip_MunicipalBoundaries.prj', wkt)

      const result = await parseShapefile(buffer, { lightweight: true })

      expect(result.format).toBe('shapefile')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
    })

    it('parses shapefile without .prj and returns GUESSED status', async () => {
      const shpjs = await import('shpjs')
      const mockGeojson: GeoJSON.FeatureCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test' },
            geometry: { type: 'Point', coordinates: [530273, 179757] },
          },
        ],
      }

      vi.mocked(shpjs.default).mockResolvedValue(mockGeojson)
      const mockZipBuffer = new ArrayBuffer(100) // not a real ZIP; extraction will fail and fall back to guessing
      const result = await parseShapefile(mockZipBuffer as ArrayBuffer)

      expect(result.format).toBe('shapefile')
      expect(result.crs.status).toBe('GUESSED')
      expect(result.crs.candidates).toBeDefined()
    })
  })
})
