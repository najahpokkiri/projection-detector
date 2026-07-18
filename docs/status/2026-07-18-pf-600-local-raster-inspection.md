# PF-600 Local Raster Inspection Checkpoint

Status: bounded parser and digest-pinned native-engine evidence passes locally; PF-600 remains unaccepted and unexposed pending applicable proof gates.

## Change

`geotiffParser` now exposes inspection-only facts when the GeoTIFF library or
TIFF tags provide them: dimensions, per-band sample type/nodata/color
interpretation, palette and mask indications, affine geotransform, extent,
tiling, explicit SubIFD overview count, and compression. Optional facts remain
null when unavailable. Existing CRS detection and malformed-file errors are
unchanged. No pixel data is read and no conversion, COG generation,
reprojection, upload, or routing behavior is added.

## Evidence

### Native raster acceptance run, 2026-07-18 UTC

- The parser now rejects inputs above 256 MiB, axes above 32,768, rasters above
  268,435,456 pixels, more than 16 bands, or more than 512 MiB of declared
  sample data before spatial metadata is requested. Repeated `BitsPerSample`
  values are multiplied by the band count; zero, non-integer, greater-than-64,
  and inconsistent declarations fail closed.
- The native harness derives binary continuous RGB/UInt16, categorical
  palette/nodata, alpha-mask, Float32 elevation, no-CRS, malformed, truncated,
  and dimension-bomb TIFFs. Malformed, truncated, and bomb cases traverse the
  same in-image admission command as successful inspection; they are not
  host-harness substitutes.
- The image pins GDAL 3.13.1 by OCI digest and exposes only fixed verbs and the
  fixed `/input/source.tif` path. Inspection explicitly selects `GTiff` with
  `gdalinfo -if GTiff`; the proof runs as UID/GID 65532 with a read-only root,
  no network, all capabilities dropped, and no-new-privileges.
- Deterministic normalized inspection, driver/version inventory, argv denial,
  network denial, cold/warm timing and RSS/disk observations, and SIGTERM with
  no final artifact all pass. The latest observed warm RSS was 18,612,224
  bytes; the timings are local-container observations, not managed Cloudflare
  SLO acceptance.
- Focused conversion and GeoTIFF parser verification passed 37/37. Type-check,
  lint, production build, and `git diff --check` passed.
- Evidence artifacts: `spikes/pf600-raster/local-proof.md` and
  `spikes/pf600-raster/local-proof.json`.

- `npx vitest run src/services/parsers/geotiffParser.test.ts --reporter=verbose`: 22/22 passed. Deterministic mocks cover known/no CRS, multiband continuous,
  palette/nodata/mask, float elevation, categorical raster, nullable facts, and
  malformed TIFF errors.
- `npm run type-check`, focused ESLint, Prettier check, and `git diff --check`:
  passed.

## Environment status

| Scope | Status | Boundary |
| --- | --- | --- |
| Implemented | Local metadata parser has richer nullable inspection facts and a digest-pinned, fixed-verb GTiff inspection image. | No contract, UI, capability-matrix exposure, conversion, COG, or reprojection path changed. |
| Local | Binary/adversarial TIFF, parser-cap, isolation, deterministic inspection, resource, and termination evidence passes. | These are local native observations and do not replace managed Cloudflare, licensed-corpus, fidelity-receipt, or cost proof. |
| Staging | Unchanged. | `INSPECTION_GEOTIFF_ENABLED` remains `0`; PF-304 remains blocked. |
| Live / production | Unchanged and unaccepted. | No Cloudflare action or public exposure occurred. |

## Continuation

Checkpoint base: `HEAD = origin/main = 05bd2e639ad3079dd8fa2069b4af9e0f8833d85c` before this commit. Protected untracked paths remain `.opencode/`, `.playwright-cli/`, and `docs/planning/`.

PF-600's bounded local parser/native-engine slice is now evidenced. Applicable
PG-02 managed-runtime, PG-08 fidelity/receipt, and PG-09 performance/cost proof
still must close before a raster capability cell or flag can be accepted or
exposed. PF-601 therefore remains closed. PF-305 remains closed until PF-304
clears its fixed 2,000 ms cold-start gate.
