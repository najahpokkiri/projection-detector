/**
 * Sample datasets for "Try an example" buttons.
 *
 * Generates synthetic File objects in-browser — no external downloads,
 * no user data needed. Each example showcases a different CRS detection
 * scenario:
 *   1. CSV with UTM coordinates but no CRS metadata → GUESSED
 *   2. GeoJSON with projected coordinates (not WGS84) → GUESSED
 *   3. GeoJSON with WGS84 and a valid CRS member → FOUND
 */

export interface SampleDataset {
  label: string
  description: string
  icon: string
  file: File
}

function csvToFile(content: string, name: string): File {
  return new File([content], name, { type: 'text/csv' })
}

function jsonToFile(content: string, name: string): File {
  return new File([content], name, { type: 'application/json' })
}

/**
 * CSV with UTM Zone 33N coordinates (Berlin area) but no CRS metadata.
 * Easting ~385000, Northing ~5820000 — clearly UTM, not lat/lon.
 */
function sampleCsvUtm(): File {
  const rows = [
    'easting,northing,name',
    '385000,5820000,Berlin Hauptbahnhof',
    '386000,5821000,Brandenburg Gate',
    '384000,5819000,Alexanderplatz',
    '387000,5822000,Tempelhof',
    '383000,5818000,Olympiastadion',
  ]
  return csvToFile(rows.join('\n'), 'berlin-utm-coordinates.csv')
}

/**
 * GeoJSON with projected coordinates (UTM Zone 33N) but no CRS member.
 * Coordinates are clearly not lat/lon (values > 180).
 */
function sampleGeoJsonProjected(): File {
  const geojson = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [385000, 5820000] },
        properties: { name: 'Berlin Hauptbahnhof' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [386000, 5821000] },
        properties: { name: 'Brandenburg Gate' },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: [
            [385000, 5820000],
            [386000, 5821000],
            [384000, 5819000],
          ],
        },
        properties: { name: 'Route' },
      },
    ],
  }
  return jsonToFile(JSON.stringify(geojson, null, 2), 'projected-points.geojson')
}

/**
 * GeoJSON with valid WGS84 coordinates and a proper CRS member.
 * This should be detected as FOUND with EPSG:4326.
 */
function sampleGeoJsonWgs84(): File {
  const geojson = {
    type: 'FeatureCollection',
    crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::4326' } },
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [13.3706, 52.5251] },
        properties: { name: 'Berlin Hauptbahnhof' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [13.3777, 52.5163] },
        properties: { name: 'Brandenburg Gate' },
      },
    ],
  }
  return jsonToFile(JSON.stringify(geojson, null, 2), 'wgs84-points.geojson')
}

export function getSampleDatasets(): SampleDataset[] {
  return [
    {
      label: 'CSV with unknown X/Y',
      description: 'UTM coordinates, no CRS metadata',
      icon: 'csv',
      file: sampleCsvUtm(),
    },
    {
      label: 'GeoJSON with projected coords',
      description: 'UTM Zone 33N, no CRS member',
      icon: 'geojson',
      file: sampleGeoJsonProjected(),
    },
    {
      label: 'GeoJSON with WGS84',
      description: 'Valid CRS metadata — should find EPSG:4326',
      icon: 'geojson',
      file: sampleGeoJsonWgs84(),
    },
  ]
}
