# PF-304 Staging And Canary

Status: active staging rerun under the explicitly revised 15,000 ms PF-203 startup, Worker-acknowledgment, and inspection-execution bounds; no public production conversion flag has changed.

## Isolated topology

PF-304 uses a separate staging topology rather than a production flag change:

| Surface | Exact staging resource | Production resource intentionally not shared |
| --- | --- | --- |
| Public gateway | `projectionfinder-api-staging` at `https://api.staging.projectionfinder.com` | `projectionfinder-api` |
| Private service | `projectionfinder-conversion-staging` with `workers_dev: false` | `projectionfinder-conversion` |
| D1 | `projectionfinder-conversion-staging-jobs` | `projectionfinder-conversion-jobs` |
| R2 | `projectionfinder-conversion-staging-private` | `projectionfinder-conversion-private` |
| Workflow | `projectionfinder-conversion-staging-v1` | `projectionfinder-conversion-v1` |
| Admission | namespaces `30401` and `30402` | namespaces `30201` and `30202` |

The gateway exposes only `/v1/conversions` and `/v1/downloads/`. It has no feedback, project, AI, analytics, KV, production D1, or production R2 binding. The private conversion Worker retains no public route, custom domain, or Workers.dev endpoint.

## Configuration and provisioning

- [worker/conversion/wrangler.staging.jsonc](/root/projection-detector/worker/conversion/wrangler.staging.jsonc) configures the private Worker, one `basic` Container, staging D1/R2, self-service binding, and staging-only feature flags. This is an isolated capacity experiment to prove the governing-authority-revised PF-203 fifteen-second startup, Worker-acknowledgment, and inspection-execution bounds; production remains on `lite` and is not accepted by this staging result.
- [worker/api/wrangler.staging.jsonc](/root/projection-detector/worker/api/wrangler.staging.jsonc) configures the conversion-only custom-domain gateway.
- [pf304-provision.mjs](/root/projection-detector/infra/projectionfinder/pf304-provision.mjs) defaults to a non-mutating plan. `--apply` requires `PF304_STAGING_ACK=PF304_ISOLATED_STAGING_V1`, creates only the exact staging D1/R2 names, applies all four conversion migrations remotely, configures retention/CORS, and puts the process-scoped R2 secrets into the staging Worker without printing them.
- [pf304-rollback.sh](/root/projection-detector/infra/projectionfinder/pf304-rollback.sh) requires `PF304_ROLLBACK_ACK=PF304_DESTROY_ISOLATED_STAGING_V1` before removing the staging Worker ingress. It never accepts a production Worker name.

The staging Container image enables `PF203_TEST_MODE` only to exercise the existing, real timeout and resource-limit fixtures. The production Dockerfile does not enable it.

## Local evidence

- Conversion staging config test: 3/3 passed.
- Conversion staging Wrangler dry run: passed; only the staging D1, R2, workflow, private service, and one Container are bound.
- API Worker suite: 30/30 passed, including six staging-gateway tests.
- API staging Wrangler dry run: passed; only the staging service binding, the two staging rate-limit bindings, and conversion flags are bound.

## Live evidence still required

The isolated topology is provisioned and the staging origin is live. Fresh cold and warm PF-303 lifecycles now pass end to end under the revised 15,000 ms limits, including receipt/hash/one-time download and zero-residue D1/R2 cleanup. The eight-job concurrent load phase remains non-passing for the separate resource-admission reason recorded below.

The earlier authoritative cold-start proof was blocked. On 2026-07-18, the staging `basic` Container was deployed with Cloudflare `startAndWaitForPorts` cancellation options set to the then-governing PF-203 2,000 ms instance/port readiness bound. A cold PF-303 inspection returned `503 INSPECTION_UNAVAILABLE`; the preceding local-only timer had allowed the platform startup to continue after that bound, which cannot count as acceptance. The suite records this redacted status/code and cancels any tracked nonterminal staging job before its ID-only management cleanup. That historical result remains non-passing evidence under the former bound. Governing authority subsequently revised startup, Worker acknowledgment, and inspection execution to 15,000 ms; the required fresh no-prewarm cold run has now passed as recorded below.

Remaining acceptance evidence:

1. Complete the ten-run PF-303 cold/warm/load matrix and the five real injected-failure rows; unobserved cancellation/tamper races remain non-passing.
2. Capture finite cold/warm Workflow timing and cost dimensions including the USD 500/month forecast, then rehearse the guarded rollback and confirm zero staging orphan data plus unchanged production behavior.

## Checkpoint handoff

Checkpoint date: 2026-07-18 UTC. The original stop instruction is superseded by the persistent-goal authority at `0d866ff95408bb06f9fdfb7863b72dddcb1ddc93`; this remains a PF-304 boundary, not a PF-305 authorization.

### Git and worktree authority

- Durable handoff commit: `628a403f521f92aa0197daba2cd764181a8b6e38` (`docs: checkpoint PF-304 staging blocker`). This is the repository tip from which a new continuation must start.
- Current pre-continuation-checkpoint `HEAD` and `origin/main`: `0d866ff95408bb06f9fdfb7863b72dddcb1ddc93` (`docs: keep ProjectionFinder goal active across slices`).
- Historical PF-304 implementation tip: `7c2860df7450c219ecee4b82b884a44b61a24998` (`feat: harden PF-304 staging evidence`).
- Authority-requested base values: `HEAD` `776c268` (`feat: add PF-304 isolated staging topology`) and `origin/main` `42130bf` (`feat: add PF-303 staging integration suite`). They remain the requested historical checkpoint values; they are not the current repository tips because `7c2860d` was already committed and pushed before this handoff.
- Dirty paths intentionally preserved and excluded from this checkpoint commit: untracked `.opencode/`; untracked `docs/planning/`.

### Status by environment

| Scope | Status | Evidence / boundary |
| --- | --- | --- |
| Implemented | PF-304 isolated topology and the Cloudflare platform cancellation options are implemented. | The private staging Worker uses one `basic` Container and applies 15,000 ms to instance acquisition, port readiness, Worker fetch, and the Container's absolute inspection deadline. |
| Local | Passing focused checks exist for PF-203/PF-303/PF-304 configuration, contract, and adapter behavior. | Local results do not prove a platform cold start and cannot replace staging acceptance. |
| Staging | Provisioned and live at the isolated origin; fresh cold and warm direct lifecycles pass at 15 seconds, while concurrent load remains blocked. | Current versions and the exact resource-admission blocker are recorded in the fresh-evidence section below. |
| Live / production | Not accepted and unchanged. | No public production conversion flag, capacity setting, route, D1, R2, or deployment is part of PF-304 evidence. |

### Exact blocker and accepted frontier

The historical cold-start blocker is exact: with the then-governing PF-203 2,000 ms Cloudflare `startAndWaitForPorts` instance/port readiness bound enforced on the staging `basic` Container, cold PF-303 inspection returned `503 INSPECTION_UNAVAILABLE`. This remains a non-passing historical result. The explicit 15,000 ms authority revision did not convert the old failure into a pass; a fresh no-prewarm cold lifecycle now supplies the passing evidence under the revised contract.

PF-304 is the active unaccepted frontier. PF-203 through the already-accepted PF-303 staging work form the accepted predecessor frontier; PF-305 and later tasks are not ready to begin. PF-500 is the only proven non-overlapping dependency-ready lane and may advance if PF-304 remains externally blocked. The PF-304 work remains the concurrent matrix, failure, timing, cost, and rollback evidence recorded below.

### Continuation authority

Continue under [the full orchestration goal](/root/projection-detector/docs/PROJECTIONFINDER_FULL_ORCHESTRATION_GOAL_2026-07-15.md), [the bounded PF-304 continuation plan](/root/projection-detector/docs/ops/2026-07-18-pf-304-bounded-continuation-plan.md), and [the master implementation plan](/root/projection-detector/docs/PROJECTIONFINDER_MASTER_IMPLEMENTATION_PLAN_2026-07-15.md). Preserve the explicitly revised PF-203 15,000 ms startup, Worker-acknowledgment, and inspection-execution bounds and staging isolation. Do not begin PF-305 until PF-304 is accepted; advance only PF-500 or another later lane after proving it is dependency-ready and non-overlapping.

### Continuation evidence, 2026-07-18 UTC

- **Implemented:** the isolated private staging topology, `basic` single-Container configuration, and Cloudflare `startAndWaitForPorts` cancellation options remain implemented; no capacity, timeout, or public-production change was made in this continuation check.
- **Local:** `node --test worker/conversion/test/pf203-service.test.mjs worker/conversion/test/pf304-config.test.mjs worker/conversion/test/pf304-staging-adapter.test.mjs` passed 10/10 on 2026-07-18.
- **Staging:** read-only deployment inventory reports active 100% Worker version `25b9b832-ffb8-4c33-b864-1a6f1c37bda4`. It is the deployment associated with the recorded warm lifecycle pass and the cold `503 INSPECTION_UNAVAILABLE` failure; no new cold run was falsely represented as evidence.
- **Live / production:** unchanged and unaccepted. No production resource, route, capacity, or feature flag was touched.
- **Ledger disposition:** the cold-start row remains blocked on external platform/authority evidence. The other five PF-304 rows remain unexecuted, because a warm result cannot satisfy the cold gate. PF-500 is now the active independent lane; PF-305 remains blocked.

### Bounded instance-size adjudication, 2026-07-18 UTC

A single isolated staging trial tested whether the already-authorized Cloudflare
Container instance-size dimension could satisfy the unchanged PF-203 bound. The
staging application was moved temporarily from `basic` to `standard-2`; no
timeout, prewarm, route, production flag, or production resource changed.

- Trial Worker version: `9a962000-93d0-416b-83cd-d6be0f8abf5f`.
- Container application: `a03b76e5-e729-40cd-a018-010345ba11ea`, configured
  image digest `sha256:9ebcbf19f8691f...`.
- Result: non-passing. The PF-303 contract/failure matrix passed 13 cells with
  five expected failures, but the cold lifecycle again returned
  `503 INSPECTION_UNAVAILABLE` at inspection under the fixed 2,000 ms readiness
  bound.
- Cleanup: the staging adapter read back zero orphan objects, duplicate
  artifacts, and unresolved jobs.
- Rollback: staging is verified back on `basic` at Worker version
  `dd482d66-187b-470c-9890-7d47bb34f30d`. The application readback reported
  version 8, 0.25 vCPU, 1 GiB memory, 4 GB disk, one healthy instance, and no
  active rollout.

This closes the bounded larger-instance hypothesis without changing the
contract: instance size did not make the fixed cold gate pass. PF-304 remains
blocked on genuine platform/authority evidence, and PF-305 remains closed.

### Direct-fetch cold-start adjudication, 2026-07-18 UTC

Cloudflare's current Container SDK documents and implements automatic startup
for `Container.fetch(request)`. A bounded staging experiment removed the
explicit readiness call and placed the entire automatic startup plus response-
header path under one 2,000 ms request abort signal. This was stricter than the
accepted separate 2,000 ms startup and 5,000 ms fetch bounds; it added no
prewarm, retry, fallback, capacity increase, or production change.

- Trial Worker version: `cbb54707-ec4c-43fa-8f59-67be90d350b2` on the isolated
  staging `basic` Container.
- SDK proof: installed `@cloudflare/containers` 0.3.7 routes the cold
  `fetch(request)` path through port readiness with `request.signal` as the
  startup abort signal.
- Result: non-passing. The PF-303 contract/fixture matrix passed 13 cells with
  five expected failures, but the first lifecycle inspection again returned
  `503 INSPECTION_UNAVAILABLE`.
- Cleanup: readback reported zero orphan objects, duplicate artifacts, and
  unresolved jobs.
- Rollback: Worker version
  `dd482d66-187b-470c-9890-7d47bb34f30d` was restored to 100% of staging
  traffic. The experimental source change was discarded; committed behavior
  remains the accepted explicit readiness implementation.

This exhausts the documented direct-fetch alternative as well as the `basic`
and `standard-2` instance-size hypotheses. Satisfying the unchanged two-second
cold gate now requires a Cloudflare platform behavior change or a new governing
PF-203 architecture decision; neither can be inferred from a warm result.

### Governing-authority revision, 2026-07-18 UTC

The user explicitly revised the PF-203 Container startup limit from 2,000 ms,
the Worker-acknowledgment limit from 2,000 ms, and the inspection-execution
limit from 10,000 ms to 15,000 ms each. The implementation applies 15,000 ms to
both Cloudflare `startAndWaitForPorts` instance/port readiness options, the
Worker fetch abort, and the Container's absolute
inspection/CPU deadline. The separate ADR-007 workflow SLO remains unchanged,
and prewarming remains prohibited. All earlier two-second trials above remain accurate
historical evidence under the former contract; they are not retroactive passes.
PF-304 is reopened only for a fresh isolated-staging cold run and the remaining
acceptance ledger.

### Fresh 15-second staging evidence, 2026-07-18 UTC

The fresh isolated topology applies 15,000 ms to all four user-revised PF-203
ceilings: instance acquisition, port readiness, Worker acknowledgment/fetch,
and Container inspection execution. No prewarm or production change was used.

- Conversion Worker version: `7ed0ae5c-c21f-4cd0-be0e-7c0704b05edc`.
- API gateway version: `babcfeea-f89e-4cb8-8272-e4d28406dc38`.
- Container application: `a03f7013-5ba2-4ea2-9836-66956cec23f9`.
- Staging D1: `6e36ef2a-9baf-408b-a535-beddc9a386d5`.
- Cold lifecycle: passed end to end; measured Container runtime was 4,630 ms
  in the traced run.
- Warm lifecycle: passed end to end; measured Container runtime was 4,461 ms
  in the traced run.
- Cleanup after every failed matrix attempt: zero orphan objects, zero
  duplicate artifacts, and zero unresolved jobs.

The first post-revision load attempt exposed a staging-only admission mismatch:
one lifecycle consumes five create-class rate-limit admissions, so the previous
20-per-60-second staging binding could not admit ten required lifecycles. The
staging binding is now 80 per 60 seconds, with a focused exact-config test;
production remains at its accepted 10-per-60-second value.

After that correction, the 429 disappeared and the next boundary became exact:
the eight concurrent load lifecycles return `503 INSPECTION_UNAVAILABLE` during
inspection. PF-203 deliberately admits only one active Container work item
(`maxConcurrentInspections: 1`); rejected concurrent work is
`PF203_RESOURCE_LIMIT`, which the public inspection route currently maps to the
503 envelope and a terminal failed job. This resource guard conflicts with the
PF-303 requirement that all eight concurrent full lifecycles complete. It is a
separate capacity/backpressure acceptance blocker, not a failure of any revised
15,000 ms deadline.

PF-304 therefore remains unaccepted. Workflow start/end timing is still absent
from the API projection, and the live cancellation/tamper failure rows remain
unwitnessed. Production conversion flags, routes, bindings, capacity, D1, R2,
and deployments remain unchanged.
