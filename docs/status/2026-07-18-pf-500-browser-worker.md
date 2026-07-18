# PF-500 Browser Worker Checkpoint

Status: bounded F1 browser-worker evidence passes; PF-500 remains unaccepted because F2/reprojection is not proven.

## Change

The `src/workers/` boundary now provides a real module Worker and typed client facade for local paired conversions:

- GeoJSON to/from Shapefile ZIP.
- CSV coordinates to/from GeoJSON.
- Transferable `ArrayBuffer` request and result transport, cooperative cancellation, bounded input/output/feature counts, and redacted structured errors.
- Shapefile ZIP output includes `.shp`, `.shx`, `.dbf`, `.prj`, and `.cpg`; homogeneous points, lines, polygons, and multipolygons are supported.
- The existing `fileProcessor` now routes Shapefile ZIP, GeoJSON, and CSV parsing through the Worker. GeoTIFF, GeoPackage, and XLSX retain their established processors.

## Evidence

### Bounded F1 acceptance run, 2026-07-18 UTC

- The enforced local guard envelope is 1 MiB input, 2 MiB output, 3,000
  features, 3,000 coordinates, and 128 distinct properties. Feature and
  coordinate ceilings are exercised exactly; byte ceilings sit above the
  largest observed valid cases and are not described as near-ceiling
  measurements. Counts are checked before serialization, and declared byte
  metadata must equal the transferred buffer.
- The real module Worker completed all four paired F1 directions in Chromium,
  Firefox, and WebKit, three repetitions each. The report contains 81 results,
  27 browser/case summaries, no page or console errors, and no unexpected
  operation failures.
- The corpus path binds field/schema, UTF-8 and null handling, explicit CRS,
  geometry type, count, and required Shapefile ZIP sidecars. Exact-envelope
  controls exercise all four directions at 3,000 features/coordinates.
- Hard Worker termination is measured as the cancellation boundary. Browser
  memory and RSS remain `null` where unavailable and are not counted as a pass.
- Projected GeoJSON-to-CSV and projected Shapefile-to-GeoJSON now fail closed.
  CSV output always labels `lon,lat`, while the established Shapefile display
  parser normalizes decoded geometry to WGS84; allowing either projected path
  would silently mislabel coordinates or metadata. GeoJSON-to-Shapefile may
  retain an explicit projected CRS, but that is F1 serialization evidence only.
- Focused conversion and GeoTIFF parser verification passed 37/37 after these
  guards. Type-check, lint, production build, and `git diff --check` passed.
- Evidence artifact:
  `spikes/pf500-browser-worker/results/pf500-three-engine-v1.json`.

- `npx vitest run src/services/parsers/geopackageParser.test.ts src/workers/conversion.worker.test.ts src/services/fileProcessor.test.ts --reporter=verbose`: 35/35 passed, including the GeoPackage parser, Worker-side parse retention of CRS evidence, Shapefile round trips, CSV coordinate round trip, cancellation, redacted failures, transferable client transport, and existing file-type/size contracts.
- `npm run type-check`: passed.
- `npm run lint -- --quiet`: passed.
- `npm run build`: passed and emitted a dedicated `conversion.worker-*.js` bundle. The existing main-bundle size warning remains pre-existing operational information, not a PF-500 failure.
- Browser proof at `http://127.0.0.1:4173`: a real `wgs84-london.geojson` file-input upload loaded the dedicated module Worker and rendered `FOUND EPSG:4326` with five features. The in-app `berlin-utm-coordinates.csv` sample also completed through the upload parser path and rendered its ranked CRS candidates. Chromium, Firefox, and WebKit each completed both checks with no page error; their GeoJSON elapsed observations were 835.3 ms, 1260.2 ms, and 1228.2 ms, and CSV observations were 1158.7 ms, 1542.5 ms, and 2326.0 ms respectively. These are smoke observations, not adopted thresholds.
- Cancellation is deterministic hard termination, not a queued cooperative message: synchronous parser/conversion work cannot observe a queued message until it returns. `LocalConversionClient.cancel()` therefore terminates the Worker, rejects every task sharing that client with `PF500_CANCELLED`, and removes Worker and abort listeners. Focused tests cover the multi-task cleanup path, and a real Chromium module Worker rejected a cancelled `csv-to-geojson` task with exactly `PF500_CANCELLED`.
- The focused Worker suite also covers input transfer, structured/redacted errors, and output transfer for conversion results. It does not claim browser RSS or heap measurement, which remains unavailable in the accepted PG-01 evidence.
- Canonical corpus guard: the homogeneous `vector-utm33n` source keeps `EPSG:32633` metadata and its source property through the local Shapefile ZIP. The established Shapefile display parser normalizes decoded geometry to WGS84, so this is explicitly not F2 reprojection acceptance. The canonical mixed-geometry F1 input is denied with `PF500_UNSUPPORTED_GEOMETRY`; no silent split or degraded Shapefile is emitted.
- The browser run exposed an independent import-time failure in the unchanged GeoPackage path: Vite's `sql.js` browser condition has no static default export. `geopackageParser.ts` now uses its namespace export's default loader, preserving the browser entry and restoring application startup. This is verified by the rendering/upload proof and the focused GeoPackage parser test below.

## Environment status

| Scope | Status | Boundary |
| --- | --- | --- |
| Implemented | Local Worker protocol, conversion implementation, eligible upload parser delegation, and deterministic hard cancellation exist. | No server or Cloudflare resource was changed. |
| Local | The dedicated production Worker bundle, focused tests, and the three-engine 81-result bounded F1 run pass. | No F2 reprojection direction is accepted; measured memory/RSS may be unavailable and is not inferred. |
| Staging | Unchanged. | PF-304 remains separately blocked on its fixed cold-start contract. |
| Live / production | Unchanged and unaccepted. | The local upload path is wired, but F2 fidelity and the final capability/routing decision are still required before exposure. |

## Continuation

Checkpoint base: `HEAD = origin/main = e67f274c2077f9d4bdb34bb3d404fd553651f354` before this checkpoint. Protected untracked paths remain `.opencode/` and `docs/planning/`; `.playwright-cli/` is local browser-test residue and remains untracked.

The bounded F1 directions have evidence, but PF-500's master-plan acceptance
also requires F2/reprojection fidelity and a final evidence-approved local
routing envelope. Keep every capability-matrix cell hidden until that work is
closed; do not relabel this run as full PF-500 acceptance. PF-305 remains
blocked on PF-304, which remains an external platform/authority block under the
fixed 2,000 ms cold-start bound.
