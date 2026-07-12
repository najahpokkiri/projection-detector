import type { ParseResult } from '@/types'
import { analyzeCoordinates } from '@/services/detection/coordinateAnalyzer'
import { generateCandidates } from '@/services/detection/candidateGenerator'
import { scorePlausibility } from '@/services/detection/transformPlausibility'

const MAX_COORDINATE_PAIRS = 5_000
const MIN_PLAUSIBLE_CANDIDATE_SCORE = 25

function isCoordinatePair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  )
}

function validatePairCount(coordinates: [number, number][]): [number, number][] {
  if (coordinates.length === 0) {
    throw new Error('Paste at least one coordinate pair, one pair per line.')
  }
  if (coordinates.length > MAX_COORDINATE_PAIRS) {
    throw new Error(
      `Paste at most ${MAX_COORDINATE_PAIRS.toLocaleString()} coordinate pairs at a time.`
    )
  }
  return coordinates
}

function parseJsonCoordinates(input: string): [number, number][] | null {
  if (!input.startsWith('[')) return null

  let parsed: unknown
  try {
    parsed = JSON.parse(input)
  } catch {
    return null
  }

  if (isCoordinatePair(parsed)) {
    return [parsed]
  }
  if (!Array.isArray(parsed)) {
    throw new Error('JSON input must be a coordinate pair or an array of coordinate pairs.')
  }

  const coordinates: [number, number][] = []
  parsed.forEach((value, index) => {
    if (!isCoordinatePair(value)) {
      throw new Error(`JSON item ${index + 1} is not a valid [x, y] coordinate pair.`)
    }
    coordinates.push([value[0], value[1]])
  })
  return validatePairCount(coordinates)
}

function looksLikeHeader(line: string): boolean {
  const normalized = line.toLowerCase()
  return (
    /[a-z]/.test(normalized) &&
    /(x|lon|lng|longitude|easting)/.test(normalized) &&
    /(y|lat|latitude|northing)/.test(normalized)
  )
}

/**
 * Parse pasted x/y coordinate pairs without assuming a CRS.
 *
 * Accepted forms:
 * - one pair per line, separated by comma, tab, or whitespace;
 * - an optional x/y, lon/lat, or easting/northing header;
 * - a JSON pair or array of pairs.
 */
export function parseCoordinateInput(input: string): [number, number][] {
  const trimmed = input.trim()
  if (!trimmed) {
    throw new Error('Paste at least one coordinate pair, one pair per line.')
  }

  const jsonCoordinates = parseJsonCoordinates(trimmed)
  if (jsonCoordinates) return jsonCoordinates

  const lines = trimmed.replace(/;/g, '\n').split(/\r?\n/)
  const coordinates: [number, number][] = []

  lines.forEach((rawLine, index) => {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) return
    if (index === 0 && looksLikeHeader(line)) return

    const tokens = line
      .replace(/^[([]\s*/, '')
      .replace(/\s*[\])]$/, '')
      .split(/[\s,\t]+/)
      .filter(Boolean)

    if (tokens.length !== 2) {
      throw new Error(
        `Line ${index + 1} must contain exactly two numbers, such as -71.0589, 42.3601.`
      )
    }

    const x = Number(tokens[0])
    const y = Number(tokens[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      throw new Error(`Line ${index + 1} contains a value that is not a finite number.`)
    }
    coordinates.push([x, y])
  })

  return validatePairCount(coordinates)
}

/** Build the same ParseResult used by uploaded files so the existing result,
 * candidate, map, export, and GeoLibre flows work without a parallel UI path. */
export function processCoordinateInput(input: string): ParseResult {
  const coordinates = parseCoordinateInput(input)
  const analysis = analyzeCoordinates(coordinates)
  const candidates = scorePlausibility(generateCandidates(analysis), coordinates)
    .filter((candidate) => candidate.score >= MIN_PLAUSIBLE_CANDIDATE_SCORE)
    .sort((a, b) => b.score - a.score)

  const features: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: coordinates.map(([x, y], index) => ({
      type: 'Feature',
      properties: { inputRow: index + 1 },
      geometry: { type: 'Point', coordinates: [x, y] },
    })),
  }

  return {
    format: 'coordinates',
    crs: {
      status: candidates.length > 0 ? 'GUESSED' : 'UNKNOWN',
      candidates,
      evidence: [
        'No embedded CRS metadata; candidates are ranked from coordinate values and transform checks.',
      ],
      axisOrder: analysis.looksLikeDegrees
        ? analysis.possibleAxisSwap
          ? 'lat,lon'
          : 'lon,lat'
        : undefined,
      axisOrderWarning: analysis.looksLikeDegrees && analysis.possibleAxisSwap,
    },
    features,
    bbox: analysis.bbox,
    metadata: {
      source: 'pasted-coordinates',
      featureCount: coordinates.length,
      coordinateCount: coordinates.length,
      coordinateAnalysis: analysis,
    },
  }
}
