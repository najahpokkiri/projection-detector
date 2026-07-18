# PF-600 Local Raster Inspection Checkpoint

Status: local parser preparation implemented; PF-600 remains unaccepted and disabled.

## Change

`geotiffParser` now exposes inspection-only facts when the GeoTIFF library or
TIFF tags provide them: dimensions, per-band sample type/nodata/color
interpretation, palette and mask indications, affine geotransform, extent,
tiling, explicit SubIFD overview count, and compression. Optional facts remain
null when unavailable. Existing CRS detection and malformed-file errors are
unchanged. No pixel data is read and no conversion, COG generation,
reprojection, upload, or routing behavior is added.

## Evidence

- `npx vitest run src/services/parsers/geotiffParser.test.ts --reporter=verbose`: 22/22 passed. Deterministic mocks cover known/no CRS, multiband continuous,
  palette/nodata/mask, float elevation, categorical raster, nullable facts, and
  malformed TIFF errors.
- `npm run type-check`, focused ESLint, Prettier check, and `git diff --check`:
  passed.

## Environment status

| Scope | Status | Boundary |
| --- | --- | --- |
| Implemented | Local metadata parser has richer nullable inspection facts. | No contracts, UI, capability matrix, or Worker/container code changed. |
| Local | Focused parser tests and static checks pass. | Fixture descriptors guided mocks only; they are not TIFF-byte or GDAL proof. |
| Staging | Unchanged. | `INSPECTION_GEOTIFF_ENABLED` remains `0`; PF-304 remains blocked. |
| Live / production | Unchanged and unaccepted. | No Cloudflare action or public exposure occurred. |

## Continuation

Checkpoint base: `HEAD = origin/main = 05bd2e639ad3079dd8fa2069b4af9e0f8833d85c` before this commit. Protected untracked paths remain `.opencode/`, `.playwright-cli/`, and `docs/planning/`.

PF-600 still requires real/adversarial TIFF and digest-pinned native-engine
evidence, raster-bomb bounds, capability-matrix acceptance, and the applicable
PG-02/PG-08/PG-09 proof before any exposure. PF-305 remains closed until
PF-304 clears its fixed 2,000 ms cold-start gate.
