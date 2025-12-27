1## Overview
Projection Detector is a browser-only tool that (1) **extracts** CRS/projection metadata when it exists and (2) ranks likely CRS candidates when metadata is missing, because missing CRS often cannot be reliably “auto-detected” from coordinates alone and may require user assignment.[1][2]
It supports common GIS formats by using in-browser parsers and a local coordinate transformation engine, avoiding file uploads by default.[3][4][5]

## Users & use cases
**Primary users**
- GIS analysts receiving “mystery” client datasets (often Shapefiles missing `.prj`).
- Remote sensing / mapping users who need to quickly inspect GeoTIFF CRS and extent.
- Data scientists handling GeoJSON/CSV with axis-order mistakes or projected coordinates mislabeled as lon/lat.

**Top use cases (MVP)**
- “Tell me what CRS this file is in” (deterministic when metadata exists).
- “This file has no CRS—give me the most likely options and show previews.”
- “Export a `.prj` / WKT I can paste into QGIS/ArcGIS.”

## Functional requirements (MVP)
**R1 — Local file ingest (no upload)**
- Drag & drop / file picker.
- Inputs: `.zip` Shapefile, `.tif/.tiff` GeoTIFF, `.geojson/.json` GeoJSON, `.gpkg` GeoPackage, `.csv` tables.

**R2 — Deterministic CRS extraction (when present)**
- Shapefile: if `.prj` exists, read WKT and mark status = `FOUND`.
- GeoTIFF: extract CRS/georeferencing metadata and report it.
- GeoPackage: read CRS from `gpkg_spatial_ref_sys` and layer metadata.

**Acceptance criteria**
- For a Shapefile ZIP containing a `.prj`, the tool displays the WKT and offers “Download .prj.”  
- For a GeoTIFF, the tool displays CRS (when present) plus extent/bbox and pixel size (when available in metadata).  
- For a GeoPackage, the tool lists layers and shows the SRS entry used by each geometry table.

**R3 — GeoJSON “validation-first” behavior**
- Treat RFC 7946 GeoJSON as WGS84/CRS84 lon/lat degrees by default, and validate coordinate ranges and axis order.[6]
- If values strongly suggest projected units (e.g., meter-like magnitudes), switch to candidate ranking mode instead of claiming “detected EPSG.”

**R4 — Candidate ranking (when CRS missing/uncertain)**
- Output: top 5 candidates with `score (0–100)` and evidence.
- Provide “Preview on map” (local render) after transforming sample points to WGS84 for sanity-checking.

**Acceptance criteria**
- Candidate results must always show evidence strings (e.g., “looks like meters,” “axis swap improves plausibility,” “bbox plausible after transform”).  
- The UI must never show a single unqualified CRS answer unless CRS was found in metadata (status = `FOUND`).

**R5 — Exports**
- Always: copyable WKT text (and/or PROJ string if available).
- Shapefile workflow: downloadable `.prj` (WKT).
- “Case report” JSON (inputs, detected/guessed status, candidates, sample stats) for reproducibility.

## Technical architecture (browser-only)
**Parsing layer (client-side)**
- Shapefile: `shapefile.js` loads a `.zip` as an ArrayBuffer and parses contents in the browser.[3]
- GeoTIFF: `geotiff.js` is a pure JavaScript GeoTIFF parser usable in browser apps.[4]
- GeoPackage: `@ngageoint/geopackage` provides a JavaScript GeoPackage library (browser-compatible via `sql.js`/WASM setups).[7]
- GeoJSON: native JSON parse + RFC 7946 validation rules.[6]

**CRS / transform layer**
- Use `proj4js` for coordinate transformations (candidate CRS → WGS84 preview).[5]
- Bundle CRS definitions locally: start with a curated pack, and optionally include `proj4js-definitions` (large set of proj4 definitions loadable into proj4).[8]

**Performance**
- Run parsing + scoring in Web Workers to keep UI responsive.  
- For GeoTIFF decoding, support a worker pool approach (geotiff.js exposes a `Pool` class) to speed reading large rasters.[9]

## Scoring model (minimal, explainable)
**Step 1: Extract dataset features**
- Sample N points (e.g., 50–500) and compute bbox, value ranges, and simple unit heuristics (degree-like vs meter/feet-like magnitudes).
- Detect likely axis swap (X/Y or lon/lat) and test both interpretations when ambiguous.

**Step 2: Generate candidates (small shortlist)**
- If “degree-like”: prioritize EPSG:4326 / CRS84-style assumptions and common lat/lon patterns (especially for GeoJSON).[6]
- If “projected-like”: shortlist common projections (UTM zones, national grids) and any user-selected region hint.

**Step 3: Score candidates**
- For each candidate, transform sampled points to WGS84 using proj4js and score plausibility (valid lon/lat ranges, non-global-spanning bbox, stability).[5]
- Produce `score` plus human-readable evidence for transparency (critical when CRS is missing and certainty is impossible).[2][1]

## Roadmap (MVP → v1)
**Week 1–2 (MVP core)**
- Shapefile ZIP + GeoJSON + GeoTIFF ingestion.
- CRS found vs guess modes.
- Candidate ranking + WKT/.prj export.

**Week 3–4 (MVP+)**
- GeoPackage read-only support.
- Batch mode (multiple files, export a combined case report ZIP).
- Offline-first build (PWA cache, no required network calls).

**Post-MVP**
- Optional “Context Assist” (LLM) toggle that only accepts redacted hints (filename tokens, declared region, non-sensitive stats), never raw geometry.

If a single decision is needed to start building: should the MVP ship with a **small curated CRS list** (fast, reliable) or bundle a large definitions pack from day one (broader coverage but heavier payload and more false positives)?

[1](https://docs.qgis.org/latest/en/docs/user_manual/working_with_projections/working_with_projections.html)
[2](https://manifold.net/doc/mfd9/example__detecting_and_correcting_a_wrong_projection.htm)
[3](https://github.com/matthewdowns/shapefile.js/)
[4](https://github.com/geotiffjs/geotiff.js/)
[5](https://github.com/proj4js/proj4js)
[6](https://datatracker.ietf.org/doc/html/rfc7946)
[7](https://github.com/ngageoint/geopackage-js)
[8](https://www.npmjs.com/package/proj4js-definitions)
[9](https://geotiffjs.github.io/geotiff.js/module-pool-Pool.html)