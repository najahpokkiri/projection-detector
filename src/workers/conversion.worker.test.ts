import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseShapefile } from '@/services/parsers/shapefileParser'
import {
  ConversionWorkerError,
  LocalConversionClient,
  type ConversionWorkerLike,
} from './conversionClient'
import { executeConversion, executeParse } from './conversion.worker'
import { PF500_LIMITS, type LocalConversionWorkerResponse } from './protocol'

const points: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { name: 'London', rank: 1 },
      geometry: { type: 'Point', coordinates: [-0.1278, 51.5074] },
    },
    {
      type: 'Feature',
      properties: { name: 'Paris', rank: 2 },
      geometry: { type: 'Point', coordinates: [2.3522, 48.8566] },
    },
  ],
}

function bytes(text: string): ArrayBuffer {
  const encoded = new TextEncoder().encode(text)
  const output = new ArrayBuffer(encoded.byteLength)
  new Uint8Array(output).set(encoded)
  return output
}

function jsonBytes(value: unknown): ArrayBuffer {
  return bytes(JSON.stringify(value))
}

async function corpusBytes(relativePath: string): Promise<ArrayBuffer> {
  const input = await readFile(
    path.resolve(process.cwd(), 'fixtures/projectionfinder', relativePath)
  )
  const output = new ArrayBuffer(input.byteLength)
  new Uint8Array(output).set(input)
  return output
}

function zipEntryNames(buffer: ArrayBuffer): string[] {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const names: string[] = []
  let offset = 0
  while (offset + 30 <= bytes.byteLength && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const compressedSize = view.getUint32(offset + 18, true)
    names.push(new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength)))
    offset += 30 + nameLength + extraLength + compressedSize
  }
  return names
}

function pointCollection(featureCount: number, coordinatesPerFeature = 1): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: Array.from({ length: featureCount }, (_, featureIndex) => ({
      type: 'Feature',
      properties: { featureIndex },
      geometry: coordinatesPerFeature === 1
        ? { type: 'Point', coordinates: [featureIndex / 100, featureIndex / 200] }
        : {
            type: 'LineString',
            coordinates: Array.from({ length: coordinatesPerFeature }, (_, coordinateIndex) => [
              coordinateIndex / 100,
              coordinateIndex / 200,
            ]),
          },
    })),
  }
}

describe('PF-500 local conversion worker protocol', () => {
  it('parses an eligible upload inside the Worker without converting away CRS evidence', async () => {
    const parsed = await executeParse({
      type: 'parse',
      id: 'parse-geojson',
      format: 'geojson',
      input: jsonBytes(points),
    })
    expect(parsed.features?.features).toHaveLength(2)
    expect(parsed.crs).toMatchObject({ status: 'FOUND', epsg: 4326 })
  })

  it('round trips GeoJSON points through a real Shapefile ZIP', async () => {
    const encoded = await executeConversion({
      type: 'convert',
      id: 'zip-round-trip',
      operation: 'geojson-to-shapefile',
      input: jsonBytes(points),
    })

    expect(encoded.mimeType).toBe('application/zip')
    expect(encoded.summary).toMatchObject({
      format: 'geojson',
      featureCount: 2,
      crsStatus: 'FOUND',
      epsg: 4326,
    })
    const parsed = await parseShapefile(encoded.data)
    expect(parsed.features?.features).toHaveLength(2)
    expect(parsed.features?.features[0].properties).toMatchObject({ name: 'London', rank: 1 })
    expect((parsed.features?.features[0].geometry as GeoJSON.Point).coordinates).toEqual([
      -0.1278, 51.5074,
    ])
  })

  it('retains canonical UTM source CRS metadata and rejects canonical mixed geometry', async () => {
    const utmRoundTrip = await executeConversion({
      type: 'convert',
      id: 'pf005-utm33n-round-trip',
      operation: 'geojson-to-shapefile',
      input: await corpusBytes('vectors/epsg32633-utm.geojson'),
    })
    const parsed = await parseShapefile(utmRoundTrip.data)
    expect(parsed.crs).toMatchObject({ status: 'FOUND', epsg: 32633 })
    expect(parsed.features?.features).toHaveLength(1)
    expect(parsed.features?.features[0].properties).toMatchObject({
      source: 'synthetic-UTM-zone-33N',
    })
    // The established Shapefile parser normalizes decoded display geometry to
    // WGS84 while retaining the source CRS above; this is not a reprojection
    // acceptance claim for the local conversion direction.
    expect((parsed.features?.features[0].geometry as GeoJSON.Point).coordinates).toEqual([
      expect.closeTo(12.4924, 5),
      expect.closeTo(41.8902, 5),
    ])

    await expect(
      executeConversion({
        type: 'convert',
        id: 'pf005-mixed-geometry-denied',
        operation: 'geojson-to-shapefile',
        input: await corpusBytes('vectors/wgs84-mixed-unicode.geojson'),
      })
    ).rejects.toMatchObject({ code: 'PF500_UNSUPPORTED_GEOMETRY' })
  })

  it('preserves homogeneous polygon and line geometries in Shapefile records', async () => {
    const polygon: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'polygon' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [0, 0],
                [2, 0],
                [2, 2],
                [0, 2],
                [0, 0],
              ],
            ],
          },
        },
      ],
    }
    const polygonZip = await executeConversion({
      type: 'convert',
      id: 'polygon-zip',
      operation: 'geojson-to-shapefile',
      input: jsonBytes(polygon),
    })
    const parsedPolygon = await parseShapefile(polygonZip.data)
    expect(parsedPolygon.features?.features[0].geometry.type).toBe('Polygon')
    expect(parsedPolygon.features?.features[0].properties).toMatchObject({ kind: 'polygon' })
    expect(parsedPolygon.crs.status).toBe('FOUND')
    expect(parsedPolygon.crs.epsg).toBe(4326)
    expect(
      (parsedPolygon.features?.features[0].geometry as GeoJSON.Polygon).coordinates[0]
    ).toEqual([
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
      [0, 0],
    ])

    const line: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'line' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [0, 0],
              [1, 1],
              [2, 0],
            ],
          },
        },
      ],
    }
    const lineZip = await executeConversion({
      type: 'convert',
      id: 'line-zip',
      operation: 'geojson-to-shapefile',
      input: jsonBytes(line),
    })
    const parsedLine = await parseShapefile(lineZip.data)
    expect(parsedLine.features?.features[0].geometry.type).toBe('LineString')
    expect(parsedLine.features?.features[0].properties).toMatchObject({ kind: 'line' })
    expect((parsedLine.features?.features[0].geometry as GeoJSON.LineString).coordinates).toEqual([
      [0, 0],
      [1, 1],
      [2, 0],
    ])

    const multiPolygon: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { kind: 'multi-polygon' },
          geometry: {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [10, 10],
                  [11, 10],
                  [11, 11],
                  [10, 11],
                  [10, 10],
                ],
              ],
              [
                [
                  [20, 20],
                  [21, 20],
                  [21, 21],
                  [20, 21],
                  [20, 20],
                ],
              ],
            ],
          },
        },
      ],
    }
    const multiPolygonZip = await executeConversion({
      type: 'convert',
      id: 'multi-polygon-zip',
      operation: 'geojson-to-shapefile',
      input: jsonBytes(multiPolygon),
    })
    const parsedMultiPolygon = await parseShapefile(multiPolygonZip.data)
    expect(parsedMultiPolygon.features?.features[0].properties).toMatchObject({
      kind: 'multi-polygon',
    })
    expect(parsedMultiPolygon.features?.features[0].geometry.type).toMatch(/Polygon/)
  })

  it('converts CSV coordinates to GeoJSON and back without changing coordinates', async () => {
    const csv = bytes('name,lat,lon\r\nLondon,51.5074,-0.1278\r\nParis,48.8566,2.3522\r\n')
    const geojson = await executeConversion({
      type: 'convert',
      id: 'csv-to-json',
      operation: 'csv-to-geojson',
      input: csv,
    })
    const parsed = JSON.parse(new TextDecoder().decode(geojson.data)) as GeoJSON.FeatureCollection
    expect(parsed.features).toHaveLength(2)
    expect((parsed.features[0].geometry as GeoJSON.Point).coordinates).toEqual([-0.1278, 51.5074])

    const back = await executeConversion({
      type: 'convert',
      id: 'json-to-csv',
      operation: 'geojson-to-csv',
      input: geojson.data,
    })
    expect(new TextDecoder().decode(back.data)).toContain('name,lat,lon')
    expect(new TextDecoder().decode(back.data)).toContain('London,51.5074,-0.1278')
  })

  it('binds every supported direction to PF-005 field, encoding, CRS, geometry, count, and ZIP-sidecar invariants', async () => {
    const csvInput = await corpusBytes('vectors/mixed-null-unicode.csv')
    const csvToGeoJson = await executeConversion({
      type: 'convert', id: 'pf005-csv-to-geojson', operation: 'csv-to-geojson', input: csvInput,
    })
    const geoJson = JSON.parse(new TextDecoder().decode(csvToGeoJson.data)) as GeoJSON.FeatureCollection
    expect(csvToGeoJson.summary).toMatchObject({ format: 'csv', featureCount: 3, crsStatus: 'FOUND', epsg: 4326 })
    expect(geoJson.features).toHaveLength(3)
    expect(geoJson.features.map((feature) => feature.properties?.label)).toEqual(['Café', '東京', 'Δelta'])
    expect(geoJson.features.map((feature) => feature.geometry?.type)).toEqual(['Point', 'Point', 'Point'])
    expect((geoJson.features[2].geometry as GeoJSON.Point).coordinates).toEqual([-179.9, 10])

    const geoJsonToCsv = await executeConversion({
      type: 'convert', id: 'pf005-geojson-to-csv', operation: 'geojson-to-csv', input: csvToGeoJson.data,
    })
    const csvText = new TextDecoder().decode(geoJsonToCsv.data)
    expect(geoJsonToCsv.summary).toMatchObject({ format: 'geojson', featureCount: 3, crsStatus: 'FOUND', epsg: 4326 })
    expect(csvText).toContain('id,label,optional,lat,lon')
    expect(csvText).toContain('1,Café,,41.8902,12.4924')
    expect(csvText).toContain('2,東京,NULL,41.9,12.5')
    expect(csvText).toContain('3,Δelta,,10,-179.9')

    const geoJsonToShapefile = await executeConversion({
      type: 'convert', id: 'pf005-geojson-to-shapefile', operation: 'geojson-to-shapefile', input: csvToGeoJson.data,
    })
    expect(geoJsonToShapefile.mimeType).toBe('application/zip')
    expect(zipEntryNames(geoJsonToShapefile.data).sort()).toEqual(
      ['data.cpg', 'data.dbf', 'data.prj', 'data.shp', 'data.shx']
    )
    const shapefile = await parseShapefile(geoJsonToShapefile.data)
    expect(shapefile.crs).toMatchObject({ status: 'FOUND', epsg: 4326 })
    expect(shapefile.features?.features).toHaveLength(3)
    expect(shapefile.features?.features.map((feature) => feature.properties?.label)).toEqual(['Café', '東京', 'Δelta'])
    expect(shapefile.features?.features.map((feature) => feature.geometry?.type)).toEqual(['Point', 'Point', 'Point'])

    const shapefileToGeoJson = await executeConversion({
      type: 'convert', id: 'pf005-shapefile-to-geojson', operation: 'shapefile-to-geojson', input: geoJsonToShapefile.data,
    })
    const returnedGeoJson = JSON.parse(new TextDecoder().decode(shapefileToGeoJson.data)) as GeoJSON.FeatureCollection
    expect(shapefileToGeoJson.summary).toMatchObject({ format: 'shapefile', featureCount: 3, crsStatus: 'FOUND', epsg: 4326 })
    expect(returnedGeoJson.features).toHaveLength(3)
    expect(returnedGeoJson.features.map((feature) => feature.properties?.label)).toEqual(['Café', '東京', 'Δelta'])
    expect(returnedGeoJson.features.map((feature) => feature.geometry?.type)).toEqual(['Point', 'Point', 'Point'])
  })

  it('fails closed for ambiguous CRS, non-finite data, oversize inputs, request spoofing, and measured count limits', async () => {
    await expect(executeConversion({
      type: 'convert', id: 'pf005-axis-order-denied', operation: 'geojson-to-csv',
      input: await corpusBytes('vectors/axis-order-ambiguous.geojson'),
    })).rejects.toMatchObject({ code: 'PF500_CRS_AMBIGUOUS' })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-unknown-crs-denied', operation: 'geojson-to-csv',
      input: await corpusBytes('vectors/unknown-crs.geojson'),
    })).rejects.toMatchObject({ code: 'PF500_CRS_AMBIGUOUS' })

    const projectedGeoJson = await corpusBytes('vectors/epsg32633-utm.geojson')
    await expect(executeConversion({
      type: 'convert', id: 'pf500-projected-csv-denied', operation: 'geojson-to-csv',
      input: projectedGeoJson,
    })).rejects.toMatchObject({ code: 'PF500_CRS_AMBIGUOUS' })

    const projectedShapefile = await executeConversion({
      type: 'convert', id: 'pf500-projected-shapefile-source', operation: 'geojson-to-shapefile',
      input: projectedGeoJson,
    })
    await expect(executeConversion({
      type: 'convert', id: 'pf500-projected-shapefile-denied', operation: 'shapefile-to-geojson',
      input: projectedShapefile.data,
    })).rejects.toMatchObject({ code: 'PF500_CRS_AMBIGUOUS' })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-nonfinite-denied', operation: 'geojson-to-shapefile',
      input: await corpusBytes('vectors/nonfinite-coordinate.geojson'),
    })).rejects.toMatchObject({ code: 'PF500_INVALID_INPUT' })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-oversize-denied', operation: 'geojson-to-csv',
      input: new ArrayBuffer(PF500_LIMITS.maxInputBytes + 1),
    })).rejects.toMatchObject({ code: 'PF500_INPUT_TOO_LARGE', limit: PF500_LIMITS.maxInputBytes })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-feature-limit-denied', operation: 'geojson-to-csv', input: jsonBytes(pointCollection(PF500_LIMITS.maxFeatures + 1)),
    })).rejects.toMatchObject({ code: 'PF500_FEATURE_LIMIT', limit: PF500_LIMITS.maxFeatures })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-coordinate-limit-denied', operation: 'geojson-to-csv', input: jsonBytes(pointCollection(1, PF500_LIMITS.maxCoordinates + 1)),
    })).rejects.toMatchObject({ code: 'PF500_COORDINATE_LIMIT', limit: PF500_LIMITS.maxCoordinates })

    const tooManyProperties = Object.fromEntries(
      Array.from({ length: PF500_LIMITS.maxProperties + 1 }, (_, index) => [`field_${index}`, index])
    )
    await expect(executeConversion({
      type: 'convert', id: 'pf005-property-limit-denied', operation: 'geojson-to-csv',
      input: jsonBytes({
        type: 'FeatureCollection',
        features: [{ type: 'Feature', properties: tooManyProperties, geometry: { type: 'Point', coordinates: [0, 0] } }],
      }),
    })).rejects.toMatchObject({ code: 'PF500_PROPERTY_LIMIT', limit: PF500_LIMITS.maxProperties })

    const csvHeaders = [...Object.keys(tooManyProperties), 'lat', 'lon']
    await expect(executeConversion({
      type: 'convert', id: 'pf005-csv-property-limit-denied', operation: 'csv-to-geojson',
      input: bytes(`${csvHeaders.join(',')}\n${[...Object.values(tooManyProperties), 0, 0].join(',')}\n`),
    })).rejects.toMatchObject({ code: 'PF500_PROPERTY_LIMIT', limit: PF500_LIMITS.maxProperties })

    await expect(executeConversion({
      type: 'convert', id: 'pf005-unsupported-request-denied', operation: 'not-a-direction' as never, input: jsonBytes(points),
    })).rejects.toMatchObject({ code: 'PF500_INVALID_REQUEST' })
  })

  it('returns bounded structured errors without exposing parser details', async () => {
    await expect(
      executeConversion({
        type: 'convert',
        id: 'bad-json',
        operation: 'geojson-to-csv',
        input: bytes('{ not json and secret-file-name.geojson }'),
      })
    ).rejects.toMatchObject({ code: 'PF500_INVALID_INPUT' })

    const invalid = await executeConversion({
      type: 'convert',
      id: 'bad-json-2',
      operation: 'geojson-to-csv',
      input: bytes('{ not json }'),
    }).catch((error: unknown) => error)
    expect(String((invalid as Error).stack ?? '')).not.toContain('secret-file-name')
  })

  it('rejects pre-aborted operations before parsing', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      executeConversion(
        {
          type: 'convert',
          id: 'cancelled',
          operation: 'geojson-to-csv',
          input: jsonBytes(points),
        },
        controller.signal
      )
    ).rejects.toMatchObject({ code: 'PF500_CANCELLED' })
  })
})

class FakeWorker implements ConversionWorkerLike {
  readonly transfers: Transferable[][] = []
  readonly messages: unknown[] = []
  terminateCalls = 0
  private readonly messageListeners = new Set<(event: MessageEvent) => void>()
  private readonly errorListeners = new Set<(event: ErrorEvent) => void>()
  private cancelled = false

  postMessage(message: unknown, transfer?: Transferable[]): void {
    this.messages.push(message)
    if (transfer) this.transfers.push(transfer)
    const request = message as {
      type: string
      id: string
      operation?: 'csv-to-geojson'
      input?: ArrayBuffer
    }
    if (request.type === 'cancel') {
      this.cancelled = true
      queueMicrotask(() =>
        this.emit({
          type: 'result',
          id: request.id,
          ok: false,
          error: {
            code: 'PF500_CANCELLED',
            message: 'Conversion cancelled',
            operation: request.operation,
          },
        } satisfies LocalConversionWorkerResponse)
      )
      return
    }
    queueMicrotask(() => {
      if (this.cancelled) return
      this.emit({
        type: 'result',
        id: request.id,
        ok: true,
        result: {
          operation: request.operation ?? 'csv-to-geojson',
          data: request.input ?? new ArrayBuffer(0),
          mimeType: 'application/geo+json',
          fileName: 'conversion.geojson',
          summary: { format: 'csv', featureCount: 0, crsStatus: 'UNKNOWN' },
          inputBytes: request.input?.byteLength ?? 0,
          outputBytes: request.input?.byteLength ?? 0,
        },
      } satisfies LocalConversionWorkerResponse)
    })
  }

  addEventListener(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void
  ): void {
    if (type === 'message') this.messageListeners.add(listener as (event: MessageEvent) => void)
    else this.errorListeners.add(listener as (event: ErrorEvent) => void)
  }

  removeEventListener(
    type: 'message' | 'error',
    listener: (event: MessageEvent | ErrorEvent) => void
  ): void {
    if (type === 'message') this.messageListeners.delete(listener as (event: MessageEvent) => void)
    else this.errorListeners.delete(listener as (event: ErrorEvent) => void)
  }

  terminate(): void {
    this.terminateCalls += 1
    this.cancelled = true
  }

  listenerCount(type: 'message' | 'error'): number {
    return type === 'message' ? this.messageListeners.size : this.errorListeners.size
  }

  private emit(response: LocalConversionWorkerResponse): void {
    const event = { data: response } as MessageEvent
    this.messageListeners.forEach((listener) => listener(event))
  }
}

describe('LocalConversionClient', () => {
  it('transfers input buffers and resolves worker responses', async () => {
    const fake = new FakeWorker()
    const client = new LocalConversionClient({ workerFactory: () => fake })
    const input = bytes('lat,lon\n1,2\n')
    const task = client.convert('csv-to-geojson', input)
    const result = await task.promise
    expect(result.mimeType).toBe('application/geo+json')
    expect(fake.transfers).toHaveLength(1)
    expect(fake.transfers[0][0]).toBe(input)
    client.terminate()
  })

  it('propagates structured cancellation errors', async () => {
    const fake = new FakeWorker()
    const client = new LocalConversionClient({ workerFactory: () => fake })
    const task = client.convert('csv-to-geojson', bytes('lat,lon\n1,2\n'))
    task.cancel()
    await expect(task.promise).rejects.toBeInstanceOf(ConversionWorkerError)
    await expect(task.promise).rejects.toMatchObject({ code: 'PF500_CANCELLED' })
    expect(fake.terminateCalls).toBe(1)
    expect(fake.messages.some((message) => (message as { type?: string }).type === 'cancel')).toBe(
      false
    )
    expect(fake.listenerCount('message')).toBe(0)
    expect(fake.listenerCount('error')).toBe(0)
    client.terminate()
  })

  it('hard-terminates the worker and settles every task sharing it', async () => {
    const fake = new FakeWorker()
    const client = new LocalConversionClient({ workerFactory: () => fake })
    const first = client.convert('csv-to-geojson', bytes('lat,lon\n1,2\n'))
    const second = client.parse('csv', bytes('lat,lon\n1,2\n'))

    first.cancel()

    await expect(first.promise).rejects.toMatchObject({ code: 'PF500_CANCELLED' })
    await expect(second.promise).rejects.toMatchObject({ code: 'PF500_CANCELLED' })
    expect(fake.terminateCalls).toBe(1)
    expect(fake.listenerCount('message')).toBe(0)
    expect(fake.listenerCount('error')).toBe(0)
  })
})
