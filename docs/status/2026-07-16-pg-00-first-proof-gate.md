# PG-00 first proof gate

Date: 2026-07-16 UTC

Status: **accepted**

Authority: `docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md`

## Accepted task evidence

| Task | Accepted evidence |
|---|---|
| PF-000 | Live repository, DNS, Worker, D1, R2, KV, Analytics Engine, and no-touch inventory is recorded in `2026-07-15-pf-000-authority-baseline.md`. The starting commit was `7eb8f3544dc7fd216cd9482ef488a1101abfd0ef`, equal to `origin/main`. |
| PF-001 | Event schema v3, credentialed allowlisted CORS, beacon/fetch exactly-once delivery, D1 correlation dedupe, synthetic persistence/exclusion, structured logs, and Analytics Engine correlation are implemented and tested. Production proof is below. |
| PF-002 | Transform/export is fail-closed with stable error codes, densified envelopes, non-finite/output validation, no source-coordinate fallback, no artifact bytes on failure, and no unknown-CRS GeoLibre or map labeling. Focused transform/export/GeoLibre tests pass 43/43. |
| PF-003 | Eight JSON Schemas, OpenAPI 1.0, compatibility policy, twelve capability cells, eleven golden examples, and generated TypeScript checksum `3d72bcd4496ff449b080de8c512f7cf21c58e2a7df93f67ba0af3c41cd1a17c4` pass `npm run contract:check`. |
| PF-004 | The capability, fidelity, runtime, security, repair, and lossy-operation matrix is frozen in the contract and documented in `2026-07-15-pf-004-capability-fidelity-security-matrix.md`. Unsupported cells remain hidden/planned. |
| PF-005 | The deterministic corpus contains 26 checksummed fixtures: F0 11, F1 7, F2 7, F3 1. Provenance, expected outcomes, invariants, archive threats, raster/vector edge cases, and size classes pass the verifier and corpus test. Measured harness observation: 47,616 KiB peak RSS and 0.071–0.512 ms fixture-read latency; these observations are not assertions. |

The implementation workers were independently model-pinned and their rollout metadata was verified before integration:

- PF-001: `gpt-5.6-terra`, high, rollout `019f6829-8c16-7a31-a297-f9d1850c6a48`.
- PF-002: `gpt-5.6-terra`, high, rollout `019f6829-8f54-73f3-846f-61cdf1d22a37`.
- PF-005: `gpt-5.6-terra`, high, rollout `019f682a-7025-7af1-82e2-3b268b908300`.

## Local acceptance

`npm run validate` passed after integration:

- formatting, ESLint, root TypeScript, and Worker TypeScript;
- contract and fixture validation plus the deterministic corpus test;
- 33 browser/unit test files, 434 tests;
- one Worker test file, 6 tests.

The known React `act(...)` warnings remain non-failing test noise assigned to the later frontend quality wave; they are not transform, contract, or telemetry failures.

## Mutation gate and rollback evidence

Before the D1 mutation, the remote database was exported to:

- `/tmp/projectionfinder-events-pre-pf001-20260715T2356Z.sql`
- 121,314 bytes
- SHA-256 `5167f3e2a78511854190c8e9389166e61372d790fd3d1298c1c5ce5b245766e0`

The live database already contained the complete `0002_rich_event_context.sql` shape while `d1_migrations` was empty. The exact columns and indexes were read back before the historical ledger entry was reconciled. Additive migration `0003_event_correlation_synthetic.sql` then applied successfully; the live table has `synthetic`, both migrations are recorded, and no migration remains pending.

Worker version 6 was compiled in dry-run mode, uploaded as preview version `835cfdc1-58a8-42b8-ac2b-d70b6d5a10a2`, and exercised through `pg00-pf001-projectionfinder-api.najah.workers.dev`. Its eight bindings match the baseline inventory. After preview gates passed, deployment `52fe6db9-5a38-4aa2-8bff-32bec55b97ca` promoted version 6 to 100% production traffic.

Rollback target: Worker version `3e8a78b7-cf9e-4468-ba08-9e384437a93d`. The D1 change is additive; rollback code can ignore the new column. The pre-mutation SQL export is the data rollback artifact.

No Pages project, Queue, Workflow, Container, public bucket, DNS record, TLS setting, unrelated Worker, or unrelated account resource was created or changed.

## Production synthetic correlation gate

Accepted correlation ID: `pf001-prod-canary-20260716-0003`.

| Surface | Evidence |
|---|---|
| Browser | A real Chromium page at origin `https://www.projectionfinder.com` posted credentialed JSON to `https://api.projectionfinder.com/events?pg00=202607160010`; response 201, `ok: true`, `duplicate: false`, and no console errors. |
| Worker log | Structured `api_request`: route `events`, method `POST`, status 201, correlation ID exact match, `synthetic: true`, Ray `a1bcc85e2e1270dd`. |
| Analytics Engine | Exactly one point: POST, events, 2xx, exact correlation, `synthetic`, status 201, timestamp `2026-07-16 00:10:14`. |
| D1 | Exactly one row: event `tool_view`, schema `3`, `synthetic=1`, session `pg00-prod-browser-canary`, production environment, `/pg00-prod-canary`. |

Bad-origin production OPTIONS and POST requests from `https://attacker.example` both returned 403 without an `Access-Control-Allow-Origin` header, and D1 contained zero rows for `pf001-bad-origin-prod`.

Default event statistics apply `synthetic = 0`; the canary does not alter product totals.

## Gate decision

PG-00 passes. Conversion features may proceed to architecture proof work. This acceptance does not claim that any Wave 1 engine, async lifecycle, or conversion feature is implemented.
