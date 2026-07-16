# PF-300 Public Job API

PF-300 adds the versioned service-binding control plane between the public API
Worker and the private conversion Worker. The private Worker owns conversion
D1/R2 access, generates 256-bit owner capabilities, stores only SHA-256
hashes, and returns raw capabilities only in the create response.

The implementation includes additive PF-300 D1 migration state for exact upload
expectations and one-time download issuances. Upload URLs are SigV4 PUTs bound
to the canonical key, content length, content type, SHA metadata, conditional
create header, and short expiry. Downloads use a Worker-mediated opaque GET
capability and are atomically consumed before any object stream is returned.

All public PF-300 endpoint flags are configured and restored as `0`; private
service and server-submission gates remain conjunctive. Migration
`0003_pf300_public_job_api.sql` is applied live, and the private Worker's
`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_S3_ENDPOINT` secrets are
present without value disclosure.

The upload signer uses Cloudflare's documented `aws4fetch` pattern and includes
the private bucket in the canonical S3 path. Public responses carry the same
credentialed-origin CORS policy as the incumbent API, and status/error bodies
remain compatible with the frozen v1 schemas.

Create and upload completion use single D1 batches. Injected mid-batch failures
prove that no ownerless job, partial artifact, cleanup row, transition, or stale
completion marker survives rollback. Completion reads and hashes the actual R2
object before `READY`; client SHA metadata is only an additional signed claim.
The input cleanup deadline is two hours, matching PF-205 finalization.

Local acceptance passed `npm run validate`: 8 schemas, 11 goldens, 13
capability cells, 26 fixtures, 434 frontend tests, 17 API tests, and 75
conversion tests. Both Worker bundles also pass Wrangler dry runs, and all three
D1 migrations apply to a fresh local database. Live acceptance completed the
temporary CORS, SigV4 upload, lifecycle, rollback, and incumbent-smoke gates.

## Live acceptance

The sanitized harness in `scripts/pf300-live-canary.mjs` passed against
`https://api.projectionfinder.com`. Job
`58b07edb-9a3c-4003-ba72-8b866844ce24` advanced monotonically through all eight
transitions to `SUCCEEDED` at revision 8. Workflow
`pf300-58b07edb-9a3c-4003-ba72-8b866844ce24-1-5` completed in five seconds with
PF-205 finalization as its last successful step.

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| Input GeoJSON | 845 | `c246d830b4ba75c7194997634989dca4c8f19d9340be176ad3816fa3851f2fab` |
| Output GPKG | 106496 | `7c0517c959e08859e2e5d85ad33a3514763b48c331a0f803f3569002e011367d` |
| Manifest | 789 | `ec891f7d978337dabae9dfb0136e21c9176353be85c856fe61e50784d32a7c7b` |
| Receipt | 2041 | `fedb4e6fc19c2299a3d1f7a5ec422de048c4465e3497214cac2d282d49fc66f3` |

The exact product-origin API and R2 preflights passed. Bad origin and disallowed
upload-header preflights returned `403`; wrong ownership returned `404`; the
capability from a second live job was denied cross-job with `404`; the
second conditional PUT returned `412`; completion with a mismatched checksum
returned `409`; nonterminal receipt and download issuance returned `404`; an
exact submit replay returned `202`; a changed request under the same
idempotency key returned `409`; and a consumed download replay returned `404`.
The consumed output bytes hashed exactly to the receipt's output hash.

The canary exposed a pre-existing single-slot Container defect: inspection used
a per-job Durable Object while smoke and execution used a long-lived control
object. Repeated Worker deploys had also left the legacy control object's
Container state unable to complete a fetch. PF-203 inspection, PF-204 execution,
and PF-201 smoke now share the fresh fixed singleton
`projectionfinder-conversion-runtime-v1`; a regression test freezes that name.
Code-only stage telemetry records Container failures without request data. A
temporary management-plane-only Workflow action destroyed the corrupted
ephemeral instances and was removed before the final deploy.

Final public API version `1f848b83-41fe-4ad2-873c-26a9829c7749` and private
Worker version `7b20743e-a826-49ef-bd57-4f11749bf324` are inert. Public ingress,
server submissions, every inspection/operation/finalization flag, and all seven
PF-300 endpoint flags are `0`; the image digest is the zero digest. R2 CORS was
deleted and Cloudflare MCP readback returned expected absence code `10059`.
No Workflow remained queued or running, the disabled status route returned the
stable `404 NOT_FOUND` envelope, and private PF-201 smoke
`pf201-smoke-086859a2-13ce-4777-9227-57a7a93e7ec1` passed with no public
conversion traffic or gateway.
