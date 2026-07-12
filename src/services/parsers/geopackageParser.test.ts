import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic, Database } from 'sql.js'
import fs from 'node:fs'
import path from 'node:path'
import {
  parseGeoPackage,
  _setSqlJsLoaderForTesting,
  _resetSqlJsLoaderForTesting,
} from './geopackageParser'

let SQL: SqlJsStatic

beforeAll(async () => {
  const wasmPath = path.resolve(process.cwd(), 'node_modules/sql.js/dist/sql-wasm.wasm')
  const wasmBuffer = fs.readFileSync(wasmPath)
  // Copy into a fresh ArrayBuffer so the sql.js typings accept it
  const wasmBinary = wasmBuffer.buffer.slice(
    wasmBuffer.byteOffset,
    wasmBuffer.byteOffset + wasmBuffer.byteLength
  ) as ArrayBuffer
  SQL = await initSqlJs({ wasmBinary })
  _setSqlJsLoaderForTesting(async () => SQL)
})

afterAll(() => {
  _resetSqlJsLoaderForTesting()
})

/**
 * Build an in-memory GeoPackage with the given schema setup.
 * Returns a fresh ArrayBuffer ready to pass to parseGeoPackage.
 */
async function buildGpkg(setup: (db: Database) => void): Promise<ArrayBuffer> {
  const db = new SQL.Database()
  setup(db)
  const bytes = db.export()
  db.close()
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}

/**
 * Create the standard GeoPackage spatial ref sys table with the given rows.
 */
function createSpatialRefSysTable(
  db: Database,
  rows: Array<{
    srs_id: number
    srs_name: string
    organization: string
    organization_coordsys_id: number
    definition: string
    definition_12_063?: string | null
  }>
): void {
  db.run(`
    CREATE TABLE gpkg_spatial_ref_sys (
      srs_id INTEGER PRIMARY KEY,
      srs_name TEXT NOT NULL,
      organization TEXT NOT NULL,
      organization_coordsys_id INTEGER NOT NULL,
      definition TEXT NOT NULL,
      definition_12_063 TEXT
    )
  `)
  for (const row of rows) {
    db.run(
      `INSERT INTO gpkg_spatial_ref_sys
        (srs_id, srs_name, organization, organization_coordsys_id, definition, definition_12_063)
        VALUES (?, ?, ?, ?, ?, ?)`,
      [
        row.srs_id,
        row.srs_name,
        row.organization,
        row.organization_coordsys_id,
        row.definition,
        row.definition_12_063 ?? null,
      ]
    )
  }
}

/**
 * Create a gpkg_contents table referencing a specific srs_id.
 */
function createContentsTable(
  db: Database,
  entries: Array<{ table_name: string; data_type: string; srs_id: number }>
): void {
  db.run(`
    CREATE TABLE gpkg_contents (
      table_name TEXT PRIMARY KEY,
      data_type TEXT NOT NULL,
      srs_id INTEGER NOT NULL
    )
  `)
  for (const entry of entries) {
    db.run('INSERT INTO gpkg_contents (table_name, data_type, srs_id) VALUES (?, ?, ?)', [
      entry.table_name,
      entry.data_type,
      entry.srs_id,
    ])
  }
}

const WGS84_WKT1 = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]`

const BNG_WKT1 = `PROJCS["OSGB 1936 / British National Grid",GEOGCS["OSGB 1936",DATUM["OSGB_1936",SPHEROID["Airy 1830",6377563.396,299.3249646]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["latitude_of_origin",49],PARAMETER["central_meridian",-2],PARAMETER["scale_factor",0.9996012717],PARAMETER["false_easting",400000],PARAMETER["false_northing",-100000],UNIT["metre",1],AUTHORITY["EPSG","27700"]]`

const WGS84_WKT2 = `GEOGCRS["WGS 84",DATUM["World Geodetic System 1984",ELLIPSOID["WGS 84",6378137,298.257223563]],CS[ellipsoidal,2],AXIS["latitude",north],AXIS["longitude",east],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]`

describe('GeoPackage Parser', () => {
  describe('parseGeoPackage', () => {
    it('detects CRS from WKT1 with AUTHORITY tag', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84 geographics',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
          },
        ])
        createContentsTable(db, [{ table_name: 'points', data_type: 'features', srs_id: 4326 }])
      })

      const result = await parseGeoPackage(buffer)

      expect(result.format).toBe('geopackage')
      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      expect(result.crs.wkt).toBeDefined()
      expect(result.crs.proj4).toBeDefined()
      expect(result.crs.evidence).toContain('SRS name: WGS 84 geographics')
    })

    it('returns UNKNOWN when gpkg_spatial_ref_sys table is empty', async () => {
      const buffer = await buildGpkg((db) => {
        db.run(`
          CREATE TABLE gpkg_spatial_ref_sys (
            srs_id INTEGER PRIMARY KEY,
            srs_name TEXT NOT NULL,
            organization TEXT NOT NULL,
            organization_coordsys_id INTEGER NOT NULL,
            definition TEXT NOT NULL,
            definition_12_063 TEXT
          )
        `)
      })

      const result = await parseGeoPackage(buffer)

      expect(result.format).toBe('geopackage')
      expect(result.crs.status).toBe('UNKNOWN')
      expect(result.crs.evidence?.[0]).toContain('no rows')
    })

    it('returns UNKNOWN when gpkg_spatial_ref_sys table is missing', async () => {
      const buffer = await buildGpkg((db) => {
        db.run('CREATE TABLE some_other_table (id INTEGER)')
      })

      const result = await parseGeoPackage(buffer)

      expect(result.format).toBe('geopackage')
      expect(result.crs.status).toBe('UNKNOWN')
      expect(result.crs.evidence?.[0]).toContain('No gpkg_spatial_ref_sys table')
    })

    it('selects the SRS referenced by gpkg_contents when multiple SRS rows exist', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
          },
          {
            srs_id: 27700,
            srs_name: 'OSGB 1936 / British National Grid',
            organization: 'EPSG',
            organization_coordsys_id: 27700,
            definition: BNG_WKT1,
          },
        ])
        // The data layer references BNG, not WGS 84 — parser must pick BNG
        createContentsTable(db, [{ table_name: 'streets', data_type: 'features', srs_id: 27700 }])
      })

      const result = await parseGeoPackage(buffer)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
      expect(result.crs.evidence).toContain('SRS name: OSGB 1936 / British National Grid')
      expect(result.crs.evidence).toContain('SRS referenced by gpkg_contents (srs_id=27700)')
    })

    it('prefers WKT2 (definition_12_063) over WKT1 when both are present', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
            definition_12_063: WGS84_WKT2,
          },
        ])
      })

      const result = await parseGeoPackage(buffer)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      // The returned WKT should be the WKT2 string (it starts with GEOGCRS)
      expect(result.crs.wkt?.startsWith('GEOGCRS')).toBe(true)
      expect(result.crs.evidence).toContain('WKT source: wkt2')
    })

    it('falls back to organisation columns when WKT is "undefined"', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: 'undefined',
            definition_12_063: null,
          },
        ])
        createContentsTable(db, [{ table_name: 'layer1', data_type: 'features', srs_id: 4326 }])
      })

      const result = await parseGeoPackage(buffer)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      expect(result.crs.evidence?.some((e) => e.includes('organisation'))).toBe(true)
    })

    it('throws on a non-SQLite file', async () => {
      const fakeBuffer = new TextEncoder().encode('not a sqlite file').buffer

      await expect(parseGeoPackage(fakeBuffer)).rejects.toThrow(/SQLite header/)
    })

    it('extracts layer metadata from gpkg_contents', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
          },
        ])
        createContentsTable(db, [
          { table_name: 'layer_a', data_type: 'features', srs_id: 4326 },
          { table_name: 'layer_b', data_type: 'tiles', srs_id: 4326 },
        ])
      })

      const result = await parseGeoPackage(buffer)

      expect(result.metadata?.layerCount).toBe(2)
      const layers = result.metadata?.layers as Array<{ name: unknown; dataType: unknown }>
      expect(layers).toHaveLength(2)
      expect(layers.map((l) => l.name)).toEqual(['layer_a', 'layer_b'])
    })

    it('uses first SRS row when gpkg_contents is missing', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
          },
        ])
        // No gpkg_contents table
      })

      const result = await parseGeoPackage(buffer)

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(4326)
      expect(result.crs.evidence).toContain(
        'Using first row in gpkg_spatial_ref_sys (gpkg_contents unavailable)'
      )
    })

    it('selects SRS for a specific table when tableName option is provided', async () => {
      const buffer = await buildGpkg((db) => {
        createSpatialRefSysTable(db, [
          {
            srs_id: 4326,
            srs_name: 'WGS 84',
            organization: 'EPSG',
            organization_coordsys_id: 4326,
            definition: WGS84_WKT1,
          },
          {
            srs_id: 27700,
            srs_name: 'BNG',
            organization: 'EPSG',
            organization_coordsys_id: 27700,
            definition: BNG_WKT1,
          },
        ])
        createContentsTable(db, [
          { table_name: 'wgs_layer', data_type: 'features', srs_id: 4326 },
          { table_name: 'bng_layer', data_type: 'features', srs_id: 27700 },
        ])
      })

      const result = await parseGeoPackage(buffer, { tableName: 'bng_layer' })

      expect(result.crs.status).toBe('FOUND')
      expect(result.crs.epsg).toBe(27700)
      expect(result.crs.evidence).toContain('SRS name: BNG')
    })
  })
})
