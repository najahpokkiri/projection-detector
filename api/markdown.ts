export const config = { runtime: 'edge' }

const MARKDOWN_CONTENT = `# Projection Finder — Detect Any Coordinate Reference System

> Free, browser-based tool that detects, verifies, and fixes the coordinate reference system (CRS) of geospatial files — even when metadata is missing, incomplete, or wrong.

## Description

Projection Finder analyses coordinate ranges, file metadata, and geographic plausibility to rank the most likely CRS candidates for Shapefiles, GeoTIFFs, GeoJSON, CSV, and Excel files. It runs entirely in the browser — files never leave the user's device.

## Features

- Detects CRS from embedded metadata (GeoTIFF GeoKeys, .prj files, GeoJSON CRS properties)
- Suggests likely projections when metadata is missing or wrong
- Previews data on an interactive map to verify correctness
- Exports corrected .prj files and WKT/PROJ4 strings
- Reprojects vector data to WGS84 GeoJSON
- 100% browser-based — files never leave the device

## How It Works

1. **Drop your file** — upload a Shapefile (.zip), GeoTIFF, GeoJSON, CSV, or Excel file, or paste coordinates / WKT directly.
2. **Detect & verify** — the tool extracts CRS metadata and previews the data on a map, instantly showing whether the projection is correct or wrong.
3. **Fix & export** — download a corrected .prj file, copy WKT/PROJ4, or reproject to WGS84 GeoJSON.

Detection outcomes:

- **FOUND** — CRS extracted from embedded metadata (deterministic)
- **GUESSED** — CRS inferred from coordinate analysis (heuristic; verify on map)
- **UNKNOWN** — cannot determine; the user selects manually

## Supported Formats

- **Shapefile** (.shp, .shx, .dbf, .prj as .zip) — projection detected from .prj or coordinate extents
- **GeoTIFF** (.tif, .tiff) — CRS read from GeoKeys; coordinate extents used when GeoKeys are missing
- **GeoJSON** (.geojson, .json) — legacy CRS properties and projected coordinates identified
- **CSV** (.csv) — latitude/longitude or projected coordinate columns analysed
- **Excel** (.xlsx) — coordinate columns parsed and analysed

## Key Pages

- [Home](https://www.projectionfinder.com/)
- [Projection Guides](https://www.projectionfinder.com/blog/)
- [Find Shapefile Projection](https://www.projectionfinder.com/blog/how-to-find-shapefile-projection/)
- [Fix GeoJSON Projection](https://www.projectionfinder.com/blog/how-to-find-geojson-projection/)
- [Find GeoTIFF Projection](https://www.projectionfinder.com/blog/how-to-find-geotiff-projection/)
- [Find CSV Coordinate System](https://www.projectionfinder.com/blog/how-to-find-csv-coordinates-projection/)
- [Find Excel Coordinate System](https://www.projectionfinder.com/blog/how-to-find-excel-coordinates-projection/)
- [Convert WKT to EPSG Code](https://www.projectionfinder.com/blog/convert-wkt-to-epsg-code/)
- [What Is a .prj File?](https://www.projectionfinder.com/blog/what-is-a-prj-file/)
- [llms.txt](https://www.projectionfinder.com/llms.txt)

## Technical Details

- Built with React, TypeScript, Vite
- GIS libraries: shpjs, geotiff.js, proj4
- Map: Leaflet with OpenStreetMap tiles
- CRS database: EPSG Registry definitions

## Creator

Built by [Axis Spatial](https://www.axisspatial.com/work), applied research and engineering for spatial agent systems.
`

export default async function handler(req: Request): Promise<Response> {
  const accept = req.headers.get('accept') || ''
  if (accept.includes('text/markdown')) {
    return new Response(MARKDOWN_CONTENT, {
      status: 200,
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'cache-control': 'public, max-age=3600',
        vary: 'Accept',
      },
    })
  }

  const url = new URL('/index.html', req.url)
  return fetch(url)
}
