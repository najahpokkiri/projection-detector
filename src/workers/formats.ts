import { conversionError, PF500_LIMITS, type LocalConversionOperation } from './protocol'

type NumericPosition = [number, number]

interface ZipEntry {
  name: string
  data: Uint8Array
}

interface ShapeRecord {
  content: Uint8Array
  bbox: [number, number, number, number]
}

interface DbfField {
  name: string
  key: string
  type: 'C' | 'N'
  width: number
  decimals: number
}

const WGS84_WKT =
  'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433],AUTHORITY["EPSG","4326"]]'

/** Serialize a FeatureCollection to a standards-compatible, uncompressed Shapefile ZIP. */
export function geoJsonToShapefileZip(
  collection: GeoJSON.FeatureCollection,
  prj = WGS84_WKT,
  signal?: AbortSignal
): ArrayBuffer {
  checkCollection(collection)
  const shapeType = determineShapeType(collection)
  const records = collection.features.map((feature, index) => {
    checkCancelled(signal)
    try {
      return makeShapeRecord(feature.geometry, shapeType)
    } catch (error) {
      if (isLocalError(error)) throw error
      throw conversionError(
        'PF500_UNSUPPORTED_GEOMETRY',
        `Feature ${index + 1} has unsupported geometry`,
        'geojson-to-shapefile'
      )
    }
  })
  const bbox = calculateCollectionBbox(collection)
  const { shp, shx } = buildShpAndShx(shapeType, records, bbox)
  const dbf = buildDbf(collection.features.map((feature) => feature.properties ?? {}))
  return zipStore([
    { name: 'data.shp', data: shp },
    { name: 'data.shx', data: shx },
    { name: 'data.dbf', data: dbf },
    { name: 'data.prj', data: new TextEncoder().encode(prj || WGS84_WKT) },
    { name: 'data.cpg', data: new TextEncoder().encode('UTF-8') },
  ])
}

/** Serialize point GeoJSON to the coordinate CSV dialect consumed by parseCSV. */
export function geoJsonToCsv(
  collection: GeoJSON.FeatureCollection,
  signal?: AbortSignal
): string {
  checkCollection(collection)
  const propertyKeys: string[] = []
  const seen = new Set<string>()
  for (const feature of collection.features) {
    checkCancelled(signal)
    if (!feature.geometry || feature.geometry.type !== 'Point') {
      throw conversionError(
        'PF500_UNSUPPORTED_GEOMETRY',
        'CSV conversion requires Point geometries',
        'geojson-to-csv'
      )
    }
    for (const key of Object.keys(feature.properties ?? {})) {
      if (!seen.has(key) && !/^lat$/i.test(key) && !/^lon(?:gitude)?$/i.test(key)) {
        seen.add(key)
        propertyKeys.push(key)
      }
    }
  }

  const headers = [...propertyKeys, 'lat', 'lon']
  const rows = [headers]
  for (const feature of collection.features) {
    const point = feature.geometry as GeoJSON.Point
    const properties = feature.properties ?? {}
    const [x, y] = point.coordinates
    rows.push([...propertyKeys.map((key) => properties[key]), y, x])
  }
  return rows.map((row) => row.map((value) => csvEscape(value)).join(',')).join('\r\n') + '\r\n'
}

function checkCollection(collection: GeoJSON.FeatureCollection): void {
  if (!collection || collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw conversionError('PF500_INVALID_INPUT', 'Input is not a GeoJSON FeatureCollection')
  }
  if (collection.features.length > PF500_LIMITS.maxFeatures) {
    throw conversionError('PF500_FEATURE_LIMIT', 'Feature count exceeds local conversion limit', undefined, PF500_LIMITS.maxFeatures)
  }
}

function determineShapeType(collection: GeoJSON.FeatureCollection): 1 | 3 | 5 | 8 {
  if (collection.features.length === 0) return 1
  const types = new Set(collection.features.map((feature) => feature.geometry?.type))
  const point = [...types].every((type) => type === 'Point')
  const multipoint = [...types].every((type) => type === 'MultiPoint')
  const line = [...types].every((type) => type === 'LineString' || type === 'MultiLineString')
  const polygon = [...types].every((type) => type === 'Polygon' || type === 'MultiPolygon')
  if (point) return 1
  if (multipoint) return 8
  if (line) return 3
  if (polygon) return 5
  throw conversionError(
    'PF500_UNSUPPORTED_GEOMETRY',
    'A Shapefile cannot contain mixed or unsupported geometry types',
    'geojson-to-shapefile'
  )
}

function makeShapeRecord(geometry: GeoJSON.Geometry | null, shapeType: 1 | 3 | 5 | 8): ShapeRecord {
  if (!geometry) throw conversionError('PF500_UNSUPPORTED_GEOMETRY', 'Null geometry is not supported')
  if (shapeType === 1 && geometry.type === 'Point') {
    const point = position(geometry.coordinates)
    return { content: pointContent(point), bbox: [point[0], point[1], point[0], point[1]] }
  }
  if (shapeType === 8 && geometry.type === 'MultiPoint') {
    const points = geometry.coordinates.map(position)
    return { content: multiPointContent(points), bbox: bbox(points) }
  }
  if (shapeType === 3) {
    const lines = geometry as GeoJSON.LineString | GeoJSON.MultiLineString
    const parts: GeoJSON.Position[][] = lines.type === 'LineString' ? [lines.coordinates] : lines.coordinates
    const numericParts = parts.map((part) => part.map(position))
    return { content: partsContent(3, numericParts), bbox: bbox(numericParts.flat()) }
  }
  if (shapeType === 5) {
    const polygons = geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon
    const parts: GeoJSON.Position[][] =
      polygons.type === 'Polygon' ? polygons.coordinates : polygons.coordinates.flat()
    const numericParts = parts.map((part) => closeRing(part.map(position)))
    return { content: partsContent(5, numericParts), bbox: bbox(numericParts.flat()) }
  }
  throw conversionError('PF500_UNSUPPORTED_GEOMETRY', 'Geometry does not match Shapefile type')
}

function pointContent(point: NumericPosition): Uint8Array {
  const bytes = new Uint8Array(20)
  const view = new DataView(bytes.buffer)
  view.setInt32(0, 1, true)
  view.setFloat64(4, point[0], true)
  view.setFloat64(12, point[1], true)
  return bytes
}

function multiPointContent(points: NumericPosition[]): Uint8Array {
  const bytes = new Uint8Array(40 + points.length * 16)
  const view = new DataView(bytes.buffer)
  const bounds = bbox(points)
  view.setInt32(0, 8, true)
  writeBBox(view, 4, bounds)
  view.setInt32(36, points.length, true)
  points.forEach(([x, y], index) => {
    view.setFloat64(40 + index * 16, x, true)
    view.setFloat64(48 + index * 16, y, true)
  })
  return bytes
}

function partsContent(shapeType: 3 | 5, parts: NumericPosition[][]): Uint8Array {
  const points = parts.flat()
  const bytes = new Uint8Array(44 + parts.length * 4 + points.length * 16)
  const view = new DataView(bytes.buffer)
  view.setInt32(0, shapeType, true)
  writeBBox(view, 4, bbox(points))
  view.setInt32(36, parts.length, true)
  view.setInt32(40, points.length, true)
  let pointOffset = 0
  parts.forEach((part, index) => {
    view.setInt32(44 + index * 4, pointOffset, true)
    pointOffset += part.length
  })
  points.forEach(([x, y], index) => {
    const offset = 44 + parts.length * 4 + index * 16
    view.setFloat64(offset, x, true)
    view.setFloat64(offset + 8, y, true)
  })
  return bytes
}

function buildShpAndShx(
  shapeType: 1 | 3 | 5 | 8,
  records: ShapeRecord[],
  extent: [number, number, number, number]
): { shp: Uint8Array; shx: Uint8Array } {
  const shpLengthWords = 50 + records.reduce((total, record) => total + 4 + record.content.length / 2, 0)
  const estimatedBytes = shpLengthWords * 2 + (50 + records.length * 4) * 2
  if (estimatedBytes > PF500_LIMITS.maxOutputBytes) {
    throw conversionError('PF500_OUTPUT_TOO_LARGE', 'Conversion output exceeds local limit', undefined, PF500_LIMITS.maxOutputBytes)
  }
  const shp = new Uint8Array(shpLengthWords * 2)
  writeFileHeader(shp, shpLengthWords, shapeType, extent)
  const shxLengthWords = 50 + records.length * 4
  const shx = new Uint8Array(shxLengthWords * 2)
  writeFileHeader(shx, shxLengthWords, shapeType, extent)
  let shpOffsetWords = 50
  let shpOffsetBytes = 100
  records.forEach((record, index) => {
    const contentLengthWords = record.content.length / 2
    const shpView = new DataView(shp.buffer)
    shpView.setInt32(shpOffsetBytes, index + 1, false)
    shpView.setInt32(shpOffsetBytes + 4, contentLengthWords, false)
    shp.set(record.content, shpOffsetBytes + 8)
    const shxView = new DataView(shx.buffer)
    shxView.setInt32(100 + index * 8, shpOffsetWords, false)
    shxView.setInt32(104 + index * 8, contentLengthWords, false)
    shpOffsetWords += 4 + contentLengthWords
    shpOffsetBytes += 8 + record.content.length
  })
  return { shp, shx }
}

function writeFileHeader(
  bytes: Uint8Array,
  lengthWords: number,
  shapeType: number,
  extent: [number, number, number, number]
): void {
  const view = new DataView(bytes.buffer)
  view.setInt32(0, 9994, false)
  view.setInt32(24, lengthWords, false)
  view.setInt32(28, 1000, true)
  view.setInt32(32, shapeType, true)
  writeBBox(view, 36, extent)
}

function writeBBox(view: DataView, offset: number, [minX, minY, maxX, maxY]: [number, number, number, number]): void {
  view.setFloat64(offset, minX, true)
  view.setFloat64(offset + 8, minY, true)
  view.setFloat64(offset + 16, maxX, true)
  view.setFloat64(offset + 24, maxY, true)
}

function buildDbf(properties: Array<Record<string, unknown> | null>): Uint8Array {
  const fields = discoverDbfFields(properties)
  const headerLength = 32 + fields.length * 32 + 1
  const recordLength = 1 + fields.reduce((total, field) => total + field.width, 0)
  const totalBytes = headerLength + properties.length * recordLength + 1
  if (totalBytes > PF500_LIMITS.maxOutputBytes) {
    throw conversionError('PF500_OUTPUT_TOO_LARGE', 'Conversion output exceeds local limit', undefined, PF500_LIMITS.maxOutputBytes)
  }
  const bytes = new Uint8Array(totalBytes)
  bytes.fill(0x20)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, 0x03)
  const now = new Date()
  view.setUint8(1, now.getUTCFullYear() - 1900)
  view.setUint8(2, now.getUTCMonth() + 1)
  view.setUint8(3, now.getUTCDate())
  view.setUint32(4, properties.length, true)
  view.setUint16(8, headerLength, true)
  view.setUint16(10, recordLength, true)
  fields.forEach((field, index) => {
    const offset = 32 + index * 32
    const nameBytes = new TextEncoder().encode(field.name)
    bytes.set(nameBytes.subarray(0, 10), offset)
    view.setUint8(offset + 11, field.type.charCodeAt(0))
    view.setUint8(offset + 16, field.width)
    view.setUint8(offset + 17, field.decimals)
  })
  bytes[headerLength - 1] = 0x0d
  properties.forEach((property, rowIndex) => {
    const rowOffset = headerLength + rowIndex * recordLength
    bytes[rowOffset] = 0x20
    let fieldOffset = rowOffset + 1
    fields.forEach((field) => {
      const value = property?.[field.key]
      const encoded = encodeDbfValue(value, field)
      bytes.set(encoded, fieldOffset)
      fieldOffset += field.width
    })
  })
  bytes[bytes.length - 1] = 0x1a
  return bytes
}

function discoverDbfFields(properties: Array<Record<string, unknown> | null>): DbfField[] {
  const keys: string[] = []
  const seen = new Set<string>()
  for (const property of properties) {
    for (const key of Object.keys(property ?? {})) {
      if (!seen.has(key)) {
        seen.add(key)
        keys.push(key)
      }
    }
  }
  if (keys.length > PF500_LIMITS.maxProperties) {
    throw conversionError('PF500_PROPERTY_LIMIT', 'Property count exceeds local conversion limit', undefined, PF500_LIMITS.maxProperties)
  }
  const usedNames = new Set<string>()
  return keys.map((key, index) => {
    const numeric = properties.some((property) => typeof property?.[key] === 'number')
    const baseName = key.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 10) || `field_${index + 1}`
    let name = baseName
    let suffix = 1
    while (usedNames.has(name)) {
      const suffixText = String(suffix++)
      name = `${baseName.slice(0, 10 - suffixText.length)}${suffixText}`
    }
    usedNames.add(name)
    return { name, key, type: numeric ? 'N' : 'C', width: numeric ? 18 : 254, decimals: numeric ? 6 : 0 }
  })
}

function encodeDbfValue(value: unknown, field: DbfField): Uint8Array {
  const text = value === undefined || value === null ? '' : String(value)
  const encoded = new TextEncoder().encode(text)
  const output = new Uint8Array(field.width)
  output.fill(0x20)
  const clipped = encoded.subarray(0, field.width)
  if (field.type === 'N') {
    output.set(clipped, Math.max(0, field.width - clipped.length))
  } else {
    output.set(clipped)
  }
  return output
}

function zipStore(entries: ZipEntry[]): ArrayBuffer {
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  let offset = 0
  for (const entry of entries) {
    const name = new TextEncoder().encode(entry.name)
    const crc = crc32(entry.data)
    const header = new Uint8Array(30 + name.length)
    const view = new DataView(header.buffer)
    view.setUint32(0, 0x04034b50, true)
    view.setUint16(4, 20, true)
    view.setUint16(6, 0x0800, true)
    view.setUint16(8, 0, true)
    view.setUint32(14, crc, true)
    view.setUint32(18, entry.data.length, true)
    view.setUint32(22, entry.data.length, true)
    view.setUint16(26, name.length, true)
    header.set(name, 30)
    localParts.push(header, entry.data)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, entry.data.length, true)
    centralView.setUint32(24, entry.data.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint32(42, offset, true)
    central.set(name, 46)
    centralParts.push(central)
    offset += header.length + entry.data.length
  }

  const centralOffset = offset
  const centralSize = centralParts.reduce((total, part) => total + part.length, 0)
  const eocd = new Uint8Array(22)
  const eocdView = new DataView(eocd.buffer)
  eocdView.setUint32(0, 0x06054b50, true)
  eocdView.setUint16(8, entries.length, true)
  eocdView.setUint16(10, entries.length, true)
  eocdView.setUint32(12, centralSize, true)
  eocdView.setUint32(16, centralOffset, true)
  const outputBytes = offset + centralSize + eocd.length
  if (outputBytes > PF500_LIMITS.maxOutputBytes) {
    throw conversionError('PF500_OUTPUT_TOO_LARGE', 'Conversion output exceeds local limit', undefined, PF500_LIMITS.maxOutputBytes)
  }
  const output = concat([...localParts, ...centralParts, eocd])
  return toArrayBuffer(output)
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function csvEscape(value: unknown): string {
  if (value === undefined || value === null) return ''
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function position(value: GeoJSON.Position): NumericPosition {
  const x = value[0]
  const y = value[1]
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw conversionError('PF500_INVALID_INPUT', 'Coordinates must be finite numbers')
  }
  return [x, y]
}

function closeRing(points: NumericPosition[]): NumericPosition[] {
  if (points.length < 3) throw conversionError('PF500_INVALID_INPUT', 'Polygon rings require at least three points')
  const first = points[0]
  const last = points[points.length - 1]
  return first[0] === last[0] && first[1] === last[1] ? points : [...points, first]
}

function bbox(points: NumericPosition[]): [number, number, number, number] {
  if (points.length === 0) return [0, 0, 0, 0]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of points) {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  return [minX, minY, maxX, maxY]
}

function calculateCollectionBbox(collection: GeoJSON.FeatureCollection): [number, number, number, number] {
  const points: NumericPosition[] = []
  for (const feature of collection.features) collectPositions(feature.geometry, points)
  return bbox(points)
}

function collectPositions(geometry: GeoJSON.Geometry | null, output: NumericPosition[]): void {
  if (!geometry) return
  if (geometry.type === 'GeometryCollection') {
    geometry.geometries.forEach((child) => collectPositions(child, output))
    return
  }
  const coordinates = geometry.coordinates as unknown
  const visit = (value: unknown): void => {
    if (Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number') {
      output.push(position(value as GeoJSON.Position))
      return
    }
    if (Array.isArray(value)) value.forEach(visit)
  }
  visit(coordinates)
}

function checkCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw conversionError('PF500_CANCELLED', 'Conversion cancelled')
}

function isLocalError(value: unknown): value is ReturnType<typeof conversionError> {
  return Boolean(value && typeof value === 'object' && 'code' in value && String((value as { code?: unknown }).code).startsWith('PF500_'))
}

function concat(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0))
  let offset = 0
  for (const part of parts) {
    output.set(part, offset)
    offset += part.length
  }
  return output
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(buffer).set(bytes)
  return buffer
}

export function defaultFileName(operation: LocalConversionOperation): string {
  switch (operation) {
    case 'geojson-to-shapefile':
      return 'conversion.zip'
    case 'shapefile-to-geojson':
    case 'csv-to-geojson':
      return 'conversion.geojson'
    case 'geojson-to-csv':
      return 'conversion.csv'
  }
}
