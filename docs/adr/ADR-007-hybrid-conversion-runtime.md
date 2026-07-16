# ADR-007: Evidence-frozen local-first/native conversion runtime

**Status:** Accepted for Waves 2–8 implementation; server exposure remains proof-gated
**Date:** 2026-07-16
**Supersedes:** ADR-005 and ADR-006 as whole-product architecture; both remain historical evidence only

## Decision

ProjectionFinder uses a hybrid runtime with deterministic browser work as the
default and a user-selected, asynchronous native path for independently
accepted heavy operations:

```text
browser local route
  -> real Web Worker -> deterministic parser/detector -> preview/local artifact

explicit cloud route (future, currently 0% public)
  -> projectionfinder-api -> private R2 + jobs D1 -> Workflow
  -> private conversion Worker/Container binding -> digest-pinned native GDAL
  -> validated output + immutable receipt -> expiring download
```

The browser never silently falls back to cloud. The API is the only public
control plane; storage, Workflow, internal conversion Worker, and Container
have no public ingress. R2 moves bytes, D1 owns revisioned job state, Workflow
owns durable steps/retries, and deterministic engine code owns GIS truth.

## Accepted evidence

- [PG-01 browser matrix](../status/2026-07-16-pg-01-browser-routing-thresholds.md):
  117 real Web Worker measurements across Chromium 143, Firefox 144, and WebKit
  26; no Worker crash or frame over 50 ms; one consistent axis-order policy
  failure that is excluded from automatic routing.
- [PF-100 native GDAL](../status/2026-07-16-pf-100-native-gdal-proof.md):
  27/27 assertions; GDAL 3.13.1; F1 semantic round trip; F2 maximum delta
  0.0021101843449287117 m against a 0.02 m limit; adversarial archive denial;
  non-root/read-only/no-network/allowlisted execution; cancel/SIGTERM cleanup.
- [PF-101 private Container boundary](../status/2026-07-16-pf-101-container-service-binding-proof.md):
  authenticated service binding -> private Worker -> Container, stable errors,
  timeout/cancel, trace continuity, no public Container URL.
- [PF-102 private storage](../status/2026-07-16-pf-102-private-storage-proof.md):
  hashed job ownership, object/method/size/checksum/type-scoped capabilities,
  cross-job denial, lifecycle and orphan cleanup.
- [PF-103 durable orchestration](../status/2026-07-16-pf-103-workflow-proof.md):
  retry, duplicate-trigger replay, single terminal state/artifact, stuck-step
  termination/rollback, eight-instance load, and zero POC residue.
- [PF-104 option closure](../status/2026-07-16-pf-104-runtime-hosting-closure.md):
  ordinary Static Assets adopted subject to preview/header parity; browser GDAL
  Wasm bounded, general isolate GDAL Wasm rejected, and Workers for Platforms,
  shared servers, external conversion APIs, and Pages rejected.

## Frozen local routing threshold

Automatic local routing is accepted only when all conditions hold:

```text
operation in {parseGeoJSON, parseCSV}
inputBytes <= 1,048,576
featureCount <= 3,000
coordinateCount <= 3,000
input is not axis-order ambiguous, non-finite, invalid for the requested
operation, an archive, a raster, or an unsupported format
```

The bound is anchored below the three-engine 549,476-byte / 2,913-feature
control (worst elapsed p95 94 ms). The 4,405,046-byte synthetic control passed
at elapsed p95 115–140 ms but is not a representative file and is not adopted
as a product ceiling. Local acceptance SLOs at the frozen route are:

- parse elapsed p95 <= 150 ms on the accepted desktop browser matrix;
- zero main-page frames over 50 ms during the Worker operation;
- zero Worker crashes and 100% accepted-fixture fidelity;
- hard Worker termination available; cooperative cancellation remains required
  before any threshold increase;
- memory remains unobserved (`null`), never treated as zero or a pass signal.

The axis-order fixture is denied automatic local routing until its explicit
policy warning is fixed and separately accepted. Local Shapefile ZIP,
GeoPackage, GeoTIFF, transforms, exports, archive handling, and paired
conversions remain capability-gated for PF-500/501; their older implementation
or unit tests do not override this routing freeze.

## Frozen server build and exposure thresholds

The native path is accepted as the implementation direction, not as a public
capability. Until PG-05, PG-07, PG-08, and PG-09 pass:

```text
public server input bytes = 0
public concurrent jobs = 0
public rollout percentage = 0
```

Wave 2/3 internal work must stay within the measured proof envelope until
superseded by a stricter gate:

- native image base:
  `ghcr.io/osgeo/gdal:ubuntu-small-3.13.1@sha256:836d1646ff9ab30d7db947c7b9690de55f34c2fd7cc5af6086a0854ccb378f59`;
- POC Container: `lite`, 1/16 vCPU, 256 MiB allocation, 2 GB disk,
  `max_instances: 1`; this is a contention ceiling, not production sizing;
- local security proof ceiling: 384 MiB memory, 1 CPU, 128 PIDs, 16 MiB
  noexec tmpfs, read-only root, no network, no capabilities;
- allowlisted POC action timeout <= 3,000 ms and Workflow Container retry limit
  1; production operation-specific runtime/attempt limits must tighten or earn
  new PF-303/PG-09 evidence;
- eight concurrent 100 ms controls must complete 8/8 with no duplicate/lost
  artifact and p95 Workflow start-to-end <= 2,000 ms (observed 1,561 ms);
- F1 must be semantic-lossless and F2 transform delta <= 0.02 m for the GA seed;
  every format/direction remains independently fixture- and receipt-gated.

No public server byte ceiling is inferred from a tiny seed or from the obsolete
100 MB browser safety constant. PF-303/304 must freeze representative byte,
archive, feature/band/dimension, runtime, disk, concurrency, and cost limits
before the exposure values above can move from zero.

## Resource topology and lifecycle

Initial product-scoped topology for PF-201 is:

- existing `projectionfinder-api` as public control plane behind disabled flags;
- new private `projectionfinder-conversion` internal Worker/service;
- new `projectionfinder-conversion-jobs` D1;
- new private `projectionfinder-conversion-private` R2;
- new `projectionfinder-conversion-v1` Workflow;
- product-scoped vector Container using the pinned digest; raster remains a
  separately gated image/capability;
- no Queue/DLQ, Pages, Workers for Platforms, shared-server, external-API, or
  unrelated-account dependency.

Successful inputs are deleted within two hours after validation;
failed/abandoned inputs within 24 hours; outputs, receipts, and capabilities
within 72 hours. Application cleanup is authoritative and R2 lifecycle is a
defense-in-depth ceiling. Raw files are never retained for analytics, testing,
AI, support, or audit.

The PF-103 load control observed ordinary short-lived queued states but 8/8
completion, no loss, and no fan-out requirement. Queue therefore remains
absent. Reopen only after a declared PF-303/production threshold is exceeded;
messages carry references, never bytes.

## Cost and operating caps

- hard Cloudflare cap: **USD 500/month**;
- alerts: **USD 250 (50%)** and **USD 400 (80%)** forecast or actual;
- disable new server work before forecast or actual reaches **USD 500**;
- browser/local work remains available during a server cost stop;
- any increase, including up to the owner's stated USD 1,000 capacity, requires
  new explicit approval;
- PF-100's allocation-only estimate (~USD 0.01/100,000 tiny measured jobs before
  other charges/allowances) is not a production forecast.

PF-304/802 must turn job/byte/runtime/concurrency/retention limits and the
50%/80%/100% actions into tested configuration and alerts before canary growth.

## Stable trust boundaries

- AI can explain sanitized deterministic results or eligible presets. It never
  receives raw geometry/files, chooses a CRS, mutates coordinates, bypasses a
  prohibited class, or executes loss without confirmation.
- `assign_crs`, `repair`, `reproject`, `convert`, `package`,
  `compress_lossless`, and `reduce_lossy` remain distinct operations.
- Unknown/invalid CRS, missing grids, invalid pipelines, non-finite output,
  failed validation, or tampered/missing artifacts produce no success artifact.
- No-account server execution uses a random job-scoped capability; only its
  hash is stored. There is no recovery and no cross-job object access.
- Raw bytes, geometry, filenames, emails, IPs, signed URLs, capabilities,
  secrets, and unrestricted tool output never enter AI, analytics, ordinary
  logs, receipts, or user-facing errors.

## Rollback

The architecture flag disables upload issuance and new server submissions.
Rollback then preserves/polls or cancels in-flight jobs, hides affected
capabilities, reverts API binding/version, restores the prior Container digest,
and reconciles D1/R2 orphans. Local accepted detection remains available.
Frontend migration is separately reversible to the recorded Vercel apex and
`www` targets until PF-904 completes its observation window.

The schemas and capability matrix in `contracts/projectionfinder/` are the
truth surface. Generated types, application code, UI, SEO, and prose are
consumers and cannot broaden these thresholds.
