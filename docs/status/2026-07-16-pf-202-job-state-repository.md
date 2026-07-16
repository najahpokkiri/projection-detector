# PF-202 job-state repository

## Scope and contract mapping

PF-202 adds only D1 state metadata and its typed repository for the accepted
PF-201 `projectionfinder-conversion-jobs` binding. It does not enable ingress,
server submissions, public routes, R2 byte movement, Queue/DLQ, or Container
versions.

The schema vocabulary follows the frozen contracts exactly: `job.v1` states,
revisions and attempts; `artifact-manifest.v1` roles and access purposes;
`conversion-request.v1` operation names; and `progress-event.v1` stages.
The single anonymous owner credential is `capability_hash`; execution-lease,
cleanup-owner, idempotency, and claim-token hashes are separate scoped values.
All are opaque lower-case SHA-256 values. Raw bytes, filenames, raw capabilities,
signed URLs, and user-identifying data have no column.

## Migration and recovery

- Migration ID: `0001_pf202_job_state_repository`
- File: `worker/conversion/migrations/0001_pf202_job_state_repository.sql`
- SHA-256: `b3fb6a57bbe54501a4c2459278401df6e5c816e0a7b9438c28e060fda2e08c12`
- Recovery: forward-fix only. Do not delete or roll back the production D1.
  A correction is a later additive migration, after an export and checksum
  comparison.

The additive schema creates `conversion_jobs`, `conversion_job_attempts`,
`conversion_artifacts`, `conversion_job_transitions`,
`conversion_cleanup_obligations`, and `conversion_cleanup_claims`. Foreign
keys, uniqueness constraints, indexes, and triggers enforce state vocabulary,
revision monotonicity, legal state edges, terminal immutability, current-attempt
output and cleanup prerequisites for success, immutable idempotency keys, and
claimed cleanup completion. An internal expiry path physically redacts the one
stored capability hash once retention expires. Create replay requires the same capability,
normalized request hash, and idempotency hash. The repository uses parameterized
D1 statements and a batch CAS update plus transition record; duplicate
transition keys replay the same result, stale competing CAS updates fail, and a
retry uses the frozen endpoint's narrow `FAILED -> QUEUED` exception to link a
new monotonic attempt without mutating the prior attempt or receipt.

## Local evidence

Passed on 2026-07-16 UTC:

- `npm run typecheck`
- `npm test` — 13/13 tests passed
- `npm run test:pf202` — 8/8 repository replay/ownership/CAS/lease tests, checksum
  test, and ephemeral SQLite migration constraint test passed
- root `npm run validate` — formatting, lint, type checks, contract validation,
  and all 459 tests passed (434 app, 12 API, 13 conversion)
- wrapped `wrangler deploy --dry-run --containers-rollout=none --config
  wrangler.jsonc` — passed and reported the existing PF-201 bindings with
  `PUBLIC_INGRESS_ENABLED=0` and `SERVER_SUBMISSIONS_ENABLED=0`; no Container
  version was built or changed

The native Wrangler local migration used the required wrapper and fresh,
explicit local persistence:

```sh
/usr/local/bin/with-cloudflare npx wrangler d1 migrations apply projectionfinder-conversion-jobs --local --persist-to /tmp/pf202-d1-local-20260716T050000Z --config wrangler.jsonc
```

Wrangler 4.110.0 executed all 26 commands successfully and recorded
`0001_pf202_job_state_repository.sql` in the local `d1_migrations` table. A
wrapped local query verified all six application tables, nine named indexes,
and nine triggers. The separate Node and Python SQLite tests proved exact
state edges, atomic capability erasure, transition replay snapshots, stale
execution-lease denial, artifact prefix/state fencing, retry isolation,
cleanup-claim takeover, and terminal immutability.

## Remote and restore-drill status

Completed by `2026-07-16T04:09:51Z`. A wrapped preflight found the private
PF-201 pre-production staging substrate, which uses the durable product resource
name but has no public routes and keeps both ingress/submission flags off, plus
the two unrelated databases `gis-agent-arena` and
`projectionfinder-feedback`. The target had no PF-202 application tables.

- Pre-migration export:
  `/tmp/projectionfinder-pf202-before-20260716T025825Z.sql`, 32 bytes,
  SHA-256
  `309d1516f5d4f4f792b17106f7b761312f848c634e3028d70e6eb8ed39df7398`.
- Wrangler's remote migration `/query` transport twice returned D1
  `incomplete input` and left no table or ledger record. The exact SQL file
  succeeded on a task-owned remote diagnostic D1 through D1's atomic import
  path. Staging therefore used that same atomic `d1 execute --file` path:
  25/25 queries succeeded, then schema verification passed and the exact
  filename was inserted into Wrangler's standard `d1_migrations` ledger.
  `wrangler d1 migrations list --remote` now reports no pending migrations.
- Remote schema inventory: six application tables, nine named indexes, nine
  triggers, one migration-ledger row, and zero application rows.
- Namespaced negative proof: synthetic job
  `f2020000-0000-0000-0000-000000000001` was denied `CREATED -> READY` with
  `PF202_DISALLOWED_STATE_UPDATE`; it remained revision zero with its capability
  retained. Its exact job and attempt rows were then deleted and zero counts
  read back.
- Post-migration export:
  `/tmp/projectionfinder-pf202-after-20260716T041500Z.sql`, 20,198 bytes,
  SHA-256
  `4f6eb14d7d2e7b7c828d545a320c1b5281612e90ececcb028fc5494c9491bab4`.
- Restore drill: temporary D1
  `projectionfinder-pf202-restore-drill-20260716t0420z`, ID
  `2b55b949-35bc-4be0-9eae-01c10359b0d0`, imported 29/29 export queries and
  reproduced the six tables, nine indexes, nine triggers, ledger row, and zero
  application rows. It was then deleted by exact name; deletion output repeated
  the same ID.
- Final account inventory returned to the same three names and IDs: target
  `8155f35c-b9f3-4171-a014-4f3a54eca829`, unrelated
  `gis-agent-arena` `2da715fb-2aad-404d-a11d-0de40da965c7`, and unrelated
  `projectionfinder-feedback` `c65be9ed-41b2-41f9-b7f7-b79759cd0453`.
