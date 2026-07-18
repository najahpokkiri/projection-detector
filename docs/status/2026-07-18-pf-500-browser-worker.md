# PF-500 Browser Worker Checkpoint

Status: implemented local-worker foundation; not yet accepted or exposed in the product UI.

## Change

The `src/workers/` boundary now provides a real module Worker and typed client facade for local paired conversions:

- GeoJSON to/from Shapefile ZIP.
- CSV coordinates to/from GeoJSON.
- Transferable `ArrayBuffer` request and result transport, cooperative cancellation, bounded input/output/feature counts, and redacted structured errors.
- Shapefile ZIP output includes `.shp`, `.shx`, `.dbf`, `.prj`, and `.cpg`; homogeneous points, lines, polygons, and multipolygons are supported.

## Evidence

- `npx vitest run src/workers/conversion.worker.test.ts --reporter=verbose`: 7/7 passed, including point, line, polygon, and multipolygon Shapefile round trips, properties, `.prj` CRS recognition, CSV coordinate round trip, cancellation, redacted failures, and transferable client transport.
- `npm run type-check`: passed.
- `npm run lint -- --quiet`: passed.
- `npm run build`: passed. The existing bundle-size warning remains pre-existing operational information, not a PF-500 failure.

## Environment status

| Scope | Status | Boundary |
| --- | --- | --- |
| Implemented | Local Worker protocol and conversion implementation exist in `src/workers/`. | No server or Cloudflare resource was changed. |
| Local | Focused worker tests and application compilation pass. | The worker is tested through its typed protocol and existing parser round trips. |
| Staging | Unchanged. | PF-304 remains separately blocked on its fixed cold-start contract. |
| Live / production | Unchanged and unaccepted. | No UI entry point currently instantiates this client, so the local capability is not advertised. |

## Continuation

Checkpoint base: `HEAD = origin/main = 592f7da84b8359e8bb9275904b730299b7e4d8b0` before this commit. Protected untracked paths remain `.opencode/` and `docs/planning/`.

Next PF-500 work is to integrate `LocalConversionClient` into the local conversion user flow without main-thread parsing, then prove browser responsiveness, cancellation, memory/error transfer, and F1/F2 evidence through the supported-browser matrix. Do not treat this checkpoint as PF-500 acceptance. PF-305 remains blocked on PF-304; PF-304 remains an external platform/authority block under the fixed 2,000 ms cold-start bound.
