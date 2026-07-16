# PF-204 vector workflow status

Status: accepted for the private PF-204 boundary; deployed with every operation
and public/server submission flag disabled.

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
rollback path. The execute-and-persist Workflow step also registers a native saga
rollback that idempotently removes its exact R2 output, output artifact, cleanup
obligation, and cleanup claims without touching the input artifact.

## Evidence

- `npm --prefix worker/conversion run typecheck`: pass.
- `npm --prefix worker/conversion run test:pf202`: 9/9 pass plus ephemeral
  SQLite constraints pass.
- `npm --prefix worker/conversion run test:pf203`: 25/25 pass.
- `npm --prefix worker/conversion run test:pf204`: 13/13 pass.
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
  - The functional Workflow rollback test invokes the registered rollback handler
    twice and proves idempotent R2 deletion plus exact output metadata/cleanup
    compensation while the input remains.
- `node --test worker/conversion/test/config.test.mjs`: 5/5 pass.
- Root gates: `contract:check` passed with 8 schemas, 11 golden examples,
  and 13 capability cells; `fixture:verify` passed for 26 fixtures (7 F1 and
  7 F2); `fixture:test` passed 1/1; `conversion:test` passed 51/51; and
  `conversion:type-check` passed.
- `python3 -m py_compile worker/conversion/container/server.py`: pass.
- `git diff --check`: pass.

### Cloudflare private canary

- Accepted source checkpoint: `75f29a2`; Worker code was first deployed inert as
  version `5ca7b11b-f335-4912-b1d0-15ddbf022e3d`, temporarily enabled only for
  the private canary as version `d765fb2c-8a06-4d47-8452-72424459df2f`, then
  restored inert as version `60258c4e-c733-426d-9c74-56f667e630fd`.
- Workflow version `0e8d60e1-c280-422a-b68a-74c6f2e0e62e`, instance
  `pf204-canary-success-20260716-1204`, completed all seven PF-204 steps and
  reached D1 `SUCCEEDED` revision 3. It persisted exactly one 588-byte ZIP with
  SHA-256 `2be3c51987c60ea602d427a199c42f91fc4c5c95f0ed83fa86017c39299c06dd`,
  one output artifact, and cleanup obligations for both input and output.
- Identical replay instance `pf204-canary-replay-20260716-1206` failed at the
  canonical-input boundary with `PF204_CANONICAL_INPUT_DENIED`; D1 still held
  exactly one output artifact.
- Rollback fault instance `pf204-canary-rollback-20260716-1207` was terminated
  with `rollback: true` after output persistence and artifact recording. The
  Cloudflare rollback outcome was `complete`; the R2 output key no longer
  existed, D1 held zero output artifacts and zero output cleanup obligations,
  and the input artifact remained for the explicit test cleanup.
- The deliberately seeded canary objects and D1 rows were deleted after evidence
  capture. Cloudflare MCP readback confirmed all five PF-204 flags plus public
  ingress and server submissions are `0`.
- PF-201 regression instance `pf201-smoke-after-pf204-20260716-1209` completed
  all three private binding/storage/container steps with status `ok` after the
  flag restoration.

## Deliberate PF-205 boundary

PF-204 records the typed output artifact metadata needed for PF-205. It does
not create an immutable conversion receipt, finalize an immutable receipt or
manifest, perform expiry enforcement, or run orphan audit/reconciliation.

## Acceptance disposition

PF-204 is accepted for its private, flag-disabled boundary. Local fidelity,
denial, lifecycle, replay, retry, cancellation/CAS, and compensation tests pass;
the pushed source completed live success, replay-denial, rollback, cleanup, and
PF-201 regression canaries against the product-scoped Cloudflare resources.
No PF-204 operation or server/public ingress is exposed. PF-205 immutable
receipt/finalization, later public API/security work, and their proof gates remain
required before any product rollout.
