# PF-301 Job Lifecycle Status

Status: implementation and inert deployment complete; live lifecycle acceptance
remains gated.

## Implemented behavior

PF-301 adds independently gated public `POST /v1/conversions/{id}/cancel`
and `POST /v1/conversions/{id}/retry` routes. Both API flags default to `0`.
The disabled route returns the existing no-store `404 NOT_FOUND` envelope
without calling the private service. Enabled routes retain owner capability
hashing, credentialed CORS, and the private response authority.

Status projection returns revision ETags and no-store `304` responses when the
revision is unchanged. It projects the current attempt, stage, percent,
cancellable/retryable/retrying state, and a schema-valid safe error only when
durable per-attempt failure evidence exists.

`CANCELLING` is intentionally not advertised as cancellable because the request
has already been accepted and a second action would be misleading. It remains
at 90% while termination is requested; `CANCELLED` advances to 100% with stage
`cancel` and both cancellable fields false. This matches the illustrative
cancelled golden's `cancel` stage, but intentionally uses terminal 100% rather
than that golden's 40%, preserving percentage monotonicity through completion.

Cancellation first moves an owned nonterminal job through `CANCELLING`, derives
the active Workflow ID from that attempt's persisted `QUEUED` transition
revision, requests `terminate({ rollback: true })`, and then CAS-transitions to
`CANCELLED`. The state fence prevents a late Workflow transition or current
attempt artifact from becoming successful. Repeated cancellation of an already
cancelled job is truthful and idempotent. A competing caller that loses the
first CAS rereads `CANCELLING` and joins the same terminal transition without
loosening the state fence. Succeeded and failed owned jobs are rejected as too
late. Expired jobs have their owner hash erased by the frozen PF-202 retention
contract, so they intentionally remain non-enumerable `404` rather than an
unauthenticated `409`; changing that would require a contract/security change.
Two concurrent cancel requests can each reach `terminate` after the CAS race,
but always use the same Workflow ID and rollback request; the remote operation
must be idempotent. The local lifecycle test bounds this to one or two calls
and models exactly one effective termination side effect. Real Workflow
termination idempotency remains a staged live-acceptance gate.

Retry accepts only an owned, unexpired `FAILED` job with a new idempotency key.
Migration `0004_pf301_job_lifecycle.sql` stores the exact accepted PF-204
canonical plan and its hash atomically with the initial queue transition. This
is necessary because prior storage kept only an operation summary and could not
reconstruct CRS or driver parameters. A retry revalidates the durable plan,
creates one linked next attempt, and derives one new Workflow ID from the new
queue revision. Earlier attempt artifacts and receipts remain untouched.
An exact retry key replays only the attempt it created: when that attempt is
still current, it returns its truthful `202` projection even if it has failed
after dispatch. Once a newer attempt exists, the old key returns stable
`409 IDEMPOTENCY_SUPERSEDED` and never projects or dispatches the newer work.

Known execution failures atomically write their `FAILED` revision, transition,
and bounded failure evidence. Unexpected Workflow exceptions reconcile the
same still-current `QUEUED`, `RUNNING`, or `VALIDATING` attempt through that
same batch; running work first renews its owned lease with CAS. Cancellation
and a newer attempt win through the existing current-attempt and lease checks.

The public API gate is the exposure boundary and the private Worker repeats
both PF-301 flag checks as defense in depth. Direct service-binding callers
therefore cannot activate either route while its private flag remains `0`.

## Local evidence

- `npm run validate`: pass, including formatting, lint, all typechecks, 8
  schemas, 11 goldens, 26 fixtures, 434 frontend tests, 19 API tests, and 83
  conversion tests. Existing non-failing React `act(...)` warnings remain.
- `npm --prefix worker/conversion test`: pass, 83 tests.
- `npm run worker:test -- --run`: pass, 19 tests.
- `npm --prefix worker/conversion run typecheck`: pass.
- Focused conversion lifecycle tests pass across PF-204 workflow, PF-205
  workflow, PF-300 state, and PF-301 API coverage.
- `worker/conversion/test/pf301-api.test.mjs` contains 4 lifecycle
  tests using real D1 migrations/repository and a fake Workflow. It covers
  ETag 200/304/change, concurrent cancellation convergence, exact workflow ID,
  private gates, terminal responses, canonical-plan retry/replay, injected
  dispatch failure replay, prior-attempt preservation, stale artifact fencing,
  and frozen job/error schema validation.
- `npm run contract:check`: pass, 8 schemas and 11 goldens.
- `git diff --check`: pass.

## Rollout and rollback

Migration `0004_pf301_job_lifecycle.sql` is applied to the target D1 database.
Cloudflare MCP readback confirms both tables and both guards, and Wrangler
reports no pending migration. The failure-evidence guard uses an equivalent
trigger-level `WHEN` predicate because the current remote D1 statement mapper
rejects the nested `CASE ... END; END;` form as incomplete input.

The inert private deployment is version
`6f28514b-2d73-46cb-957f-e3d3b3968e7c` at 100%. Wrangler reported a generic
post-upload Container error, but MCP independently confirms that version as the
current deployment and reads both private PF-301 flags as `0`. The inert public
deployment is version `34307580-f7c9-410d-8daf-26a8aa65cb3a` at 100%; MCP reads
all PF-300 and PF-301 public flags as `0`. Live requests to both cancel and retry
routes return the expected no-store `404 NOT_FOUND` envelope.

Keep both API flags at `0` until a staged D1, Workflow termination,
retry replay, owner/CORS, ETag, and late-success canary passes. Disable either
route independently by restoring its flag to `0`; this leaves durable jobs and
their prior evidence intact. Do not enable server submissions or any PF-204/
PF-205 operation flag as part of this rollout.

## Residual live-only gates

- Prove real Workflow `terminate({ rollback: true })` behavior against a
  running Container execution, including output-object cleanup.
- Run staged double-cancel, retry network-loss replay, and late-success races
  with real service bindings and inspect D1/R2 evidence.
- Confirm rollback versions again immediately before any public exposure.
