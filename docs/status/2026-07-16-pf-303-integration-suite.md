# PF-303 integration suite scaffold

**Status:** Local deterministic suite and staging-runner contract complete; staging execution remains blocked on PF-304 provisioning and its cleanup adapter.

PF-303 adds a versioned, capability-derived matrix at
`fixtures/projectionfinder/e2e-matrix.v1.json`. It has one row for every
current capability-matrix cell: the two accepted local inspection cells bind
licensed synthetic fixtures, input SHA-256 values, F1 semantic invariants, and
stable outcomes. The other eleven cells are explicitly gated from their source
status (`planned` remains gated, never promoted) and assert no server artifact.
No raster, GeoPackage, Shapefile, FlatGeobuf, GeoJSONSeq, or KML capability is
claimed as accepted.

The matrix binds every declared PF-202/PF-301 state and injected failure row to
a deterministic local production-proof suite. The path includes every monotonic
success state, with separate FAILED, CANCELLED, and EXPIRED terminal proof. The
focused command runs twice; a mismatch is a failure, not an unexplained flake.

## Commands

- `npm run test:pf303` runs the focused deterministic tests, validates the
  contract matrix, and emits only a schema-valid dry-plan report.
- `npm run staging:pf303` is separate from normal local execution and requires
  `--execute`, `PF303_STAGING_ACK=PF303_STAGING_ONLY_V1`, an explicit
  `PF303_APPROVED_ORIGIN`, and an exact matching credential-free HTTPS
  `API_BASE` under a labelled non-production `*.projectionfinder.com` host.
  It rejects production, lookalike labels such as `contest`, non-product
  domains, and all `workers.dev` targets. PF-304 must supply a
  `PF303_CLEANUP_ADAPTER` ES module with `cleanup`, `readback`,
  `verifyFailureTable`, and `measureCost` methods.

The staging runner executes create -> signed PUT -> complete -> inspect ->
submit/replay -> poll -> receipt -> download/hash/replay. It registers each
full cleanup identity immediately after create but records only redacted IDs,
states/revisions/correlations, and hash joins in the report. For the accepted
GeoJSON F2 path, the downloaded output must retain feature IDs, geometry types,
properties, finite coordinates, and the reference Web Mercator coordinates
within the existing 0.02 m tolerance. It performs cold, warm, and eight full
load controls. ADR-007 p95 <= 2000 ms is applied only when the API exposes exact
Workflow start-to-end timing; otherwise the report is `incomplete`, never
passed. Its `try/finally` invokes adapter cleanup then D1/R2 readback, requiring
zero orphan objects, duplicate artifacts, and unresolved jobs before pass.
Cold/warm and cost remain observed-only, but a pass still requires their
measured values: lifecycle bytes/runtime/duration plus D1 rows, R2 object-hours,
and monthly USD forecast. USD 250/400/500 remain authority values, not new
thresholds.

## Historical Inputs, Not PF-303 Acceptance

PF-100 supplied local native GDAL cold/warm measurements and an allocation-only
cost observation. PF-103 supplied an eight-control POC result of 8/8 with p95
1561 ms. These are planning inputs only: neither is a managed PF-303 staging
acceptance, production forecast, nor authority to move any public flag from
zero.

## PF-304 Blockers

No staging resource was contacted, provisioned, mutated, deployed, or cleaned
up by this work. PF-304 must provide a dedicated non-production API origin, a
cleanup adapter implementing `cleanup`, `readback`, and `verifyFailureTable`,
and staging resource/configuration evidence. It must then attach timestamped
correlations, receipts, logs, orphan readback, measured cold/warm/size/load/cost
observations, and a rollback rehearsal. Public server input bytes, concurrent
jobs, and rollout remain zero until those gates pass.
