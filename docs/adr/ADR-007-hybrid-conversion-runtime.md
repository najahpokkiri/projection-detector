# ADR-007: Local-first with explicit native conversion

**Status:** Accepted for implementation, evidence-gated for exposure  
**Date:** 2026-07-15  
**Supersedes:** ADR-006 as the whole-product architecture; ADR-006 remains valid only for the default local path

## Decision

ProjectionFinder keeps deterministic browser inspection, CRS detection, preview, reports, `.prj`, and proven small conversions as the default. A user may explicitly choose an operation that requires native processing; that per-job choice opts into an asynchronous, private Cloudflare path:

`browser -> projectionfinder-api -> private R2 + jobs D1 -> Workflow -> internal conversion service -> native GDAL Container`

The browser never silently falls back to cloud. The Container has no public ingress. The API remains the public control plane. R2 moves bytes, D1 owns revisioned job state, Workflow owns durable steps/retries, and the native engine produces validated artifacts plus an immutable receipt.

## Frozen boundaries

- Deterministic code owns CRS and transformation truth. AI can explain sanitized deterministic results or eligible presets; it never receives raw geometry/files, chooses a CRS, mutates coordinates, bypasses prohibited classes, or executes loss without confirmation.
- `assign_crs`, `repair`, `reproject`, `convert`, `package`, `compress_lossless`, and `reduce_lossy` are distinct operations.
- All transforms fail closed. Unknown/invalid CRS, missing grids, invalid pipelines, non-finite results, or failed validation produce no successful artifact.
- Server execution is no-account and uses a random, short-lived, job-scoped capability whose hash is stored. There is no recovery mechanism and no cross-job object access.
- Successful inputs are deleted within two hours after validation; failed/abandoned inputs within 24 hours; outputs, receipts, and capabilities within 72 hours. Pseudonymous operational/product telemetry is retained 12 months; non-identifying aggregates may remain indefinitely.
- Raw bytes, geometry, filenames, emails, IPs, signed URLs, capabilities, and unrestricted tool output never enter AI, analytics, user errors, or ordinary logs.
- Queue/DLQ remains absent unless measured Workflow backpressure requires it. Workers for Platforms, external conversion APIs, shared servers, Pages, and unrelated account resources are rejected.
- Initial monthly Cloudflare cap is USD 500 with 50%/80% alerts and automatic new-server-work shutdown before 100%. Any increase requires explicit approval.

## Proof-gated choices

- PG-01 freezes measured browser size/memory/latency/fidelity and real Web Worker thresholds.
- PG-02 freezes an official GDAL release and OCI digest after driver, sandbox, adversarial, cold/warm, RSS/disk, cancellation, determinism, fidelity, and cost evidence.
- PG-03 adopts or rejects browser GDAL Wasm after comparative evidence.
- PG-04 closes Worker-isolate Wasm as bounded or rejected; it is never the general native engine.
- PG-05 proves upload through expiry, recovery, cancellation, retry, cleanup, and one-artifact idempotency.
- PG-06 through PG-10 block staging/public/GA expansion on lifecycle, security, fidelity, performance/cost, and production-canary evidence.

## Rollback

Disable upload issuance and new submissions, preserve/cancel in-flight jobs according to the runbook, hide server capabilities, revert API bindings/version, restore the prior Container digest, and reconcile orphaned D1/R2 state. Local detection remains available. Frontend cutover is separately reversible to the recorded Vercel apex and `www` targets.

The authoritative schemas and capability status live in `contracts/projectionfinder/`. Generated types, UI, API, SEO, and docs are consumers.
