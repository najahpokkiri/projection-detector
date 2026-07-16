# PF-105 hybrid architecture and threshold freeze

**Date:** 2026-07-16 UTC
**Result:** accepted for implementation; public server exposure remains zero.

ADR-007 now supersedes ADR-005/006 as whole-product architecture and links the
accepted PF-100 through PF-104 plus PG-01 evidence. It freezes:

- local automatic routing to `parseGeoJSON`/`parseCSV`, <= 1,048,576 input
  bytes, <= 3,000 features, <= 3,000 coordinates, with ambiguity/invalid/archive/
  raster/unsupported denial;
- local desktop matrix SLO p95 <= 150 ms, no frame over 50 ms, zero crash, and
  accepted-fixture fidelity, while memory remains explicitly unobserved;
- server public bytes, jobs, and rollout at `0` until PG-05/07/08/09;
- internal proof ceilings: digest-pinned GDAL 3.13.1, lite single-instance POC,
  <= 3,000 ms allowlisted POC action, one Container retry, and eight-control
  p95 <= 2,000 ms with no duplicate/lost artifact;
- no Queue/DLQ until a declared backpressure threshold is exceeded;
- private R2/D1/Workflow/internal Worker/Container topology, fixed retention,
  and no Pages, Workers for Platforms, shared server, external API, or unrelated
  account dependency;
- USD 500/month hard cap, USD 250/400 alerts, and new-server-work shutdown
  before USD 500 forecast or actual.

The capability matrix is now version `1.1.0`. Only measured GeoJSON and CSV
inspection cells are automatically accepted under the numeric browser limits.
Shapefile ZIP, GeoTIFF, and GeoPackage local inspection cells are `gated` until
their representative Web Worker lanes pass; conversion/export cells remain
planned/gated independently. Generated consumer checksum:

```text
e8477609f0f8bf3edd7a83389813244ee70e4df81ccd27784c2b6bf97657955e
```

No Cloudflare resource was created by PF-105. All task-owned PF-101/102/103 POC
resources had already been deleted and absence was read back before the freeze.

## Verification

```sh
npm run contract:check
npm run validate
```

The first command reported 8 schemas, 11 golden examples, 13 capability cells,
OpenAPI 1.0.0, and the checksum above. Full validation passed: formatting,
lint, root and Worker typechecks, contracts, 26 fixture checks, 1 corpus test,
434 frontend tests, and 6 Worker tests. Existing React `act(...)` warnings
remain non-failing PF-405 test-hygiene work; no new failure or skip was accepted.
