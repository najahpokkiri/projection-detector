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

All public PF-300 endpoint flags are configured as `0`; private service and
server-submission gates remain conjunctive. No deployment or live canary was
performed in this change. Before enabling any endpoint, configure the private
Worker's `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, and `R2_S3_ENDPOINT`
secrets, apply migration `0003_pf300_public_job_api.sql`, and run a live canary
against the private R2 bucket CORS and SigV4 policy.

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
D1 migrations apply to a fresh local database. The remaining acceptance work is
live-only: apply and negatively probe the exact temporary R2 CORS policy, prove
the SigV4 PUT and replay fence, execute the owned lifecycle through receipt and
one-time download, restore every flag to `0`, delete CORS, and rerun incumbent
canaries.
