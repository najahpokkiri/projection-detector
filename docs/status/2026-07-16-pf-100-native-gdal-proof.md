# PF-100 native GDAL vector proof

Generated locally at 2026-07-16T00:32:35.668Z. This local Docker proof created **no Cloudflare resource** and does not expose a product capability.

## Result

27/27 assertions passed. The local native-vector proof passed.

## Image and drivers

- GDAL release: 3.13.1 (the official current release at verification; not mutable latest/dev).
- Digest pin: `ghcr.io/osgeo/gdal@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59`; base image 383327347 bytes; built image 383339633 bytes.
- Verified drivers: ESRI Shapefile, GeoJSON, CSV, GPKG.

## Fidelity

- **F1:** `epsg32633-utm.geojson` → deterministic safe Shapefile ZIP → GeoJSON. Feature count, geometry type, properties, IDs, and coordinates were checked. The accepted mixed-geometry GeoJSON was separately rejected before a final Shapefile artifact, because one Shapefile layer cannot represent mixed Point/LineString/Polygon data without a lossy split.
- **F2:** `epsg32633-utm.geojson` → EPSG:4326 → EPSG:32633. Maximum coordinate round-trip delta: 0.0021101843449287117 m (limit 0.02 m).
- The Shapefile ZIP is a test derivative because PF-005 deliberately has no separately licensed source Shapefile. It proves GA pair mechanics, not external-source provenance.

## Security proof

Runtime used UID/GID 65532, `--read-only`, a 16 MiB noexec tmpfs, `--network none`, no capabilities, `no-new-privileges`, 128 PIDs, 384 MiB memory, one CPU, a read-only input bind mount, and isolated writable output. The entrypoint has only fixed actions; appended argv was denied. ZIP central directories were checked before GDAL without extraction. The PF-005 traversal, absolute-path, symlink, encrypted, nested, expansion-ratio, and truncated archives were rejected with no output artifacts.

## Measurements

| Metric | Cold | Warm |
|---|---:|---:|
| 200 UTM→WGS84 conversions | 10729.3 ms | 10306.1 ms |
| per conversion | 53.646 ms | 51.530 ms |
| peak RSS sampled | 14543749.12 B | 9003073.536 B |
| sampled block I/O | 0B / 4.1kB | 0B / 4.1kB |
| input / output bytes | 325 / 201 | 325 / 201 |

Cold means the first locally cached-image start; warm is the immediately following identical run. They are not Cloudflare cold-start measurements. Cancellation and direct SIGTERM left no final artifact.

## Cost estimate

Published Workers Paid Container rates with lite allocation (1/16 vCPU, 256 MiB, 2 GB) yield an allocation-rate upper-bound of USD 1.038e-7/measured job, or USD 0.01 per 100,000 jobs before included allowances. It excludes included allowances, Worker/DO/R2/egress/log charges, idle/sleep behavior, and taxes; production entitlement, region, and latency remain unproven.

## Assertions

| Assertion | Result | Evidence |
|---|---|---|
| non-root | pass | 65532/65532 |
| read-only/no-network/cap-drop | pass | 65532:65532|true|none|["ALL"]|["no-new-privileges:true"] |
| network denial | pass | fixed external HTTPS probe denied |
| argv allowlist | pass | PF100_ARGV_DENIED |
| required driver inventory | pass | ESRI Shapefile, GeoJSON, CSV, GPKG |
| archive tiny-safe-archive.zip | pass | dataset/README.txt |
| archive traversal.zip | pass | PF100_ARCHIVE_PATH |
| archive absolute-path.zip | pass | PF100_ARCHIVE_PATH |
| archive symlink-metadata.zip | pass | PF100_ARCHIVE_SPECIAL_FILE |
| archive encrypted-flag.zip | pass | PF100_ARCHIVE_ENCRYPTED |
| archive nested.zip | pass | PF100_ARCHIVE_NESTED |
| archive declared-expansion-ratio.zip | pass | PF100_ARCHIVE_EXPANSION |
| archive truncated.zip | pass | PF100_ARCHIVE_TRUNCATED |
| mixed geometry Shapefile fail-closed | pass | Shapefile single-layer geometry constraint; no final artifact |
| derived Shapefile ZIP admission | pass | ga-seed.cpg,ga-seed.dbf,ga-seed.prj,ga-seed.shp,ga-seed.shx |
| F1 feature count | pass | 1/1 |
| F1 IDs/properties | pass | stable IDs/nulls/Unicode |
| F1 geometry types | pass | Point |
| coordinate arity | pass | 2/2 |
| F1 coordinates | pass | exact round-trip |
| coordinate arity | pass | 2/2 |
| F2 UTM round-trip | pass | 0.0021101843449287117 m |
| SIGTERM target started | pass | docker CID was written |
| cancel/SIGTERM no output | pass | exit=143; container.cid |
| cold measurement | pass | 0 |
| warm measurement | pass | 0 |
| RSS measurement | pass | 9003073.536 B |

## Remaining blockers

- No Cloudflare Container entitlement, regional placement, upload, or production runtime behavior was tested; PF-100 intentionally created no live resource.
- PF-005 archives are structural and the GA Shapefile source is derived; PG-08 still needs licensed external samples plus receipt/lifecycle evidence.
- The 384 MiB Docker cap is a proof envelope, not an accepted Cloudflare instance choice or routing threshold.
