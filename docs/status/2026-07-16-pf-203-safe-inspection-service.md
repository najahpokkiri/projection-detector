# PF-203 safe vector and raster inspection service

Authority: `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md` PF-203; frozen `contracts/projectionfinder/inspection-result.v1.schema.json` and `capability-matrix.v1.json`.

## Delivered boundary

`worker/conversion/src/inspection/` adds a private Worker-to-Container protocol
for inspection only. It accepts only `{ jobId, capabilityHash }`; the Worker
creates its own canonical current timestamp for the PF-202 expiry-authority
read. It then uses the additive PF-202 repository authority read to load exactly one
current-attempt, owned, unexpired `input` artifact at the canonical
`{jobId}/input/upload` key. It then verifies object existence, byte size, and
content type before it streams anything. It never accepts caller-supplied
artifact IDs, object keys, MIME types, sizes, hashes, bodies, uploaded filename,
driver name, executable, option, shell string, URL, or public request route.

R2 does not expose an authoritative object SHA in this binding surface, so the
declared SHA remains PF-202 metadata and the Container verifies it against the
canonical R2 stream. The Container stages that stream in a server-generated, owner-only scratch
directory, verifies the declared SHA-256, and deletes that directory in all
paths. The only GDAL calls use fixed argv and explicit input-driver gates:

- `ogrinfo -ro -so -json -if GeoJSON …`
- `ogrinfo -ro -so -json -if "ESRI Shapefile" …`
- `gdalinfo -json -norat -nogcp -if GTiff …`

Its response is limited to `inspection-result.v1` data. It emits neither raw
bytes, filenames, command text, internal paths, URLs, capabilities, nor GDAL
stderr in errors or logs.

## Security and resource controls

- All capability flags are disabled by default: `INSPECTION_GEOJSON_ENABLED`,
  `INSPECTION_SHAPEFILE_ZIP_ENABLED`, and `INSPECTION_GEOTIFF_ENABLED`. Each
  independently disables its driver before the Container call; this is the
  rollback/kill boundary. There is no public ingress or server-submission flag
  change.
- Input is limited to 16 MiB; zero-byte, transfer-encoded, multiple/ambiguous,
  partial, mismatched, and extra HTTP bodies are denied and the connection is
  closed. Under the explicit governing-authority revision dated 2026-07-18,
  startup, Worker acknowledgment, and inspection execution are each bounded at
  fifteen seconds,
  and Container JSON responses at 256 KiB.
- ZIP admission happens before GDAL: bounded streaming validation rejects
  traversal/absolute and Windows paths, links/devices, encryption, data
  descriptors, every general-purpose flag outside the admitted UTF-8 and
  method-specific deflate-option allowlist (including strong-encryption bit
  `0x40`), unsupported compression, ZIP64, prefixed/trailing polyglots,
  local/central version-needed, flag, method, DOS timestamp/date, name,
  size, CRC, and canonicalized extra-field mismatches, duplicate or
  overlapping members, nested archive magic anywhere in the bounded full
  decompressed member stream (including chunk-boundary signatures), excessive member/path length,
  uncompressed size, nonzero EOCD/member comments, corrupt CRC, truncated
  deflate, actual expansion beyond 50:1, and declared expansion ambiguity. A Shapefile ZIP admits only a single bounded
  `.shp/.shx/.dbf` sibling set plus safe projection/text companions. Explicit
  directory records are admitted only when their normalized relative path is
  nonempty, their stored/deflated payload, CRC, and sizes are all zero, and
  their creator, Unix type, DOS directory bit, and trailing-slash name all say
  directory. Non-directory records must coherently carry regular-file metadata
  and must not carry the DOS directory bit; directories remain member-counted and never
  count as Shapefile companions.
- The Container owns a nonblocking one-request semaphore; TIFF layout parsing
  and ZIP streaming share its absolute request deadline. GDAL and the bounded
  GeoJSON helper run non-interactively in their own process groups, with no
  stdin, a 192 MiB GDAL address-space cap inside
  the 256 MiB `lite` container, CPU
  limit, 256 KiB capped JSON output, explicit drivers, and no shell
  interpolation. Raster dimensions, total pixels, and bands are independently
  bounded. Vector inspection fails closed above 16 layers or 3,000 features;
  the Worker/container allocation is one concurrent inspection (`lite`, one
  instance). The image remains non-root and adds only a `0700`, UID/GID 65532
  scratch directory.
- Inspection reports bounded per-layer `valid: true|false` using fixed GDAL
  SQLite validity queries with geometry disabled; invalid data receives only
  `PF203_INVALID_GEOMETRY`. Stored GeoJSON coordinate order is not inferred
  from GDAL formal CRS axis mapping: standard RFC 7946 GeoJSON is stored `xy`;
  legacy CRS metadata is reported as ambiguous. GeoJSON is
  recommended `local` only under the accepted PG-01 1 MiB/3,000
  feature/3,000-coordinate limits when geometry validity passes and axis order
  is non-ambiguous (`xy`); archives, rasters, invalid geometry, and `yx` or
  unknown axis order remain `server`.
- TIFF parsing uses the request's same five-second absolute deadline and an
  `O(n log n)` sort/adjacent interval check. The byte-order marker and classic
  TIFF/BigTIFF magic must agree exactly. Duplicate tags, zero-count entries,
  nonzero unused inline value bytes, overlaps, zero-length strip/tile intervals,
  and nonzero unreferenced interior/trailing bytes fail closed before GDAL.
  Only zero-valued alignment/padding is allowed outside the header, IFDs,
  referenced tag values, and strip/tile payloads;
  referenced compressed payload is not signature-scanned. Legal `SHORT`,
  `LONG`, and `LONG8` strip/tile offsets and byte counts are decoded in either
  byte order.
  GeoJSON admission accepts all RFC 7946 root geometry types, including a root
  `GeometryCollection`, while retaining node/depth bounds and counting every
  nested coordinate for the 3,000-coordinate server threshold.
- TAR is not an admitted ZIP member type: full decompressed member streams
  strictly reject every `ustar` occurrence, including across chunk boundaries.
  `Content-Type` is singleton-validated with the identity headers.

The image has no test route, public control operation, arbitrary command/path,
sleep, URL, or payload-reflection surface. The functional suite starts its own
ephemeral container with `PF203_TEST_MODE=1`; only then can fixed, image-local
TIFF description markers select fixed GDAL and parser deadline behaviors used to
prove timeout process-group cleanup and the existing 192 MiB `RLIMIT_AS`. A
test-only ZIP interval-stage and TIFF-layout response headers are likewise
enabled only by that environment variable. Normal image startup and Wrangler
configuration do not set that environment variable, so requests cannot activate
any seam.

## Local evidence (2026-07-16)

| Check | Result |
|---|---|
| Focused local gate | Pass: `npm --prefix worker/conversion run test:pf202` (9/9 plus SQLite constraint check), `npm --prefix worker/conversion run test:pf203` (25/25), `node --test worker/conversion/test/config.test.mjs` (PF-201 5/5), and `npm --prefix worker/conversion run typecheck`. |
| Contract and fixture checks | Pass: `npm run contract:check` (8 schemas, 11 golden examples, 13 capability cells; frozen checksum `e8477609…657955e`) and `npm run fixture:verify` (26 fixtures: F0 11, F1 7, F2 7, F3 1). |
| PF-203 adversarial and protocol suite | Pass: raw HTTP duplicate tests cover every PF-203 identity header, `Content-Type`, and `Content-Length`, all asserting `400 PF203_INVALID_REQUEST` and connection close. Functional ZIP probes cover corrupt CRC, truncated deflate EOF, EOCD/member comments, ZIP64, overlap, nested/TAR signatures, a consistently set strong-encryption `0x40` flag, independent local/central version-needed, DOS time/date, and normalized extended-timestamp mismatches. The ZIP extra-field allowlist is only Extended Timestamp `0x5455` and the licensed Info-ZIP v1 fixed-width UID/GID `0x7875`; Unicode Path `0x7075`, Unicode Comment `0x6375`, ZIP64, unknown/reserved IDs, duplicates in either record, malformed timestamp/UID-GID forms, and matched unsupported version-needed values are denied at test-only `zip_extra`/`zip_version_needed` before GDAL. The deterministic parser-differential archive gives `unzip -Z -1` the identical local/central `0x7075` records on raw `safe.shp/.shx/.dbf`, which it reports as `../escape.shp/.shx/.dbf`; PF-203 denies it at `zip_extra` before GDAL. The valid normalized local-atime/central-mtime timestamp plus fixed-width UID/GID representation reaches the Shapefile type gate. The suite also retains a licensed Shapefile under an explicit safe `folder/` directory and payload/traversal/symlink/device/duplicate-directory denials. TIFF probes prove pre-GDAL parser denial of every classic/BigTIFF byte-order/magic mismatch, zero-count non-strip tags, and nonzero inline slack (including `PK\x03\x04` fragments in both BigTIFF byte orders). The finite positive corpus covers both byte orders: legal classic TIFF inline/out-of-line `SHORT` strip arrays, inline/out-of-line `LONG` tile arrays, and BigTIFF inline/out-of-line `LONG8` strip/tile arrays. Every constructed minimal TIFF passes `gdalinfo` and reaches the fixed `GTiff` result rather than structural denial. The deterministic TIFF/ZIP polyglot independently passes `gdalinfo` and `unzip -t` but is denied at test-only `tiff_layout` before GDAL. GeoJSON probes cover all seven RFC 7946 root geometry types, root `GeometryCollection` coordinate counting above local eligibility, and legacy `crs` ambiguity (`unknown` axis order, confirmation required, server runtime); standard RFC 7946 remains `xy`/local when eligible. |
| Digest-pinned Docker functional gate | Pass: a cache-bypassing Docker build of the current source produced `sha256:3a9ccd417451d99b9b50de9c903361bd36f3f4bca9fa40ef53fdb9b9149834df`; the 19/19 image-backed PF-203 endpoint tests ran with that exact ID in `PF203_DOCKER_IMAGE`. The image-backed tests include strict local/central ZIP-header equivalence, the explicit ZIP extra-field allowlist and Unicode-path override denial, TIFF magic/count/inline-padding parser proofs, coherent directory/file metadata, the finite positive TIFF array corpus, one-request admission, distinct parser/GDAL deadlines, process-group child removal, semaphore release, and the exact 192 MiB GDAL address-space limit. |
| Independent bounded acceptance review | Pass: the final model-pinned Sol/Medium diff/invariant review returned `ACCEPT`. It independently reproduced the 25/25 focused suite and the 19/19 suite against the exact documented image digest, verified all 12 legal TIFF matrix cases, and confirmed that the one permitted correction changed no production source. |
| Authoritative root gate | Pass: `npm run validate` (33 frontend files/434 tests, API 12/12, conversion 39/39, plus formatting, lint, type, contract, and fixture gates), the explicit focused/type/contract/fixture gates above, the fresh Docker gate, `git diff --check`, and the wrapped Cloudflare dry run. |
| Wrapped Cloudflare dry run | Pass: `rtk /usr/local/bin/with-cloudflare npm --prefix worker/conversion run dry-run`; it built and exited at `--dry-run: exiting now.` without deployment. `INSPECTION_GEOJSON_ENABLED`, `INSPECTION_SHAPEFILE_ZIP_ENABLED`, and `INSPECTION_GEOTIFF_ENABLED` remain `"0"`; Wrangler has no `PF203_TEST_MODE`. |

## Acceptance mapping and remaining gates

PF-203 is accepted at the source checkpoint boundary on 2026-07-16 against the
finite named acceptance surface: the frozen matrix, focused and Docker suites,
current-source review, and existing adversarial fixture corpus. The accepted
implementation satisfies PF-203's safe-inspection schema, adversarial-denial,
staging, and resource-cap requirements. Speculative parser classes and P2
hardening ideas remain follow-ups and did not expand this acceptance boundary.

This checkpoint is not a production deployment or public exposure. All three
driver flags remain zero, PF-300 still owns the public job API, and PF-204 still
owns Workflow execution/state transitions and private service activation. No
flag is enabled by this change, and PF-204 has not begun at this checkpoint.
