# PF-500 Browser Worker Checkpoint

Status: implemented and wired into eligible local upload parsing; not yet fully accepted.

## Change

The `src/workers/` boundary now provides a real module Worker and typed client facade for local paired conversions:

- GeoJSON to/from Shapefile ZIP.
- CSV coordinates to/from GeoJSON.
- Transferable `ArrayBuffer` request and result transport, cooperative cancellation, bounded input/output/feature counts, and redacted structured errors.
- Shapefile ZIP output includes `.shp`, `.shx`, `.dbf`, `.prj`, and `.cpg`; homogeneous points, lines, polygons, and multipolygons are supported.
- The existing `fileProcessor` now routes Shapefile ZIP, GeoJSON, and CSV parsing through the Worker. GeoTIFF, GeoPackage, and XLSX retain their established processors.

## Evidence

- `npx vitest run src/workers/conversion.worker.test.ts src/services/fileProcessor.test.ts --reporter=verbose`: 25/25 passed, including Worker-side parse retention of CRS evidence, Shapefile round trips, CSV coordinate round trip, cancellation, redacted failures, transferable client transport, and existing file-type/size contracts.
- `npm run type-check`: passed.
- `npm run lint -- --quiet`: passed.
- `npm run build`: passed and emitted a dedicated `conversion.worker-*.js` bundle. The existing main-bundle size warning remains pre-existing operational information, not a PF-500 failure.

## Environment status

| Scope | Status | Boundary |
| --- | --- | --- |
| Implemented | Local Worker protocol, conversion implementation, and eligible upload parser delegation exist. | No server or Cloudflare resource was changed. |
| Local | Focused worker/file-processing tests and application compilation pass. | The worker is now emitted as a dedicated production bundle. |
| Staging | Unchanged. | PF-304 remains separately blocked on its fixed cold-start contract. |
| Live / production | Unchanged and unaccepted. | The local upload path is wired, but browser responsiveness and supported-browser evidence are still required before capability exposure. |

## Continuation

Checkpoint base: `HEAD = origin/main = 592f7da84b8359e8bb9275904b730299b7e4d8b0` before this commit. Protected untracked paths remain `.opencode/` and `docs/planning/`.

Next PF-500 work is to prove browser responsiveness, cancellation, memory/error transfer, and F1/F2 evidence through the supported-browser matrix. Do not treat this checkpoint as PF-500 acceptance. PF-305 remains blocked on PF-304; PF-304 remains an external platform/authority block under the fixed 2,000 ms cold-start bound.
