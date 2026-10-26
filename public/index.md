# Projection Finder — Detect Any Coordinate Reference System

> Free, browser-based tool that detects, verifies, and fixes the coordinate reference system (CRS) of geospatial files — even when metadata is missing, incomplete, or wrong.

## Description

Projection Finder analyses coordinate ranges, file metadata, and geographic plausibility to rank the most likely CRS candidates for Shapefiles, GeoTIFFs, GeoJSON, GeoPackage, CSV, and Excel files. Detection and current tools run locally by default. A native cloud operation, when available, is used only after an explicit user choice and never as a silent fallback.

## Features

- Detects CRS from embedded metadata (GeoTIFF GeoKeys, .prj files, GeoJSON CRS properties, GeoPackage SRS table)
- Suggests likely projections when metadata is missing or wrong
- Previews data on an interactive map to verify correctness
- Exports corrected .prj files and WKT/PROJ4 strings
- Reprojects vector data to WGS84 GeoJSON
- Matches WKT/PROJ/PROJJSON strings to EPSG codes
- Identifies CRS from coordinate sample values
- Region hint to narrow UTM zone detection
- AI-powered CRS explanation
- Downloadable transformation report
- Local-first processing; any native cloud operation requires explicit consent and stated retention

## How It Works

1. **Drop your file** — upload a Shapefile (.zip), GeoTIFF, GeoJSON, GeoPackage, CSV, or Excel file, or paste coordinates / WKT directly.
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
- **GeoPackage** (.gpkg) — SRS read from the gpkg_spatial_ref_sys table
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
- [API Documentation](https://www.projectionfinder.com/docs/api/)
- [llms.txt](https://www.projectionfinder.com/.well-known/llms.txt)

## Agent Discovery

- API catalog: https://www.projectionfinder.com/.well-known/api-catalog
- OpenAPI spec: https://www.projectionfinder.com/openapi.json
- Auth guide: https://www.projectionfinder.com/auth.md
- MCP server card: https://www.projectionfinder.com/.well-known/mcp/server-card.json
- Agent skills: https://www.projectionfinder.com/.well-known/agent-skills/index.json
- OAuth metadata: https://www.projectionfinder.com/.well-known/oauth-authorization-server

## Technical Details

- Built with React, TypeScript, Vite
- GIS libraries: shpjs, geotiff.js, proj4, sql.js
- Map: Leaflet with OpenStreetMap tiles
- CRS database: EPSG Registry definitions
- API: Cloudflare Workers (D1, R2, Workers AI)

## Creator

Built by [Axis Spatial](https://www.axisspatial.com/work), applied research and engineering for spatial agent systems.
