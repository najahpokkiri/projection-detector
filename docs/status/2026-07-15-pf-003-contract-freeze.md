# PF-003 contract freeze

Accepted authority checksum: `3d72bcd4496ff449b080de8c512f7cf21c58e2a7df93f67ba0af3c41cd1a17c4`.

## Frozen contracts

- `capability-matrix.v1.json`
- `inspection-result.v1.schema.json`
- `conversion-request.v1.schema.json`
- `job.v1.schema.json`
- `progress-event.v1.schema.json`
- `error.v1.schema.json`
- `artifact-manifest.v1.schema.json`
- `conversion-receipt.v1.schema.json`
- `analytics-event.v3.schema.json`
- `openapi.v1.yaml`

Operation semantics, local/server consent, monotonic job states/revisions, idempotent retries, capability ownership, safe errors, artifact/receipt evidence, analytics privacy, and additive compatibility rules are fixed in `contracts/projectionfinder/COMPATIBILITY.md` and ADR-007.

## Objective evidence

`npm run contract:check` passes with strict JSON Schema 2020-12 compilation, eight schemas, 11 local/server/vector/raster/success/failure/cancel/expiry golden examples, 12 capability cells, all nine OpenAPI lifecycle endpoints, negative cloud-consent and analytics-extra-field tests, and a generated TypeScript checksum match. `npm run type-check` accepts the generated consumer surface.

The root `npm run validate` gate now includes `contract:check`. Backend and UI implementation must use the same authority and generated checksum; generated TypeScript is never the authority. Any later schema edit must update golden evidence, compatibility review, and the checksum before acceptance.

## Remaining dependency evidence

PF-001 must prove the v3 event producer/store path against `analytics-event.v3.schema.json`. PF-002 must prove fail-closed semantics used by request/error/receipt contracts. PF-305 later proves generated client/mock/staging parity; it may not redefine these contracts silently.
