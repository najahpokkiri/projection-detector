# PF-102 private storage proof

**Date:** 2026-07-16 UTC
**Scope:** Wave 1 POC only. No production ProjectionFinder Worker, route, bucket, D1 database, contract, or shared account resource was modified.

## Result

PF-102 has a reproducible local proof and a task-owned Cloudflare substrate proof. The public API integration remains correctly deferred to PF-200/PF-300; this POC does not expose a product capability.

## Fixed contracts applied

- Anonymous owner capability is 256-bit random, job-scoped, and only `SHA-256(capability)` is retained.
- Input direct PUT is bound to one job-generated object key, `PUT`, upload purpose, short expiry, expected byte length, SHA-256, and content type.
- Successful input is deleted two hours after validation; failed/abandoned input at 24 hours; output, receipt, job, and capability at 72 hours.
- Download issuance is owner-only, object-scoped, short-lived, one-purpose, and single-use in the POC model. Expired and replayed issuances are denied without object enumeration.

## Local harness evidence

Command:

```sh
node --test poc/private-job-storage/private-job-storage.test.mjs
```

Result: **7/7 passing**.

1. Hashed anonymous ownership; cross-job capability denial.
2. Direct PUT size/checksum/content-type enforcement and single-use replay denial.
3. Cross-job object substitution denial at upload completion.
4. Owner-only, object-scoped download and download replay denial.
5. Explicit multipart abort.
6. D1 lifecycle model: 2h successful input, 24h failed input, 72h output/job/capability, `EXPIRED` transition, capability erasure, and expired-download denial.
7. Orphaned private-object reconciliation/removal.

`npm run contract:check` also passed unchanged: 8 schemas, 11 golden examples, 12 capability cells, OpenAPI 1.0.0, checksum `3d72bcd4496ff449b080de8c512f7cf21c58e2a7df93f67ba0af3c41cd1a17c4`.

## Live POC resources and evidence

Resources retained solely for PF-103 dependency work:

| Resource | ID / state | Evidence |
|---|---|---|
| R2 `projectionfinder-poc-pf102-private` | EEUR, 0 objects, 0 B | New bucket; Cloudflare API returned no public setting, unauthenticated S3-object GET returned 400, and no public route/domain was created. |
| D1 `projectionfinder-poc-pf102-jobs` | `96ec3750-562e-4d14-9fe1-119c8f843119`, EEUR | POC-only three-table schema: `pf102_jobs`, `pf102_artifacts`, `pf102_transitions`; no synthetic rows remain. |

Before each D1 mutation phase, an export was written outside the repository (with signed export URLs redacted from terminal output):

- `/tmp/projectionfinder-poc-pf102-jobs-pre-schema.sql`
- `/tmp/projectionfinder-poc-pf102-jobs-pre-capability-migration.sql`
- `/tmp/projectionfinder-poc-pf102-jobs-pre-lifecycle-drill.sql`

Live R2 command:

```sh
/usr/local/bin/with-cloudflare node poc/private-job-storage/live-r2-proof.mjs projectionfinder-poc-pf102-private
```

Result: anonymous GET `400`; lifecycle write `200` and readback true; presigned PUT `200`; authenticated HEAD `200` with 27 bytes and metadata checksum match; modified method/object `403`; expired download `403`; multipart create `200`; multipart abort `204`. The proof object was deleted; bucket inventory ended at zero objects.

Live D1 lifecycle drill inserted one synthetic `SUCCEEDED` job with an input expiry at +2h and output expiry at +72h. At +2h only the input was due; at +72h both were due. Cleanup transitioned the job to `EXPIRED`, erased the stored capability hash (`NULL`), marked two artifacts deleted, then removed all drill rows. Final counts: 0 jobs, 0 artifacts, 0 transitions.

## Lifecycle configuration and limitation

The bucket has a one-day incomplete-multipart abort rule and a three-day object-expiry fallback. R2 lifecycle is prefix/day based and removal is asynchronous (typically within a day of the calculated expiry). With the frozen `<job-id>/(input|output|receipt)` object-key layout, a lifecycle rule cannot target the nested `input` segment independently from outputs/receipts. Therefore application/D1 cleanup is the authoritative enforcer of the fixed 2h/24h windows; the R2 rule is a three-day defense-in-depth ceiling and multipart safeguard. PF-201/PF-202 must preserve this application cleanup and add reconciliation leases before any product exposure.

## Cleanup plan

Do not use these resources outside PF-103. After PF-103 records its dependent proof, confirm the bucket remains empty and delete both resources through the scoped wrapper:

```sh
/usr/local/bin/with-cloudflare ./worker/api/node_modules/.bin/wrangler r2 bucket delete projectionfinder-poc-pf102-private
/usr/local/bin/with-cloudflare ./worker/api/node_modules/.bin/wrangler d1 delete projectionfinder-poc-pf102-jobs --skip-confirmation
```

No production rollback is needed because this lane created no production binding, deployment, DNS record, public bucket, or route.

## Post-PF-103 cleanup readback

PF-103 completed, and the bucket was verified empty before deletion. Both
`projectionfinder-poc-pf102-private` and
`projectionfinder-poc-pf102-jobs` were then deleted on 2026-07-16. Subsequent
R2 and D1 inventories contain only the pre-existing unrelated/product resources
and no `projectionfinder-poc-pf102-*` entry. The resource table above is the
historical proof-time state, not current live state.
