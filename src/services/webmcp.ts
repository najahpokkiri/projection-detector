import { processCoordinateInput } from '@/services/coordinateInput'
import { matchWktToEpsg } from '@/services/wktMatcher'
import { getCRSDefinition } from '@/crs/registry'

export interface WebMcpTool {
  name: string
  description: string
  inputSchema: Record<string, unknown>
  execute: (input: Record<string, unknown>) => Promise<unknown>
}

export interface ModelContextApi {
  provideContext: (tools: WebMcpTool[]) => Promise<unknown>
}

declare global {
  interface Navigator {
    modelContext?: ModelContextApi
  }
}

interface SupportedFormat {
  name: string
  extensions: string[]
  packagedAs?: string
  description: string
}

const SUPPORTED_FORMATS: SupportedFormat[] = [
  {
    name: 'Shapefile',
    extensions: ['.shp', '.shx', '.dbf', '.prj'],
    packagedAs: '.zip',
    description:
      'ESRI Shapefile uploaded as a .zip archive; CRS read from .prj or coordinate extents',
  },
  {
    name: 'GeoTIFF',
    extensions: ['.tif', '.tiff'],
    description: 'Raster GeoTIFF with embedded GeoKeys; extents used when GeoKeys are missing',
  },
  {
    name: 'GeoJSON',
    extensions: ['.geojson', '.json'],
    description:
      'GeoJSON FeatureCollection (RFC 7946); legacy CRS properties and projected coordinates identified',
  },
  {
    name: 'CSV',
    extensions: ['.csv'],
    description: 'CSV with latitude/longitude or projected coordinate columns',
  },
  {
    name: 'Excel',
    extensions: ['.xlsx'],
    description: 'Excel spreadsheet with coordinate columns',
  },
]

export function buildWebMcpTools(): WebMcpTool[] {
  return [
    {
      name: 'detect_crs_from_coordinates',
      description:
        'Detect the most likely Coordinate Reference System (CRS) from a single coordinate pair. Returns ranked EPSG candidates with confidence scores and evidence. Useful when a file has no .prj or the metadata is wrong.',
      inputSchema: {
        type: 'object',
        properties: {
          lat: { type: 'number', description: 'Latitude or Y value (northing)' },
          lon: { type: 'number', description: 'Longitude or X value (easting)' },
        },
        required: ['lat', 'lon'],
        additionalProperties: false,
      },
      execute: async (input) => {
        const lat = Number(input.lat)
        const lon = Number(input.lon)
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
          return { error: 'lat and lon must be finite numbers' }
        }
        const result = processCoordinateInput(`${lon}, ${lat}`)
        return {
          status: result.crs.status,
          candidates: result.crs.candidates?.map((c) => ({
            epsg: c.epsg,
            name: c.name,
            score: c.score,
            evidence: c.evidence,
          })),
          evidence: result.crs.evidence,
          axisOrder: result.crs.axisOrder,
        }
      },
    },
    {
      name: 'detect_crs_from_wkt',
      description:
        'Match a WKT, PROJ, or PROJJSON string to its EPSG code. Returns the best match with confidence, the detected source format, and ranked alternative candidates.',
      inputSchema: {
        type: 'object',
        properties: {
          wkt: {
            type: 'string',
            description: 'WKT1, WKT2, ESRI WKT, PROJ string, or PROJJSON to identify',
          },
        },
        required: ['wkt'],
        additionalProperties: false,
      },
      execute: async (input) => {
        const wkt = typeof input.wkt === 'string' ? input.wkt : ''
        if (wkt.trim() === '') {
          return { error: 'wkt must be a non-empty string' }
        }
        const result = matchWktToEpsg(wkt)
        return {
          exact: result.exact,
          epsg: result.epsg,
          name: result.name,
          confidence: result.confidence,
          source: result.source,
          candidates: result.candidates,
          error: result.error,
        }
      },
    },
    {
      name: 'get_crs_info',
      description:
        'Look up CRS metadata by EPSG code. Returns the canonical name, WKT definition, PROJ4 string, unit, region, and valid bounds.',
      inputSchema: {
        type: 'object',
        properties: {
          epsg: { type: 'number', description: 'EPSG code (e.g. 4326 for WGS 84)' },
        },
        required: ['epsg'],
        additionalProperties: false,
      },
      execute: async (input) => {
        const epsg = Number(input.epsg)
        if (!Number.isFinite(epsg) || epsg <= 0) {
          return { error: 'epsg must be a positive finite number' }
        }
        const def = getCRSDefinition(epsg)
        if (!def) {
          return {
            epsg,
            found: false,
            error: `EPSG:${epsg} is not in the bundled registry; try a Tier 1 code or fetch from epsg.io`,
          }
        }
        return {
          epsg: def.epsg,
          found: true,
          name: def.name,
          wkt: def.wkt,
          proj4: def.proj4,
          unit: def.unit,
          region: def.region,
          bounds: def.bounds,
        }
      },
    },
    {
      name: 'list_supported_formats',
      description:
        'List the geospatial file formats Projection Finder can parse and detect CRS from, with their accepted extensions. Detection is local by default; native cloud operations require an explicit user choice.',
      inputSchema: {
        type: 'object',
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        return {
          formats: SUPPORTED_FORMATS,
          note: 'Detection is local by default. Native cloud operations require an explicit user choice.',
        }
      },
    },
  ]
}

export function initWebMCP(): void {
  const api = navigator.modelContext
  if (!api || typeof api.provideContext !== 'function') return

  const tools = buildWebMcpTools()
  void api.provideContext(tools).catch(() => {})
}
