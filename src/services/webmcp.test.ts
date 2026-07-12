import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { initWebMCP, buildWebMcpTools, type WebMcpTool, type ModelContextApi } from './webmcp'

function setModelContext(api: ModelContextApi | undefined): void {
  Object.defineProperty(navigator, 'modelContext', {
    value: api,
    configurable: true,
    writable: true,
  })
}

function getModelContext(): ModelContextApi | undefined {
  return navigator.modelContext
}

describe('initWebMCP', () => {
  beforeEach(() => {
    setModelContext(undefined)
  })

  afterEach(() => {
    setModelContext(undefined)
  })

  it('is a no-op when navigator.modelContext is undefined', () => {
    expect(getModelContext()).toBeUndefined()
    expect(() => initWebMCP()).not.toThrow()
  })

  it('is a no-op when provideContext is not a function', () => {
    setModelContext({} as ModelContextApi)
    expect(() => initWebMCP()).not.toThrow()
  })

  it('calls provideContext with the four tool definitions when available', () => {
    const provideContext = vi.fn().mockResolvedValue(undefined)
    setModelContext({ provideContext })
    initWebMCP()
    expect(provideContext).toHaveBeenCalledTimes(1)
    const tools = provideContext.mock.calls[0][0] as WebMcpTool[]
    expect(tools).toHaveLength(4)
    expect(tools.map((t) => t.name)).toEqual([
      'detect_crs_from_coordinates',
      'detect_crs_from_wkt',
      'get_crs_info',
      'list_supported_formats',
    ])
  })

  it('each tool has name, description, inputSchema, and execute callback', () => {
    const provideContext = vi.fn().mockResolvedValue(undefined)
    setModelContext({ provideContext })
    initWebMCP()
    const tools = provideContext.mock.calls[0][0] as WebMcpTool[]
    for (const tool of tools) {
      expect(typeof tool.name).toBe('string')
      expect(tool.name.length).toBeGreaterThan(0)
      expect(typeof tool.description).toBe('string')
      expect(tool.description.length).toBeGreaterThan(10)
      expect(typeof tool.inputSchema).toBe('object')
      expect(tool.inputSchema).not.toBeNull()
      expect(typeof tool.execute).toBe('function')
    }
  })

  it('swallows rejection from provideContext without throwing', () => {
    const provideContext = vi.fn().mockRejectedValue(new Error('not allowed'))
    setModelContext({ provideContext })
    expect(() => initWebMCP()).not.toThrow()
  })
})

describe('buildWebMcpTools', () => {
  const tools = buildWebMcpTools()

  it('detect_crs_from_coordinates returns ranked candidates for a real coordinate', async () => {
    const tool = tools.find((t) => t.name === 'detect_crs_from_coordinates')!
    const result = (await tool.execute({ lat: 42.3601, lon: -71.0589 })) as {
      status: string
      candidates: Array<{ epsg: number; name: string; score: number }>
    }
    expect(result.status).toMatch(/^(FOUND|GUESSED|UNKNOWN)$/)
    if (result.candidates && result.candidates.length > 0) {
      expect(result.candidates[0]).toHaveProperty('epsg')
      expect(result.candidates[0]).toHaveProperty('score')
    }
  })

  it('detect_crs_from_coordinates rejects non-finite input', async () => {
    const tool = tools.find((t) => t.name === 'detect_crs_from_coordinates')!
    const result = await tool.execute({ lat: Number.NaN, lon: Number.NaN })
    expect(result).toEqual({ error: 'lat and lon must be finite numbers' })
  })

  it('detect_crs_from_wkt returns the EPSG code for a WGS 84 WKT with AUTHORITY tag', async () => {
    const tool = tools.find((t) => t.name === 'detect_crs_from_wkt')!
    const wkt = `GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]`
    const result = (await tool.execute({ wkt })) as { exact: boolean; epsg: number | null }
    expect(result.exact).toBe(true)
    expect(result.epsg).toBe(4326)
  })

  it('detect_crs_from_wkt rejects empty input', async () => {
    const tool = tools.find((t) => t.name === 'detect_crs_from_wkt')!
    const result = await tool.execute({ wkt: '   ' })
    expect(result).toEqual({ error: 'wkt must be a non-empty string' })
  })

  it('get_crs_info returns name, WKT, and PROJ4 for EPSG:4326', async () => {
    const tool = tools.find((t) => t.name === 'get_crs_info')!
    const result = (await tool.execute({ epsg: 4326 })) as {
      epsg: number
      found: boolean
      name: string
      wkt: string
      proj4: string
    }
    expect(result.found).toBe(true)
    expect(result.epsg).toBe(4326)
    expect(result.name).toBe('WGS 84')
    expect(typeof result.wkt).toBe('string')
    expect(result.wkt.length).toBeGreaterThan(0)
    expect(typeof result.proj4).toBe('string')
    expect(result.proj4.length).toBeGreaterThan(0)
  })

  it('get_crs_info returns not found for an unknown EPSG code', async () => {
    const tool = tools.find((t) => t.name === 'get_crs_info')!
    const result = (await tool.execute({ epsg: 9999999 })) as {
      found: boolean
      error: string
    }
    expect(result.found).toBe(false)
    expect(result.error).toContain('9999999')
  })

  it('get_crs_info rejects non-positive input', async () => {
    const tool = tools.find((t) => t.name === 'get_crs_info')!
    const result = await tool.execute({ epsg: -1 })
    expect(result).toEqual({ error: 'epsg must be a positive finite number' })
  })

  it('list_supported_formats returns the five supported formats', async () => {
    const tool = tools.find((t) => t.name === 'list_supported_formats')!
    const result = (await tool.execute({})) as {
      formats: Array<{ name: string; extensions: string[] }>
      note: string
    }
    expect(result.formats).toHaveLength(5)
    expect(result.formats.map((f) => f.name)).toEqual(
      expect.arrayContaining(['Shapefile', 'GeoTIFF', 'GeoJSON', 'CSV', 'Excel'])
    )
    for (const format of result.formats) {
      expect(format.extensions.length).toBeGreaterThan(0)
    }
  })
})
