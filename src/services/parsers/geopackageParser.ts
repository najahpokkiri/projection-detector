/**
 * GeoPackage Parser
 *
 * Parses OGC GeoPackage (.gpkg) files and extracts CRS information from the
 * gpkg_spatial_ref_sys table. GeoPackage is a SQLite-based container format;
 * we load it in the browser with sql.js (no server round-trip).
 *
 * Detection flow:
 *   1. Validate the SQLite header
 *   2. Open the database with sql.js
 *   3. Read the SRS referenced by gpkg_contents.srs_id (if present),
 *      otherwise fall back to the first row in gpkg_spatial_ref_sys
 *   4. Prefer the WKT2 definition (definition_12_063) over WKT1 (definition)
 *   5. Pass the WKT to the shared wktMatcher to resolve an EPSG code
 *   6. Fall back to organisation / organisation_coordsys_id when WKT is absent
 *      or the matcher cannot resolve it
 */

// Vite's browser export condition does not expose a static default binding for
// sql.js. Namespace access preserves the browser entry while avoiding that
// import-time failure.
import * as sqlJsModule from 'sql.js'
import type { SqlJsStatic, Database, QueryExecResult } from 'sql.js'
import type { ParseResult, CRSResult } from '@/types'
import { getCRSDefinition } from '@/crs/registry'
import { matchWktToEpsg } from '@/services/wktMatcher'

const SQL_JS_VERSION = '1.14.1'
const SQL_JS_CDN = `https://sql.js.org/dist/v${SQL_JS_VERSION}`

const initSqlJsDefault = (sqlJsModule as unknown as {
  default: (config: { locateFile: (file: string) => string }) => Promise<SqlJsStatic>
}).default

type SqlJsLoader = () => Promise<SqlJsStatic>

let sqlJsLoader: SqlJsLoader = () =>
  initSqlJsDefault({
    locateFile: (file: string) => `${SQL_JS_CDN}/${file}`,
  })

/**
 * Inject a custom sql.js loader — used by the test suite to load the wasm
 * binary from the local node_modules tree instead of the CDN.
 */
export function _setSqlJsLoaderForTesting(loader: SqlJsLoader): void {
  sqlJsLoader = loader
}

/**
 * Restore the default CDN-based loader.
 */
export function _resetSqlJsLoaderForTesting(): void {
  sqlJsLoader = () =>
    initSqlJsDefault({
      locateFile: (file: string) => `${SQL_JS_CDN}/${file}`,
    })
}

/**
 * Options for GeoPackage parsing.
 */
export interface GeoPackageParseOptions {
  /**
   * If set, read the SRS for this specific data table from gpkg_contents
   * instead of the first row. Useful for multi-layer packages.
   */
  tableName?: string
}

/**
 * Parse a GeoPackage from an ArrayBuffer and detect its CRS.
 */
export async function parseGeoPackage(
  buffer: ArrayBuffer,
  options?: GeoPackageParseOptions
): Promise<ParseResult> {
  if (!isValidSqliteHeader(buffer)) {
    throw new Error(
      'Not a valid GeoPackage — file is missing the SQLite header. A .gpkg file must be a SQLite database.'
    )
  }

  let db: Database
  try {
    const SQL = await sqlJsLoader()
    db = new SQL.Database(new Uint8Array(buffer))
  } catch (err) {
    throw new Error(
      `Failed to open GeoPackage database: ${err instanceof Error ? err.message : String(err)}`
    )
  }

  try {
    const crs = detectCRS(db, options?.tableName)
    const metadata = extractMetadata(db)
    return {
      format: 'geopackage',
      crs,
      metadata,
    }
  } finally {
    db.close()
  }
}

/**
 * Validate the SQLite file header (first 16 bytes: "SQLite format 3\0").
 */
function isValidSqliteHeader(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 16) return false
  const bytes = new Uint8Array(buffer)
  const expected = 'SQLite format 3\0'
  for (let i = 0; i < expected.length; i++) {
    if (bytes[i] !== expected.charCodeAt(i)) return false
  }
  return true
}

/**
 * SRS row from gpkg_spatial_ref_sys.
 */
interface SrsRow {
  srsId: number
  srsName: string
  organization: string | null
  organizationCoordsysId: number | null
  definition: string | null
  definition12063: string | null
}

/**
 * Main CRS detection logic.
 */
function detectCRS(db: Database, tableName?: string | undefined): CRSResult {
  if (!tableExists(db, 'gpkg_spatial_ref_sys')) {
    return {
      status: 'UNKNOWN',
      evidence: ['No gpkg_spatial_ref_sys table found — file is not a valid GeoPackage'],
    }
  }

  const dataSrsId = getDataSrsId(db, tableName)
  const row = dataSrsId !== null ? querySrsById(db, dataSrsId) : null
  const srsRow = row ?? queryFirstSrs(db)

  if (!srsRow) {
    return {
      status: 'UNKNOWN',
      evidence: ['gpkg_spatial_ref_sys table exists but contains no rows'],
    }
  }

  const wkt = pickWkt(srsRow)
  const evidence: string[] = [
    `SRS name: ${srsRow.srsName}`,
    dataSrsId !== null
      ? `SRS referenced by gpkg_contents (srs_id=${dataSrsId})`
      : 'Using first row in gpkg_spatial_ref_sys (gpkg_contents unavailable)',
  ]

  if (!wkt) {
    // No usable WKT — try the organisation columns as a fallback
    const orgEpsg = epsgFromOrganisation(srsRow)
    if (orgEpsg !== null) {
      const crsDef = getCRSDefinition(orgEpsg)
      return {
        status: 'FOUND',
        epsg: orgEpsg,
        wkt: crsDef?.wkt,
        proj4: crsDef?.proj4,
        evidence: [
          ...evidence,
          `No WKT definition present; EPSG resolved from organisation (${srsRow.organization}:${srsRow.organizationCoordsysId})`,
        ],
      }
    }

    return {
      status: 'UNKNOWN',
      evidence: [...evidence, 'SRS row has no WKT definition and no recognised EPSG organisation'],
    }
  }

  // Pass the WKT to the shared matcher
  const match = matchWktToEpsg(wkt)
  if (match.epsg) {
    const crsDef = getCRSDefinition(match.epsg)
    return {
      status: 'FOUND',
      epsg: match.epsg,
      wkt: match.wkt || crsDef?.wkt,
      proj4: crsDef?.proj4 ?? match.proj4,
      evidence: [
        ...evidence,
        `WKT resolved to EPSG:${match.epsg} (${match.name}) with ${match.confidence}% confidence`,
        `WKT source: ${match.source}`,
      ],
    }
  }

  // WKT present but matcher could not resolve — fall back to organisation
  const orgEpsg = epsgFromOrganisation(srsRow)
  if (orgEpsg !== null) {
    const crsDef = getCRSDefinition(orgEpsg)
    return {
      status: 'FOUND',
      epsg: orgEpsg,
      wkt: wkt,
      proj4: crsDef?.proj4,
      evidence: [
        ...evidence,
        `WKT could not be matched to EPSG; using organisation fallback (${srsRow.organization}:${srsRow.organizationCoordsysId})`,
        match.error ?? 'WKT matcher returned no EPSG',
      ].filter(Boolean),
    }
  }

  return {
    status: 'UNKNOWN',
    evidence: [
      ...evidence,
      'WKT definition present but could not be matched to an EPSG code',
      match.error ?? '',
    ].filter(Boolean),
  }
}

/**
 * Choose the best WKT definition — prefer WKT2 (definition_12_063) over WKT1.
 * Both "undefined" string literals and empty values are treated as absent.
 */
function pickWkt(row: SrsRow): string | null {
  const wkt2 = normaliseWkt(row.definition12063)
  if (wkt2) return wkt2
  return normaliseWkt(row.definition)
}

function normaliseWkt(value: string | null): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.toLowerCase() === 'undefined') return null
  return trimmed
}

/**
 * Extract an EPSG code from organisation / organisation_coordsys_id columns.
 */
function epsgFromOrganisation(row: SrsRow): number | null {
  if (!row.organization || row.organizationCoordsysId === null) return null
  if (row.organization.toUpperCase() !== 'EPSG') return null
  return row.organizationCoordsysId
}

/**
 * Check whether a table exists in the SQLite schema.
 */
function tableExists(db: Database, tableName: string): boolean {
  try {
    const result = db.exec(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='${tableName.replace(/'/g, "''")}'`
    )
    return result.length > 0 && result[0].values.length > 0
  } catch {
    return false
  }
}

/**
 * Read the srs_id that a data layer in gpkg_contents references.
 * Returns null when gpkg_contents is missing or empty.
 */
function getDataSrsId(db: Database, tableName?: string | undefined): number | null {
  if (!tableExists(db, 'gpkg_contents')) return null
  try {
    const sql = tableName
      ? `SELECT srs_id FROM gpkg_contents WHERE table_name = '${tableName.replace(/'/g, "''")}' LIMIT 1`
      : 'SELECT srs_id FROM gpkg_contents LIMIT 1'
    const result = db.exec(sql)
    if (result.length === 0 || result[0].values.length === 0) return null
    const val = result[0].values[0][0]
    if (typeof val === 'number') return val
    if (typeof val === 'string') {
      const n = parseInt(val, 10)
      if (!Number.isNaN(n)) return n
    }
  } catch {
    // ignore — fall back to first SRS row
  }
  return null
}

function querySrsById(db: Database, srsId: number): SrsRow | null {
  try {
    const result = db.exec(
      `SELECT srs_id, srs_name, organization, organization_coordsys_id, definition, definition_12_063 FROM gpkg_spatial_ref_sys WHERE srs_id = ${srsId} LIMIT 1`
    )
    return result.length > 0 ? rowToSrs(result[0]) : null
  } catch {
    return null
  }
}

function queryFirstSrs(db: Database): SrsRow | null {
  try {
    const result = db.exec(
      'SELECT srs_id, srs_name, organization, organization_coordsys_id, definition, definition_12_063 FROM gpkg_spatial_ref_sys LIMIT 1'
    )
    return result.length > 0 ? rowToSrs(result[0]) : null
  } catch {
    return null
  }
}

function rowToSrs(result: QueryExecResult): SrsRow | null {
  if (result.values.length === 0) return null
  const row = result.values[0]
  const coordsysId =
    typeof row[3] === 'number' ? row[3] : row[3] != null ? parseInt(String(row[3]), 10) : null
  return {
    srsId: typeof row[0] === 'number' ? row[0] : parseInt(String(row[0]), 10),
    srsName: (row[1] as string) ?? '',
    organization: row[2] != null ? String(row[2]) : null,
    organizationCoordsysId: Number.isNaN(coordsysId) ? null : coordsysId,
    definition: row[4] != null ? String(row[4]) : null,
    definition12063: row[5] != null ? String(row[5]) : null,
  }
}

/**
 * Extract package-level metadata for display.
 */
function extractMetadata(db: Database): Record<string, unknown> {
  const metadata: Record<string, unknown> = {}

  if (tableExists(db, 'gpkg_contents')) {
    try {
      const countResult = db.exec('SELECT COUNT(*) FROM gpkg_contents')
      if (countResult.length > 0) {
        const count = countResult[0].values[0][0]
        if (typeof count === 'number') {
          metadata.layerCount = count
        }
      }
    } catch {
      // ignore
    }

    try {
      const layers = db.exec('SELECT table_name, data_type, srs_id FROM gpkg_contents')
      if (layers.length > 0) {
        metadata.layers = layers[0].values.map((row) => ({
          name: row[0],
          dataType: row[1],
          srsId: typeof row[2] === 'number' ? row[2] : parseInt(String(row[2]), 10),
        }))
      }
    } catch {
      // ignore
    }
  }

  try {
    const appResult = db.exec('PRAGMA application_id')
    if (appResult.length > 0) {
      metadata.applicationId = appResult[0].values[0][0]
    }
  } catch {
    // ignore
  }

  try {
    const userVersionResult = db.exec('PRAGMA user_version')
    if (userVersionResult.length > 0) {
      metadata.userVersion = userVersionResult[0].values[0][0]
    }
  } catch {
    // ignore
  }

  return metadata
}
