# PF-004 capability, fidelity, and security freeze

Authority: `contracts/projectionfinder/capability-matrix.v1.json`, contract checksum `3d72bcd4496ff449b080de8c512f7cf21c58e2a7df93f67ba0af3c41cd1a17c4`, and ADR-007.

## Release classes

| Class | Formats and directions | Runtime | Required tier | Exposure rule |
|---|---|---|---|---|
| Current inspection | Shapefile ZIP, GeoJSON, GeoTIFF, GeoPackage metadata, CSV/XLSX/coordinates where implemented | local | F1 inspection invariants | Preserve only with current regression evidence; ambiguity always requires confirmation. |
| GA vector core | Shapefile ZIP -> GeoJSON; GeoJSON -> Shapefile ZIP; explicit CSV coordinates <-> GeoJSON | local first, server when measured threshold requires | F1 encoding/container and F2 reprojection | Each direction hidden until its corpus cell, receipt, threshold, and PG-08 pass. |
| GA vector extended | GeoPackage feature read/write, FlatGeobuf, GeoJSONSeq, KML | server/native | F1 or F2 when reprojecting | Each format/direction independently flagged; a failed cell remains hidden and measured. |
| GA raster lossless | GeoTIFF inspection, tiled GeoTIFF/COG lossless optimization, separately disclosed reprojection | local inspection, server/native output | F1 lossless; F2 reprojection | PG-02, PG-05, PF-600-603, COG validation, and raster PG-08/09 required. |
| Optional lossy vector | precision rounding or simplification | evidence-selected | F3 | Off by default; explicit preset, preview, topology/validity/count/area/length/displacement metrics and consent, or PF-503 deferral. |
| Optional lossy raster | bounded codec/quantization for proven continuous photographic imagery | server/native | F3 | Categorical, mask, elevation, scientific, or unknown semantics prohibited; explicit comparison and consent, or PF-702 deferral. |

`planned`, `gated`, and `unsupported` capability cells are not working product claims. UI/SEO may say only what an `accepted` cell and linked evidence support.

## Fidelity invariants

- F0: byte-for-byte SHA-256 identity.
- F1 vector: layer/feature counts, schema, field type/width/encoding/null behavior, IDs where supported, geometry type/dimension, validity/topology, CRS, extents, and values round-trip within declared driver semantics.
- F1 raster: dimensions, bands/types, CRS/geotransform, nodata/masks/palette, sampled/full pixels as applicable, statistics, tiling/overviews, and COG range behavior.
- F2: intended coordinate/grid change only, with reference/round-trip error, topology/validity, axis/grid/resampler, antimeridian/polar, nodata, alignment, and resolution evidence.
- F3: deterministic eligibility, preset, explicit consent, measured size reduction and quality/visual metrics, prohibited-class denial, and all losses in the receipt.
- No failed validation, unexplained count/type/dimension/schema/pixel change, unknown CRS, non-finite coordinate, unavailable grid, invalid pipeline, or checksum mismatch may publish a successful artifact.

## Threat and abuse matrix

| Threat | Mandatory control | Acceptance evidence |
|---|---|---|
| Cross-job/object access or bearer replay | hashed job capability; ownership on every action; method/object/purpose/expiry bound authorization | owner succeeds; other job, object key, method, expired and replay attempts fail without enumeration |
| Public storage or Container ingress | new private R2 bucket; internal service binding; no custom domain/workers.dev for conversion; no direct Container URL | negative public probes and service-binding auth tests |
| Archive bomb/traversal/symlink/device/encryption/polyglot | inspect before execute; compressed/uncompressed/member/nesting/path/ratio caps; reject unsafe entries | licensed adversarial corpus denial with zero published bytes |
| Driver/CRS/creation-option and command injection | fixed executable/driver/option allowlists; argv arrays only; no shell interpolation | malicious values denied; receipt records allowlisted representation, never shell text |
| Resource/cost exhaustion | byte, feature/band/dimension, concurrency, runtime, attempts, daily jobs/bytes, retention, AI, and monthly caps; global kill switch | load/chaos tests, 50%/80% alerts, stop before USD 500 forecast/actual |
| Ambient secret or network exfiltration | non-root, read-only image, isolated scratch, bounded resources, no ambient secret, outbound network disabled except separately approved controlled grids | image/driver inventory, network denial, secret scan, SIGTERM/cancel cleanup |
| False-success transform | explicit confirmed source/target; fail-closed transform and post-validation; densified/reference extents | unknown/grid/non-finite/axis/envelope regressions produce stable error and no successful output |
| Analytics/AI/log privacy leak | schema allowlist; sanitized stable errors/logs; raw bytes/geometry/filename/email/IP/signed URL/capability/tool stderr prohibited | negative schema/redaction tests across browser/API/Workflow/Container/AI |
| Orphaned data or over-retention | application cleanup plus R2 lifecycle; D1 lease/reconciliation; fixed 2h/24h/72h windows | delete, expiry, retry, failed-finalization, backup/restore and orphan drills |
| Silent cloud upload or lossy action | local default; server-only operation is per-job opt-in; no silent fallback; explicit F3 eligibility/preview/consent | local network assertion, cloud consent contract negative, UI/E2E confirmation and receipt |

## PG-00 disposition

The operation, capability, release-class, fidelity, retention, cost, AI, security, and exposure boundaries are frozen. PF-005 must attach a provenance-licensed corpus and measured limits before any planned cell can become accepted. PG-00 remains closed until PF-001 live synthetic correlation and PF-002 fail-closed evidence pass; this document alone does not authorize feature exposure or Cloudflare resource provisioning.
