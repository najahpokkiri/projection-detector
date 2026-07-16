# PF-204 vector workflow status

Status: implemented locally; not fully accepted or deployed.

## Delivered boundary

PF-204 adds a private `pf-204-v1` vector execution protocol and an ordered
Workflow path for the GA vector seed. The five operations remain distinct:

- `assign_crs` writes CRS metadata only.
- `repair` is explicit and uses the single admitted `make_valid` strategy.
- `reproject` requires distinct confirmed source and target CRS values.
- `convert` changes only an allowlisted vector driver.
- `package` creates a deterministic ZIP containing the converted data and a
  small package manifest; it does not alter vector semantics.

The Worker loads only PF-202's current queued canonical input, acquires the
current attempt lease, follows `QUEUED -> RUNNING -> VALIDATING -> SUCCEEDED`,
and records a verified output only before the success transition. The durable
container-execution step persists the verified bytes to the canonical same-key
R2 output and returns small serializable metadata only; it never returns an
`ArrayBuffer` through Workflow state. A failure uses `RUNNING -> FAILED`; a
cancellation or stale CAS/lease prevents a late success transition and removes
the just-persisted output if artifact/state recording loses that race. PF-202
remains responsible for idempotency, retry creating a new attempt, monotonic
revisions, and output/cleanup prerequisites.

The Container accepts only a bounded body plus exact private headers. It has no
caller paths, shell, SQL, arbitrary GDAL options, driver names, or command
fragments. It uses fixed argv lists for `ogr2ogr`/`ogrinfo`/`projinfo`, disables
PROJ network access, rejects unavailable-grid and ballpark reprojections,
requires valid geometry unless an earlier explicit `make_valid` repair makes it
valid, preserves the current format for package-only work, and validates output
before responding. Its process groups are bounded by CPU/address-space/runtime
limits and are terminated on timeout. The Worker rejects declared oversize
responses before reading them, cancels a streamed body that exceeds the limit,
verifies SHA-256, and persists the bounded result in the durable step.

All PF-204 operation flags are present and remain `0`; public ingress and
server-submission flags remain `0`. The digest-pinned GDAL image and rollback
configuration remain the PF-201 controls; enabling a format/operation is a
separate configuration rollout, and image rollback is the existing pinned-image
rollback path.

## Evidence

- `npm --prefix worker/conversion run typecheck`: pass.
- `npm --prefix worker/conversion run test:pf202`: 9/9 pass plus ephemeral
  SQLite constraints pass.
- `npm --prefix worker/conversion run test:pf203`: 25/25 pass.
- `npm --prefix worker/conversion run test:pf204`: 12/12 pass.
  - F1 compares feature IDs, properties, geometry types/coordinates, schema,
    and CRS with the staged reference GDAL assignment/repair/conversion.
  - F2 compares projected coordinates and CRS with reference GDAL and proves
    the applicable EPSG:4326 -> EPSG:3857 -> EPSG:4326 round trip is at most
    0.02 m.
  - Package-only GeoJSON emits `data.geojson`; ZIP members, manifest, and
    parsed semantic content are checked.
  - Missing grids, ballpark fallback, invalid self-intersection without repair,
    unknown CRS, same-CRS reprojection, nonfinite values, injected options,
    malformed response metadata, hash mismatch, oversized streaming output,
    and unavailable execution fail without a success hash or output artifact.
  - Functional SQLite orchestration cases cover canonical current attempt and
    lease, single artifact under duplicate rejection/replay, retry attempting a
    new current attempt, and cancellation/stale CAS before and after execution.
    The local test also proves a timed-out PF-204 child process group is killed.
- `node --test worker/conversion/test/config.test.mjs`: 5/5 pass.
- Root gates: `contract:check` passed with 8 schemas, 11 golden examples,
  and 13 capability cells; `fixture:verify` passed for 26 fixtures (7 F1 and
  7 F2); `fixture:test` passed 1/1; `conversion:test` passed 46/46; and
  `conversion:type-check` passed.
- `python3 -m py_compile worker/conversion/container/server.py`: pass.
- `git diff --check`: pass.

## Deliberate PF-205 boundary

PF-204 records the typed output artifact metadata needed for PF-205. It does
not create an immutable conversion receipt, finalize an immutable receipt or
manifest, perform expiry enforcement, or run orphan audit/reconciliation.

## Remaining acceptance conditions

This checkpoint is not fully accepted: no Cloudflare deployment, staging
Workflow durable-step replay/cancel/rollback fault run, remote migration
validation, or configured operation rollout occurred in this task. The local
domain-orchestration tests are not a substitute for that live staging evidence.
Those checks, plus PF-205 immutable receipt/finalization work, remain required
before production acceptance.
