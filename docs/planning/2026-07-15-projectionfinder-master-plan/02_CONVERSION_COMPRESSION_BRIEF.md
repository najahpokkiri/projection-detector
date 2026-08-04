# Conversion and compression architecture brief

## Desired journey

```text
Import -> inspect -> detect CRS -> diagnose -> confirm/correct -> repair -> reproject -> convert -> compress -> preview -> download
```

The UI must distinguish:

- assigning CRS metadata without changing coordinates
- reprojecting coordinates
- repairing invalid geometry or dataset structure
- converting formats
- compressing or packaging output
- lossy simplification or raster compression

Never silently modify a dataset. Produce a conversion receipt containing the source summary, selected CRS, operations, GDAL version/driver where applicable, warnings, lossy decisions, output metadata, timing, and reproducibility information.

## Initial product slice

The default first candidate is:

> Shapefile ZIP -> inspect components -> detect CRS -> confirm or correct CRS -> optionally repair -> reproject to EPSG:4326 -> preview -> download GeoJSON and conversion receipt.

Sol may select a different first slice only when repository, analytics, or demand evidence is stronger.

Initial combinations to evaluate:

- Shapefile ZIP to GeoJSON
- Shapefile ZIP to CSV with explicit WKT or coordinate representation
- GeoJSON to CSV
- CSV with coordinate-column mapping to GeoJSON
- supported vectors to reprojected WGS84 GeoJSON
- corrected dataset download after CRS detection
- GeoJSON or Shapefile to GeoPackage
- GeoJSON to Shapefile ZIP

Later candidates include KML/KMZ, GPX, GML, MapInfo, FlatGeobuf, TopoJSON, File Geodatabase, OSM formats, GeoPackage, and raster workflows. Do not promise a format until driver support, fidelity, tests, and operational limits are proven.

## Architecture options that must be evaluated

### A. Existing browser-side JavaScript

Best candidate for small, common, immediate operations. Assess reuse, Web Workers, memory, cancellation, fidelity, mobile behavior, and bundle size.

### B. Browser-side GDAL WebAssembly

Assess download size, lazy loading, virtual filesystem, memory, threads, projection grids, browser compatibility, build maintenance, and driver-specific builds.

### C. Restricted GDAL WebAssembly in a Worker

Workers execute JavaScript/Wasm, not native Linux binaries. Assess bundle size, partial WASI, single-threading, CPU/memory, temporary filesystem needs, startup, and whether a deliberately small build is viable. Do not select it merely because Wasm is available.

### D. Native GDAL/ogr2ogr in a Cloudflare Container

Treat this as the leading comprehensive engine. Plan a pinned, non-root container with `ogr2ogr`, `ogrinfo`, `gdalinfo`, PROJ data, an explicit driver allowlist, health endpoints, structured logs, resource limits, and a small internal service. Evaluate official GDAL images as a base and pin version and digest.

### E. Synchronous Worker-to-Container

Assess interactive small/medium jobs, streaming, timeout, idempotency, retries, cancellation, container startup, and maximum input/output sizes.

### F. Asynchronous R2 + Queue/Workflow + Container

Treat this as the likely large-file, raster, multi-layer, or expensive path:

1. Worker creates a D1 job.
2. Browser uploads directly to private R2 using short-lived authorization.
3. Worker verifies upload and dispatches a Queue message or Workflow.
4. Container processes the isolated job.
5. Output and receipt go to private R2.
6. D1 records durable status, warnings, timings, and metadata.
7. UI receives progress by a justified polling, SSE, or WebSocket mechanism.
8. Worker issues an expiring download.
9. Lifecycle cleanup removes inputs, outputs, and temporary objects.

Compare Queues and Workflows for retries, durable steps, cancellation, dead letters, idempotency, and visibility.

### G. Specialized Container pools

Compare one full image with vector-only, raster, large-memory, and uncommon-driver images. Assess warm strategy, concurrency, regional placement, startup, upgrades, and isolation.

### H. Existing 8 GB/32 GB servers through Cloudflare

Evaluate Cloudflare Tunnel/Access, private service bindings, Queues, and R2 as a fallback for workloads that exceed Container capabilities. Compare reliability, scaling, maintenance, security, and operational burden. Do not assume these servers are configured until live access is proven.

### I. External conversion API

Use only as a benchmark or capability fallback. Prefer the available Cloudflare/GDAL platform unless an external service supplies a material missing capability.

## Expected tiered design

Unless evidence disproves it, evaluate:

- Tier 1: immediate browser processing for small and already-supported common formats
- Tier 2: interactive native GDAL Container processing for broader medium-size work
- Tier 3: asynchronous R2/Queue or Workflow/Container processing for large, raster, multi-layer, or expensive work

Determine thresholds through benchmarks, not guesses.

## Compression requirements

Compression is a first-class conversion option, not an afterthought.

### Packaging and transport

- Shapefile and multi-file output packaged as ZIP
- optional gzip/Brotli transport where compatible
- streamed upload/download where practical
- resumable or multipart R2 strategy for large files where justified
- explicit compressed and uncompressed size reporting

### Vector compression and size reduction

Evaluate:

- zipped Shapefile
- GeoJSON gzip for storage/download while preserving a normal GeoJSON option
- FlatGeobuf
- GeoPackage
- TopoJSON quantization/delta encoding
- coordinate precision reduction
- attribute selection/removal
- geometry simplification

Clearly distinguish reversible compression from lossy size reduction. Simplification, quantization, dropped fields, reduced precision, geometry coercion, and lossy format conversion require explicit disclosure and preview.

### GeoTIFF and raster compression

Plan raster support separately from the first vector MVP. Evaluate:

- standard GeoTIFF and Cloud-Optimized GeoTIFF
- tiling and internal overviews
- lossless DEFLATE, LZW, and ZSTD where driver support permits
- lossy JPEG or WebP where appropriate
- predictor, block size, quality, BigTIFF, nodata, alpha, datatype, and overview options
- preservation of CRS, geotransform, metadata, bands, color tables, and nodata
- input/output size, memory, CPU, visual quality, and compatibility

Offer understandable presets such as:

- Lossless / preserve everything
- Balanced
- Smallest file
- Custom advanced settings

Every preset must expand to an allowlisted, recorded set of GDAL creation options. The receipt must disclose the exact options and whether the result is lossy.

### Compression metrics

Record format, algorithm/preset, source and output size buckets, ratio, duration, success/failure, warnings, lossiness, download completion, and repeated attempts. Never log raw file contents.

## GDAL operations to assess

- inspection with `ogrinfo`/`gdalinfo`
- format translation with `ogr2ogr`/`gdal_translate`
- CRS assignment versus reprojection
- geometry validation and repair
- geometry-type normalization
- field selection, mapping, and encoding
- layer selection and naming
- spatial/attribute filtering
- precision and creation options
- vector simplification
- raster warping and COG generation
- output packaging and checksums

Use fixed executables and argument arrays. Never interpolate user text into a shell command.

## Security requirements

- format, driver, CRS, operation, and option allowlists
- generated internal filenames
- path-traversal, symlink, archive-bomb, recursion, and expansion checks
- isolated directory per job
- non-root execution and read-only layers where possible
- CPU, memory, disk, time, file-count, input, extracted, and output limits
- cancellation, cleanup, expiry, and idempotency
- disabled unnecessary network access
- sanitized public errors with protected internal diagnostics
- rate limits, quotas, WAF/API Shield, and denial-of-wallet controls
- dependency and image pinning, scanning, and update cadence

## Fidelity contract

For every supported pair define geometry types, field mapping, dates, nulls, encoding, names, CRS/axis order, precision, layers, multiple-layer behavior, native metadata, lossiness, warnings, compatibility, and round-trip expectations. Material loss must be shown before conversion.

## Required proof of concept

The master plan must define a bounded proof of concept covering Worker-to-Container invocation, private R2 I/O, D1 status, inspection, representative conversions, reprojection, CRS assignment, repair, compression, structured errors, receipts, timeout/cancellation, and cleanup.

Fixtures must include geometry varieties, multiple layers, missing/incorrect CRS, invalid geometry, non-UTF-8 attributes, long fields, empty layers, large tables, malformed archives, and small/medium/large/excessive files.

Measure upload, queue delay, startup, inspection/conversion CPU, wall time, peak memory, disk, output size, compression ratio, download, fidelity, retry behavior, success rate, browser comparison, and account usage/cost.

The plan must make an explicit evidence-backed architecture decision and provide rollback/fallback paths.
