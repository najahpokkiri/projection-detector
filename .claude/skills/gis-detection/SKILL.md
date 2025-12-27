---
name: gis-detection
description: Implement GIS file parsing and CRS detection logic. Use when working on coordinate detection, projection transformations, or file format parsing.
allowed-tools: Read, Glob, Grep, Edit, Write, Bash(npm run test:*), Bash(python:*)
---

# GIS Detection Patterns

## Core Concepts

### CRS Status Types
```typescript
type CRSStatus = 'FOUND' | 'GUESSED' | 'UNKNOWN'

interface CRSResult {
  status: CRSStatus
  epsg?: number
  wkt?: string
  proj4?: string
  candidates?: CRSCandidate[]
  evidence?: string[]
}

interface CRSCandidate {
  epsg: number
  name: string
  score: number  // 0-100
  evidence: string[]
}
```

### Detection Flow
```
File Input → Format Detection → Parse → Extract/Guess CRS → Rank Candidates → Preview
```

## File Format Handlers

### Shapefile (.zip)
```typescript
import shpjs from 'shpjs'

async function parseShapefile(zipBuffer: ArrayBuffer): Promise<ParseResult> {
  // shpjs extracts and parses all components
  const geojson = await shpjs(zipBuffer)

  // Check for .prj file content (CRS found)
  // If missing, analyze coordinates for guessing

  return {
    features: geojson.features,
    crs: extractOrGuessCRS(geojson, prjContent)
  }
}
```

### GeoTIFF (.tif)
```typescript
import GeoTIFF from 'geotiff'

async function parseGeoTIFF(buffer: ArrayBuffer): Promise<ParseResult> {
  const tiff = await GeoTIFF.fromArrayBuffer(buffer)
  const image = await tiff.getImage()

  // Extract georeferencing
  const bbox = image.getBoundingBox()
  const geoKeys = image.getGeoKeys()

  // geoKeys contains CRS information
  const epsg = geoKeys.ProjectedCSTypeGeoKey || geoKeys.GeographicTypeGeoKey

  return {
    bbox,
    pixelSize: image.getResolution(),
    crs: epsg ? { status: 'FOUND', epsg } : guessCRS(bbox)
  }
}
```

### GeoJSON (.json, .geojson)
```typescript
function parseGeoJSON(content: string): ParseResult {
  const geojson = JSON.parse(content)

  // RFC 7946: GeoJSON uses WGS84 by default
  // But validate coordinates are actually in degree range

  const coords = extractAllCoordinates(geojson)
  const analysis = analyzeCoordinates(coords)

  if (analysis.looksLikeDegrees) {
    return {
      features: geojson.features,
      crs: { status: 'FOUND', epsg: 4326, evidence: ['RFC 7946 default'] }
    }
  }

  // Coordinates look projected - switch to guessing mode
  return {
    features: geojson.features,
    crs: guessCRS(coords, analysis)
  }
}
```

### GeoPackage (.gpkg)
```typescript
import { GeoPackage } from '@ngageoint/geopackage'

async function parseGeoPackage(buffer: ArrayBuffer): Promise<ParseResult> {
  const gpkg = await GeoPackage.open(buffer)

  const layers = gpkg.getFeatureTables()
  const results = []

  for (const layerName of layers) {
    const dao = gpkg.getFeatureDao(layerName)
    const srs = dao.srs

    results.push({
      layer: layerName,
      crs: {
        status: 'FOUND',
        epsg: srs.organization_coordsys_id,
        wkt: srs.definition
      }
    })
  }

  return { layers: results }
}
```

## Coordinate Analysis

### Unit Detection
```typescript
function analyzeCoordinates(coords: [number, number][]): CoordAnalysis {
  const xs = coords.map(c => c[0])
  const ys = coords.map(c => c[1])

  const xRange = Math.max(...xs) - Math.min(...xs)
  const yRange = Math.max(...ys) - Math.min(...ys)
  const xMag = Math.max(Math.abs(Math.max(...xs)), Math.abs(Math.min(...xs)))
  const yMag = Math.max(Math.abs(Math.max(...ys)), Math.abs(Math.min(...ys)))

  // Degree-like: values typically -180 to 180, -90 to 90
  const looksLikeDegrees = xMag <= 180 && yMag <= 90

  // Meter-like: large magnitudes (thousands to millions)
  const looksLikeMeters = xMag > 1000 || yMag > 1000

  // Feet: similar to meters but different scale
  const looksLikeFeet = xMag > 100000 && !looksLikeMeters

  return {
    looksLikeDegrees,
    looksLikeMeters,
    looksLikeFeet,
    bbox: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    centroid: [xs.reduce((a,b) => a+b) / xs.length, ys.reduce((a,b) => a+b) / ys.length]
  }
}
```

### Axis Order Detection
```typescript
function detectAxisOrder(coords: [number, number][]): 'xy' | 'yx' | 'ambiguous' {
  // Check if swapping X/Y produces more plausible results
  const normal = analyzeCoordinates(coords)
  const swapped = analyzeCoordinates(coords.map(([x, y]) => [y, x]))

  if (normal.looksLikeDegrees && !swapped.looksLikeDegrees) return 'xy'
  if (swapped.looksLikeDegrees && !normal.looksLikeDegrees) return 'yx'
  return 'ambiguous'
}
```

## CRS Candidate Scoring

```typescript
import proj4 from 'proj4'

function scoreCandidates(
  coords: [number, number][],
  candidateEPSGs: number[]
): CRSCandidate[] {
  const results: CRSCandidate[] = []

  for (const epsg of candidateEPSGs) {
    try {
      // Transform sample to WGS84
      const transformed = coords.slice(0, 50).map(coord =>
        proj4(`EPSG:${epsg}`, 'EPSG:4326', coord)
      )

      const analysis = analyzeCoordinates(transformed)
      const score = calculateScore(analysis)

      results.push({
        epsg,
        name: getCRSName(epsg),
        score,
        evidence: generateEvidence(analysis)
      })
    } catch (e) {
      // Invalid transformation - skip candidate
    }
  }

  return results.sort((a, b) => b.score - a.score)
}

function calculateScore(analysis: CoordAnalysis): number {
  let score = 0

  // Valid WGS84 range after transform
  if (analysis.looksLikeDegrees) score += 50

  // Reasonable bbox (not spanning entire globe)
  const bboxArea = (analysis.bbox[2] - analysis.bbox[0]) *
                   (analysis.bbox[3] - analysis.bbox[1])
  if (bboxArea < 1000) score += 30  // Less than 1000 sq degrees

  // Centroid in land mass (bonus)
  if (isOverLand(analysis.centroid)) score += 20

  return Math.min(100, score)
}
```

## proj4 Usage

```typescript
import proj4 from 'proj4'

// Register CRS definitions
proj4.defs('EPSG:27700', '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 ...')

// Transform coordinates
const wgs84 = proj4('EPSG:27700', 'EPSG:4326', [530000, 180000])
// Returns: [-0.123, 51.456]

// Batch transform
const transformed = coords.map(c => proj4(sourceCRS, 'EPSG:4326', c))
```

## Testing GIS Logic

```typescript
describe('CRS Detection', () => {
  it('identifies British National Grid from coordinates', () => {
    const coords: [number, number][] = [
      [530000, 180000],  // Central London in OSGB
      [531000, 181000],
    ]

    const candidates = scoreCandidates(coords, [27700, 4326, 32630])

    expect(candidates[0].epsg).toBe(27700)
    expect(candidates[0].score).toBeGreaterThan(80)
  })
})
```

## Python Testing Utilities

For validating transformations against authoritative tools:

```python
# scripts/validate_transform.py
from pyproj import Transformer

def validate_transform(x, y, from_epsg, to_epsg):
    transformer = Transformer.from_crs(
        f"EPSG:{from_epsg}",
        f"EPSG:{to_epsg}",
        always_xy=True
    )
    return transformer.transform(x, y)

# Compare with proj4js results
```
