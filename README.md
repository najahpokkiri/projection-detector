# Projection Finder

Find, check and fix the coordinate reference system (CRS) of GIS files, in your browser.

**Live:** [projectionfinder.com](https://projectionfinder.com) · Free · No sign-up · Files are read locally and are not uploaded for detection

## Why

A wrong or missing CRS is one of the most common ways GIS data breaks. The `.prj` file is often present but wrong, a GeoJSON claims WGS84 while holding projected metres, or a legacy file has no metadata at all. Desktop GIS usually assigns a default and moves on. Projection Finder tells you what the file actually says, what the coordinates suggest, and lets you check the answer on a map.

## What it does

- **Reads CRS metadata** from Shapefiles (`.prj`), GeoTIFF GeoKeys, GeoJSON, GeoPackage, CSV/XLSX coordinate columns, WKT and pasted coordinates.
- **Says how sure it is.** Every result is one of:
  - `FOUND`: the CRS came from the file's metadata.
  - `GUESSED`: inferred from the coordinate values, with ranked candidates and scores.
  - `UNKNOWN`: it cannot tell, and asks you to choose.
- **Lets you verify on a map.** Preview the data under each candidate CRS and see which one lands in the right place.
- **Fixes the file.** Download a correct `.prj`, or export a corrected file.
- **Optional server conversion** (GDAL in a Cloudflare container) for reprojection when you explicitly ask for it.

## Run it locally

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:5173
npm run validate   # format, lint, types and all test suites
npm run build      # production build in dist/
```

## Project layout

```
src/
  services/parsers/    Shapefile, GeoTIFF, GeoJSON, GeoPackage, CSV, XLSX
  services/detection/  coordinate analysis and candidate ranking
  crs/                 EPSG registry
  components/          React UI (upload, CRS result, map preview)
worker/
  api/                 Cloudflare Worker: events, feedback, AI explanation, conversion API
  conversion/          GDAL conversion service (container)
fixtures/              test corpus of real-world CRS cases
e2e/                   Playwright tests
```

Built with React, TypeScript, Vite, Leaflet, proj4js, shpjs and geotiff.js. Tested with Vitest and Playwright.

## Contributing

Bug reports with a sample file (or its `.prj` / first few coordinates) are the most useful thing you can send. See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: see [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE). Made by [Axis Spatial](https://axisspatial.com).
